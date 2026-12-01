// Off-site backup for a single-machine deployment: snapshots the data
// directory and uploads it to Google Drive with rclone, then reports how that
// is going at GET /backup/status so the web client can flag a failure.
//
// It is configured through rclone's environment config for a remote named
// `gdrive` (RCLONE_CONFIG_GDRIVE_TYPE, RCLONE_CONFIG_GDRIVE_TOKEN, ...). With
// neither variable set the backup is off and reports `disabled`; with the type
// set but no token it reports a failure, so a lost secret does not go quiet.
//
// A backup runs once a night, at BACKUP_TIME (default 03:00) in BACKUP_TIMEZONE
// (default UTC), and only when the data changed since the last one. The very
// first backup runs right away, so a new setup can be checked the same day. A
// failed night is retried hourly until it succeeds; the status only turns to
// `failing` after ALERT_AFTER_NIGHTS nights in a row have failed.
//
// Checks run every few minutes on wall-clock time, and a status request
// triggers one if the last is overdue, so a machine that was suspended over
// the scheduled time catches up as soon as someone opens the app.
//
// Archives older than BACKUP_RETENTION_DAYS (default 180) are deleted, but the
// newest KEEP_AT_LEAST always stay, however old.
//
// Session tokens are removed from the uploaded copy of account.sqlite, so an
// archive cannot be used to sign in to the live server.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import Database from 'better-sqlite3';

export const run = promisify(execFile);

export type Rclone = (args: string[]) => Promise<{ stdout: string }>;

export function runRclone(args: string[]) {
  return run('rclone', args, { timeout: COMMAND_TIMEOUT_MS });
}

