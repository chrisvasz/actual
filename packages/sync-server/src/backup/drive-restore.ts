// Restores a budget from an off-site backup (see drive-backup.ts) as a NEW
// budget on this server. Nothing existing is overwritten: the restored copy
// gets its own file and sync-group ids, and the person can compare it with
// the current budget before deleting either one.
//
// A backup holds, per budget, the last full upload (file-<id>.blob) and the
// changes synced since (group-<id>.sqlite). Restoring copies both under new
// ids; a client that downloads the copy adopts the new ids and replays those
// changes, so it opens the budget as it was at backup time.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';

import { getAccountDb } from '#account-db';
import { File, FilesService } from '#app-sync/services/files-service';
import {
  getPathForGroupFile,
  getPathForUserFile,
  isValidFileId,
  isValidGroupId,
} from '#util/paths';

import {
  backupRemote,
  COMMAND_TIMEOUT_MS,
  run,
  runRclone,
} from './drive-backup';
import type { Rclone } from './drive-backup';

const BACKUP_NAME =
  /^actual-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-\d{2}Z\.tar\.gz$/;

export type BackupEntry = {
  name: string;
  // ISO timestamp the backup was taken, read from its name.
  takenAt: string;
  size: number;
};

export type BackupBudget = {
  fileId: string;
  name: string;
  isEncrypted: boolean;
  isDeleted: boolean;
};

export class RestoreError extends Error {}

type BackupRow = {
  id: string;
  group_id: string | null;
  sync_version: string | null;
  name: string | null;
  encrypt_meta: string | null;
  encrypt_salt: string | null;
  encrypt_test: string | null;
  encrypt_keyid: string | null;
  deleted: number;
};

type RestoreOptions = {
  env?: NodeJS.ProcessEnv;
  rclone?: Rclone;
  getFilesService?: () => FilesService;
};

export function createDriveRestore({
  env = process.env,
  rclone = runRclone,
  getFilesService = () => new FilesService(getAccountDb()),
}: RestoreOptions = {}) {
  const remote = backupRemote(env);
  // The most recently fetched backup, kept so listing its budgets and then
  // restoring one downloads it once.
  let cached: { name: string; dir: string } | null = null;
  // Operations that touch the cached backup run one at a time, so fetching a
  // different backup cannot delete the one a restore is copying from.
  let queue: Promise<unknown> = Promise.resolve();

  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  }

  async function listBackups(): Promise<BackupEntry[]> {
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
                takenAt: takenAt(entry.Name),
                size: entry.Size,
              },
            ]
          : [],
      )
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  async function fetchBackup(name: string) {
    if (!BACKUP_NAME.test(name)) {
      throw new RestoreError(`Not a backup file: ${name}`);
    }
    if (cached?.name === name && fs.existsSync(cached.dir)) {
      return cached.dir;
    }

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-restore-'));
    try {
      const archive = path.join(dir, name);
      await rclone(['copyto', `${remote}/${name}`, archive]);
      fs.mkdirSync(path.join(dir, 'data'));
      await run(
        'tar',
        [
          '-xzf',
          archive,
          '-C',
          path.join(dir, 'data'),
          '--no-same-owner',
          '--no-same-permissions',
        ],
        { timeout: COMMAND_TIMEOUT_MS },
      );
      fs.rmSync(archive);
    } catch (error) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw error;
    }

    if (cached) {
      fs.rmSync(cached.dir, { recursive: true, force: true });
    }
    cached = { name, dir };
    return dir;
  }

  function readRows(dir: string): BackupRow[] {
    const dbPath = path.join(dir, 'data', 'server-files', 'account.sqlite');
    if (!isRegularFile(dbPath, dir)) {
      throw new RestoreError('This backup has no list of budgets.');
    }
    const db = new Database(dbPath, { readonly: true });
    try {
      return db.prepare('SELECT * FROM files').all() as BackupRow[];
    } finally {
      db.close();
    }
  }

  function blobPath(dir: string, fileId: string) {
    return path.join(dir, 'data', 'user-files', `file-${fileId}.blob`);
  }

  async function listBudgetsNow(backup: string): Promise<BackupBudget[]> {
    const dir = await fetchBackup(backup);
    return readRows(dir)
      .filter(
        row =>
          isValidFileId(row.id) && isRegularFile(blobPath(dir, row.id), dir),
      )
      .map(row => ({
        fileId: row.id,
        name: row.name ?? 'Untitled budget',
        isEncrypted: Boolean(row.encrypt_keyid),
        isDeleted: Boolean(row.deleted),
      }));
  }

  async function restoreBudgetNow(backup: string, fileId: string) {
    const dir = await fetchBackup(backup);
    const row = readRows(dir).find(candidate => candidate.id === fileId);
    if (
      !row ||
      !isValidFileId(row.id) ||
      !isRegularFile(blobPath(dir, row.id), dir)
    ) {
      throw new RestoreError('That budget is not in this backup.');
    }

    const newFileId = uuidv4();
    const newGroupId = uuidv4();
    if (!isValidFileId(newFileId) || !isValidGroupId(newGroupId)) {
      throw new TypeError('UUID format no longer matches expected format');
    }

    const newBlob = getPathForUserFile(newFileId);
    const newGroup = getPathForGroupFile(newGroupId);
    const oldGroup =
      row.group_id && isValidGroupId(row.group_id)
        ? path.join(dir, 'data', 'user-files', `group-${row.group_id}.sqlite`)
        : null;

    const name = `${row.name ?? 'Untitled budget'} (restored from ${takenAt(backup).slice(0, 10)})`;
    try {
      fs.mkdirSync(path.dirname(newBlob), { recursive: true });
      fs.copyFileSync(blobPath(dir, row.id), newBlob);
      // A budget that never synced a change has no group file yet.
      if (oldGroup && isRegularFile(oldGroup, dir)) {
        fs.copyFileSync(oldGroup, newGroup);
      }
      getFilesService().set(
        new File({
          id: newFileId,
          name,
          groupId: newGroupId,
          syncVersion: row.sync_version,
          encryptMeta: row.encrypt_meta,
          encryptSalt: row.encrypt_salt,
          encryptTest: row.encrypt_test,
          encryptKeyId: row.encrypt_keyid,
          deleted: false,
        }),
      );
    } catch (error) {
      fs.rmSync(newBlob, { force: true });
      fs.rmSync(newGroup, { force: true });
      throw error;
    }

    console.log(`[drive-restore] restored "${name}" from ${backup}`);
    return { fileId: newFileId, name };
  }

  return {
    listBackups,
    listBudgets: (backup: string) => serialize(() => listBudgetsNow(backup)),
    restoreBudget: (backup: string, fileId: string) =>
      serialize(() => restoreBudgetNow(backup, fileId)),
  };
}

// Extracted paths must be plain files: a doctored archive could otherwise
// point a symlink at a file on this server and have it copied out.
function isRegularFile(file: string, root: string) {
  try {
    return (
      fs.lstatSync(file).isFile() &&
      fs.realpathSync(file).startsWith(fs.realpathSync(root) + path.sep)
    );
  } catch {
    return false;
  }
}

function takenAt(name: string) {
  const match = BACKUP_NAME.exec(name);
  return match ? `${match[1]}T${match[2]}:${match[3]}:00Z` : '';
}
