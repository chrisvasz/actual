import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDriveBackup, lastScheduledAt } from './drive-backup';

const HOUR = 60 * 60 * 1000;
const env = {
  RCLONE_CONFIG_GDRIVE_TYPE: 'drive',
  RCLONE_CONFIG_GDRIVE_TOKEN: '{}',
};

let root: string;
let dataDir: string;
let remoteDir: string;
let clock: number;
let rcloneCalls: string[][];
// rclone's stderr for a failing run, or null for success.
let rcloneStderr: string | null;
let touches = 0;

// Stands in for rclone: `copyto` drops the archive into remoteDir.
async function fakeRclone(args: string[]) {
  rcloneCalls.push(args);
  if (rcloneStderr) {
    throw Object.assign(new Error('Command failed'), { stderr: rcloneStderr });
  }
  if (args[0] === 'copyto') {
    fs.copyFileSync(args[1], path.join(remoteDir, path.basename(args[2])));
  } else if (args[0] === 'deletefile') {
    fs.rmSync(path.join(remoteDir, path.basename(args[1])));
  } else if (args[0] === 'lsjson') {
    const entries = uploads().map(name => ({ Name: name, Size: 1 }));
    return { stdout: JSON.stringify(entries) };
  }
  return { stdout: '' };
}

function makeBackup(overrides: Record<string, string | undefined> = env) {
  return createDriveBackup({
    dataDir,
    env: overrides,
    now: () => clock,
    rclone: fakeRclone,
  });
}

function touch(file: string, contents: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
  // Each write lands strictly later than the last, whatever the fs
  // resolution, and just after the fake clock.
  touches += 1;
  const time = new Date(clock + touches * 1000);
  fs.utimesSync(file, time, time);
}

function uploads() {
  return fs.readdirSync(remoteDir).sort();
}

function change() {
  touch(path.join(dataDir, 'user-files', 'file-1.blob'), String(touches));
}