export function backupRemote(env: NodeJS.ProcessEnv = process.env) {
  return env.BACKUP_REMOTE ?? 'gdrive:Actual backups';
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CHECK_EVERY_MS = 5 * MINUTE;
// How soon a failed night's backup is tried again.
const RETRY_EVERY_MS = HOUR;
// Nights in a row that must fail before the status reports `failing`.
export const ALERT_AFTER_NIGHTS = 3;
// Changed data with no backup for this many nights is overdue, as when the
// scheduled backups never got to run.
const STALE_AFTER_MS = ALERT_AFTER_NIGHTS * DAY + HOUR;
// The newest archives kept regardless of BACKUP_RETENTION_DAYS.
export const KEEP_AT_LEAST = 10;
// A hung upload would otherwise block every later check.
export const COMMAND_TIMEOUT_MS = 10 * MINUTE;

export const BACKUP_NAME =
  /^actual-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.tar\.gz$/;

export type BackupEntry = {
  name: string;
  // ISO timestamp the backup was taken, read from its name.
  takenAt: string;
  size: number;
};

// SQLite's -wal/-shm/-journal companions are folded into the .sqlite copy by
// the backup API, so copying them separately would only add stale pages.
const SQLITE_COMPANION = /\.sqlite-(wal|shm|journal)$/;

// `retrying`: the last attempt failed, but not yet for ALERT_AFTER_NIGHTS
// nights in a row.
export type BackupState =
  | 'disabled'
  | 'ok'
  | 'pending'
  | 'retrying'
  | 'failing'
  | 'stale';

export type BackupStatus = {
  state: BackupState;
  remote: string;
  // When the nightly backup runs, e.g. "03:00 America/Chicago".
  schedule: string;
  // Nights in a row whose backup has failed.
  failedNights: number;
  lastSuccessAt: number | null;
  lastSuccessFile: string | null;
  lastErrorAt: number | null;
  lastError: string | null;
};

type PersistedState = {
  lastSuccessAt: number | null;
  lastSuccessFile: string | null;
  // Newest file mtime in the data directory when the last backup was taken.
  lastDataChange: number;
  lastErrorAt: number | null;
  lastError: string | null;
  failedNights: number;
};

type BackupOptions = {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  // Runs rclone; swapped out in tests.
  rclone?: Rclone;
};

export function createDriveBackup({
  dataDir,
  env = process.env,
  now = Date.now,
  rclone = runRclone,
}: BackupOptions) {
  const remote = backupRemote(env);
  const schedule = parseTime(env.BACKUP_TIME ?? '03:00');
  const timeZone = env.BACKUP_TIMEZONE ?? 'UTC';
  // Throws on an unknown zone, so a typo fails at startup, not at 3am.
  new Intl.DateTimeFormat('en-US', { timeZone });
  const retentionDays = Number(env.BACKUP_RETENTION_DAYS ?? 180);
  const stateFile = path.join(dataDir, '.drive-backup-state.json');
  const usesDrive = remote.startsWith('gdrive:');
  const isConfigured =
    !usesDrive ||
    Boolean(env.RCLONE_CONFIG_GDRIVE_TYPE || env.RCLONE_CONFIG_GDRIVE_TOKEN);
  const configError =
    usesDrive && !env.RCLONE_CONFIG_GDRIVE_TOKEN
      ? 'RCLONE_CONFIG_GDRIVE_TOKEN is not set, so nothing can be uploaded.'
      : null;

  let lastCheckAt = 0;
  let running: Promise<void> | null = null;
  // The state as last written. Kept in memory too, so a failure to write the
  // file (a full volume, say) still shows up in the status.
  let memoryState: PersistedState | null = null;
  let timer: NodeJS.Timeout | null = null;

  function listFiles(dir: string): string[] {
    const files: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...listFiles(full));
      } else if (entry.isFile() && full !== stateFile) {
        files.push(full);
      }
    }
    return files;
  }

  function latestChange() {
    let latest = 0;
    for (const file of listFiles(dataDir)) {
      try {
        latest = Math.max(latest, fs.statSync(file).mtimeMs);
      } catch {
        // Deleted between listing and stat.
      }
    }
    return latest;
  }

  function readState(): PersistedState {
    if (memoryState) {
      return memoryState;
    }
    let parsed: Record<string, unknown> = {};
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        parsed = { ...raw };
      }
    } catch {
      // Missing or unreadable: start from empty.
    }
    memoryState = {
      lastSuccessAt: numberOrNull(parsed.lastSuccessAt),
      lastSuccessFile: stringOrNull(parsed.lastSuccessFile),
      lastDataChange: numberOrNull(parsed.lastDataChange) ?? 0,
      lastErrorAt: numberOrNull(parsed.lastErrorAt),
      lastError: stringOrNull(parsed.lastError),
      failedNights: numberOrNull(parsed.failedNights) ?? 0,
    };
    return memoryState;
  }

  function writeState(state: PersistedState) {
    memoryState = state;
    // Write then rename, so a crash mid-write cannot leave a torn file.
    const temp = `${stateFile}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(state));
    fs.renameSync(temp, stateFile);
  }

  async function snapshot(stagingDir: string) {
    // account.sqlite goes last: it points at the budget files, so copying it
    // after them never yields a row whose files are missing from the archive.
    const files = listFiles(dataDir)
      .filter(file => !SQLITE_COMPANION.test(file) && !file.endsWith('.tmp'))
      .sort(
        (a, b) =>
          Number(a.endsWith(ACCOUNT_DB)) - Number(b.endsWith(ACCOUNT_DB)),
      );
    for (const src of files) {
      const dest = path.join(stagingDir, path.relative(dataDir, src));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try {
        if (src.endsWith('.sqlite')) {
          // A plain copy of a live database can be torn; the backup API is not.
          const db = new Database(src, { fileMustExist: true });
          try {
            await db.backup(dest);
          } finally {
            db.close();
          }
        } else {
          fs.copyFileSync(src, dest);
        }
      } catch (error) {
        if (!isErrno(error, 'ENOENT')) {
          throw error;
        }
      }
    }
    removeSessions(path.join(stagingDir, 'server-files', 'account.sqlite'));
  }

  async function backUp(dataChange: number) {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-backup-'));
    try {
      const stagingDir = path.join(workDir, 'data');
      fs.mkdirSync(stagingDir);
      await snapshot(stagingDir);

      const stamp = new Date(now()).toISOString().replace(/:/g, '-');
      const name = `actual-${stamp.slice(0, 19)}Z.tar.gz`;
      const archive = path.join(workDir, name);
      await run('tar', ['-czf', archive, '-C', stagingDir, '.'], {
        timeout: COMMAND_TIMEOUT_MS,
      });
      await rclone(['copyto', archive, `${remote}/${name}`]);

      writeState({
        ...readState(),
        lastSuccessAt: now(),
        lastSuccessFile: name,
        lastDataChange: dataChange,
        failedNights: 0,
      });
      console.log(`[drive-backup] uploaded ${name} to ${remote}`);

      // Pruning is housekeeping: a failure here does not undo the upload.
      try {
        await prune();
      } catch (error) {
        console.log(`[drive-backup] pruning failed: ${describeError(error)}`);
      }
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }

  // Deletes archives past the retention period, except the newest few.
  async function prune() {
    const cutoff = now() - retentionDays * DAY;
    const backups = await listBackupArchives(rclone, remote);
    for (const backup of backups.slice(KEEP_AT_LEAST)) {
      if (Date.parse(backup.takenAt) < cutoff) {
        await rclone([
          'deletefile',
          `${remote}/${backup.name}`,
          // Trashed files still count against the Drive's storage.
          '--drive-use-trash=false',
        ]);
      }
    }
  }

  function recordFailure(error: unknown, isNewNight: boolean) {
    const message = describeError(error);
    console.log(`[drive-backup] backup failed, will retry: ${message}`);
    const previous = readState();
    const state = {
      ...previous,
      lastErrorAt: now(),
      lastError: message,
      failedNights: previous.failedNights + (isNewNight ? 1 : 0),
    };
    try {
      writeState(state);
    } catch (writeError) {
      // memoryState already holds the failure, so the status still shows it.
      console.log(
        `[drive-backup] could not save state: ${describeError(writeError)}`,
      );
    }
  }

  async function check() {
    lastCheckAt = now();
    const state = readState();
    const night = lastScheduledAt(now(), schedule, timeZone);
    // Tonight's backup already ran, or the very first one is still to come.
    if (state.lastSuccessAt != null && state.lastSuccessAt >= night) {
      return;
    }
    const hasFailedTonight =
      hasFailed(state) &&
      state.lastErrorAt != null &&
      state.lastErrorAt >= night;
    if (
      hasFailedTonight &&
      state.lastErrorAt != null &&
      now() - state.lastErrorAt < RETRY_EVERY_MS
    ) {
      return;
    }

    try {
      if (latestChange() <= state.lastDataChange) {
        return;
      }
      if (configError) {
        throw new Error(configError);
      }
      await backUp(latestChange());
    } catch (error) {
      recordFailure(error, !hasFailedTonight);
    }
  }

  function checkNow() {
    running ??= check().finally(() => {
      running = null;
    });
    return running;
  }

  function getStatus(): BackupStatus {
    const state = readState();
    const base = {
      remote,
      schedule: `${env.BACKUP_TIME ?? '03:00'} ${timeZone}`,
      failedNights: state.failedNights,
      lastSuccessAt: state.lastSuccessAt,
      lastSuccessFile: state.lastSuccessFile,
      lastErrorAt: state.lastErrorAt,
      lastError: state.lastError,
    };
    if (!isConfigured) {
      return { ...base, state: 'disabled' };
    }
    if (hasFailed(state)) {
      return {
        ...base,
        state:
          state.failedNights >= ALERT_AFTER_NIGHTS ? 'failing' : 'retrying',
      };
    }
    if (state.lastSuccessAt == null) {
      return { ...base, state: 'pending' };
    }

    // A check in flight may be backing those changes up right now, as after
    // a long suspend; judge staleness once it has finished.
    if (!running && now() - state.lastSuccessAt > STALE_AFTER_MS) {
      try {
        if (latestChange() > state.lastDataChange) {
          return { ...base, state: 'stale' };
        }
      } catch (error) {
        return {
          ...base,
          state: 'failing',
          lastErrorAt: now(),
          lastError: describeError(error),
        };
      }
    }
    return { ...base, state: 'ok' };
  }

  function start() {
    if (!isConfigured) {
      return;
    }
    console.log(`[drive-backup] backing up ${dataDir} to ${remote}`);
    const loop = () => {
      void checkNow().finally(() => {
        timer = setTimeout(loop, CHECK_EVERY_MS);
      });
    };
    loop();
  }

  function stop() {
    if (timer) {
      clearTimeout(timer);
    }
  }

  // A suspended machine's timer may lag behind the wall clock, so a status
  // request is the cue to catch up. Returns the check in flight, if any.
  function checkIfOverdue(): Promise<void> | null {
    if (isConfigured && now() - lastCheckAt >= CHECK_EVERY_MS) {
      return checkNow();
    }
    return running;
  }

  return { start, stop, checkNow, checkIfOverdue, getStatus };
}

const ACCOUNT_DB = `${path.sep}account.sqlite`;

// The backup archives in the remote folder, newest first.
export async function listBackupArchives(
  rclone: Rclone,
  remote: string,
): Promise<BackupEntry[]> {
  const { stdout } = await rclone(['lsjson', remote, '--files-only']);
  const entries: unknown = JSON.parse(stdout);
  if (!Array.isArray(entries)) {
    throw new Error('Unexpected listing from Drive.');
  }
  return entries
    .flatMap(entry =>
      entry &&
      typeof entry.Name === 'string' &&
      typeof entry.Size === 'number' &&
      BACKUP_NAME.test(entry.Name)
        ? [
            {
              name: entry.Name,
              takenAt: backupTakenAt(entry.Name),
              size: entry.Size,
            },
          ]
        : [],
    )
    .sort((a, b) => b.name.localeCompare(a.name));
}

export function backupTakenAt(name: string) {
  const match = BACKUP_NAME.exec(name);
  return match ? `${match[1]}T${match[2]}:${match[3]}:${match[4]}Z` : '';
}

function parseTime(time: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  const hour = Number(match?.[1]);
  const minute = Number(match?.[2]);
  if (!match || hour > 23 || minute > 59) {
    throw new Error(`BACKUP_TIME must look like 03:00, not "${time}".`);
  }
  return { hour, minute };
}

// The latest moment at or before `now` that is hour:minute on the clock in
// timeZone.
export function lastScheduledAt(
  now: number,
  { hour, minute }: { hour: number; minute: number },
  timeZone: string,
) {
  const today = zonedParts(now, timeZone);
  const atToday = zonedTime(today, hour, minute, timeZone);
  if (atToday <= now) {
    return atToday;
  }
  // Date.UTC rolls day 0 back into the previous month.
  return zonedTime({ ...today, day: today.day - 1 }, hour, minute, timeZone);
}

type DateParts = { year: number; month: number; day: number };

function zonedParts(time: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(time);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find(part => part.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

// How far timeZone's clock is ahead of UTC at `time`.
function zoneOffset(time: number, timeZone: string) {
  const p = zonedParts(time, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return asUtc - Math.floor(time / 1000) * 1000;
}

function zonedTime(
  { year, month, day }: DateParts,
  hour: number,
  minute: number,
  timeZone: string,
) {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  // Twice, so a guess that lands across a DST change settles on the right side.
  const guess = asUtc - zoneOffset(asUtc, timeZone);
  return asUtc - zoneOffset(guess, timeZone);
}

function hasFailed(state: PersistedState) {
  return (
    state.lastErrorAt != null &&
    (state.lastSuccessAt == null || state.lastErrorAt > state.lastSuccessAt)
  );
}

// Drops login sessions from the staged copy of account.sqlite, and vacuums so
// the deleted rows are not left behind in free pages.
function removeSessions(dbPath: string) {
  if (!fs.existsSync(dbPath)) {
    return;
  }
  const db = new Database(dbPath);
  try {
    const hasSessions = db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sessions'",
      )
      .get();
    if (hasSessions) {
      db.exec('DELETE FROM sessions; VACUUM;');
    }
  } finally {
    db.close();
  }
}

function isErrno(error: unknown, code: string) {
  return error instanceof Error && 'code' in error && error.code === code;
}

function numberOrNull(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown) {
  return typeof value === 'string' ? value : null;
}

export function describeError(error: unknown) {
  if (error && typeof error === 'object' && 'stderr' in error) {
    const stderr = String(error.stderr).trim();
    if (stderr) {
      // rclone's last line is the one that says what went wrong.
      return stderr.split('\n').at(-1) ?? stderr;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