// Moves the clock to hh:mm UTC on the given day of December 2026.
function setClock(day: number, time: string) {
  clock = Date.parse(`2026-12-${String(day).padStart(2, '0')}T${time}:00Z`);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-backup-test-'));
  dataDir = path.join(root, 'data');
  remoteDir = path.join(root, 'remote');
  fs.mkdirSync(remoteDir);
  clock = Date.parse('2026-11-30T12:00:00Z');
  touches = 0;
  touch(path.join(dataDir, 'user-files', 'file-1.blob'), 'budget');
  clock += 60 * 1000;
  rcloneCalls = [];
  rcloneStderr = null;
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('drive backup', () => {
  it('is disabled when no rclone remote is configured', async () => {
    const backup = makeBackup({});
    await backup.checkNow();
    expect(backup.getStatus().state).toBe('disabled');
    expect(rcloneCalls).toEqual([]);
  });

  it('uploads a consistent copy of a live WAL database', async () => {
    fs.mkdirSync(path.join(dataDir, 'server-files'));
    const live = new Database(path.join(dataDir, 'server-files', 'a.sqlite'));
    live.pragma('journal_mode = WAL');
    live.pragma('wal_autocheckpoint = 0');
    live.exec('create table t (x)');
    live.prepare('insert into t values (?)').run('uncheckpointed');

    const backup = makeBackup();
    await backup.checkNow();
    live.close();

    expect(uploads()).toEqual(['actual-2026-11-30T12-01-00Z.tar.gz']);
    const out = path.join(root, 'out');
    fs.mkdirSync(out);
    execFileSync('tar', [
      '-xzf',
      path.join(remoteDir, uploads()[0]),
      '-C',
      out,
    ]);
    const copy = new Database(path.join(out, 'server-files', 'a.sqlite'));
    expect(copy.prepare('select x from t').all()).toEqual([
      { x: 'uncheckpointed' },
    ]);
    copy.close();
    expect(fs.existsSync(path.join(out, 'server-files', 'a.sqlite-wal'))).toBe(
      false,
    );
    expect(
      fs.readFileSync(path.join(out, 'user-files', 'file-1.blob'), 'utf8'),
    ).toBe('budget');

    expect(backup.getStatus()).toMatchObject({
      state: 'ok',
      lastSuccessAt: clock,
      lastSuccessFile: 'actual-2026-11-30T12-01-00Z.tar.gz',
    });
  });

  it('backs up right away the first time, then once a night when changed', async () => {
    const backup = makeBackup();
    await backup.checkNow();
    expect(uploads()).toHaveLength(1);

    // Same day: later changes wait for the night.
    change();
    clock += 2 * HOUR;
    await backup.checkNow();
    expect(uploads()).toHaveLength(1);

    setClock(1, '03:05');
    await backup.checkNow();
    expect(uploads()).toHaveLength(2);
    expect(uploads()[1]).toBe('actual-2026-12-01T03-05-00Z.tar.gz');

    // Nothing changed by the next night: no backup.
    setClock(2, '03:05');
    await backup.checkNow();
    expect(uploads()).toHaveLength(2);
    expect(backup.getStatus()).toMatchObject({
      state: 'ok',
      schedule: '03:00 UTC',
    });
  });

  it('retries a failed night hourly, and alerts after three nights', async () => {
    const backup = makeBackup();
    await backup.checkNow();
    change();
    rcloneStderr = 'Starting\nFailed to copy: invalid_grant';

    setClock(1, '03:05');
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({
      state: 'retrying',
      failedNights: 1,
      lastError: 'Failed to copy: invalid_grant',
    });

    // Within the hour: no retry. After it: a retry, still the same night.
    setClock(1, '03:30');
    await backup.checkNow();
    expect(rcloneCalls.filter(call => call[0] === 'copyto')).toHaveLength(2);
    setClock(1, '04:10');
    await backup.checkNow();
    expect(rcloneCalls.filter(call => call[0] === 'copyto')).toHaveLength(3);
    expect(backup.getStatus()).toMatchObject({
      state: 'retrying',
      failedNights: 1,
    });

    setClock(2, '03:05');
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({
      state: 'retrying',
      failedNights: 2,
    });
    setClock(3, '03:05');
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({
      state: 'failing',
      failedNights: 3,
    });

    rcloneStderr = null;
    setClock(3, '04:10');
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({ state: 'ok', failedNights: 0 });
  });

  it('prunes old backups but always keeps the newest ten', async () => {
    for (let day = 1; day <= 12; day++) {
      fs.writeFileSync(
        path.join(
          remoteDir,
          `actual-2026-01-${String(day).padStart(2, '0')}T03-00-00Z.tar.gz`,
        ),
        'old',
      );
    }
    fs.writeFileSync(path.join(remoteDir, 'notes.txt'), 'not a backup');

    const backup = makeBackup({ ...env, BACKUP_RETENTION_DAYS: '180' });
    await backup.checkNow();

    // 13 backups, all but today's past 180 days: the oldest 3 go.
    expect(uploads()).toEqual([
      ...Array.from(
        { length: 9 },
        (_, i) =>
          `actual-2026-01-${String(i + 4).padStart(2, '0')}T03-00-00Z.tar.gz`,
      ),
      'actual-2026-11-30T12-01-00Z.tar.gz',
      'notes.txt',
    ]);
  });

  it('finds the last scheduled time in a time zone', () => {
    const at3am = { hour: 3, minute: 0 };
    // 08:30 UTC is 02:30 in Chicago (CST): the last 03:00 was yesterday.
    expect(
      new Date(
        lastScheduledAt(
          Date.parse('2026-12-02T08:30:00Z'),
          at3am,
          'America/Chicago',
        ),
      ).toISOString(),
    ).toBe('2026-12-01T09:00:00.000Z');
    // In summer (CDT), 03:00 Chicago is 08:00 UTC.
    expect(
      new Date(
        lastScheduledAt(
          Date.parse('2026-07-02T08:30:00Z'),
          at3am,
          'America/Chicago',
        ),
      ).toISOString(),
    ).toBe('2026-07-02T08:00:00.000Z');
    // Rolls back across a month boundary.
    expect(
      new Date(
        lastScheduledAt(Date.parse('2026-12-01T01:00:00Z'), at3am, 'UTC'),
      ).toISOString(),
    ).toBe('2026-11-30T03:00:00.000Z');
  });

  it('leaves login sessions out of the uploaded account database', async () => {
    fs.mkdirSync(path.join(dataDir, 'server-files'));
    const account = new Database(
      path.join(dataDir, 'server-files', 'account.sqlite'),
    );
    account.exec(
      "CREATE TABLE sessions (token TEXT); INSERT INTO sessions VALUES ('secret-token'); CREATE TABLE files (id TEXT); INSERT INTO files VALUES ('budget-1')",
    );

    const backup = makeBackup();
    await backup.checkNow();
    expect(account.prepare('SELECT token FROM sessions').all()).toEqual([
      { token: 'secret-token' },
    ]);
    account.close();

    const out = path.join(root, 'out');
    fs.mkdirSync(out);
    execFileSync('tar', [
      '-xzf',
      path.join(remoteDir, uploads()[0]),
      '-C',
      out,
    ]);
    const copyPath = path.join(out, 'server-files', 'account.sqlite');
    expect(fs.readFileSync(copyPath).includes('secret-token')).toBe(false);
    const copy = new Database(copyPath);
    expect(copy.prepare('SELECT id FROM files').all()).toEqual([
      { id: 'budget-1' },
    ]);
    copy.close();
  });

  it('recovers from a corrupt state file', async () => {
    fs.writeFileSync(
      path.join(dataDir, '.drive-backup-state.json'),
      '{"lastSu',
    );
    const backup = makeBackup();
    await backup.checkNow();
    expect(uploads()).toHaveLength(1);
    expect(backup.getStatus().state).toBe('ok');
    expect(
      JSON.parse(
        fs.readFileSync(path.join(dataDir, '.drive-backup-state.json'), 'utf8'),
      ),
    ).toMatchObject({ lastSuccessFile: uploads()[0] });
  });

  it('reports a missing token as a failed night', async () => {
    const backup = makeBackup({ RCLONE_CONFIG_GDRIVE_TYPE: 'drive' });
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({
      state: 'retrying',
      failedNights: 1,
      lastError:
        'RCLONE_CONFIG_GDRIVE_TOKEN is not set, so nothing can be uploaded.',
    });
  });

  it('reports changes left without a backup for three nights as stale', async () => {
    const backup = makeBackup();
    await backup.checkNow();
    change();

    clock += 72 * HOUR;
    expect(backup.getStatus().state).toBe('ok');
    clock += 2 * HOUR;
    expect(backup.getStatus().state).toBe('stale');
  });
});
