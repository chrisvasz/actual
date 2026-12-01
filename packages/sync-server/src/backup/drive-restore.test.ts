import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getAccountDb } from '#account-db';
import { FilesService } from '#app-sync/services/files-service';
import { getPathForGroupFile, getPathForUserFile } from '#util/paths';
import type { FileId, GroupId } from '#util/paths';

import { createDriveBackup } from './drive-backup';
import { createDriveRestore, RestoreError } from './drive-restore';

const env = {
  RCLONE_CONFIG_GDRIVE_TYPE: 'drive',
  RCLONE_CONFIG_GDRIVE_TOKEN: '{}',
};

let root: string;
let dataDir: string;
let remoteDir: string;
let restoredIds: string[];

// Stands in for rclone against a local folder playing the Drive remote.
async function fakeRclone(args: string[]) {
  const [command, from, to] = args;
  const local = (remotePath: string) =>
    path.join(remoteDir, path.basename(remotePath));
  if (command === 'copyto' && from.startsWith('gdrive:')) {
    fs.copyFileSync(local(from), to);
  } else if (command === 'copyto') {
    fs.copyFileSync(from, local(to));
  } else if (command === 'lsjson') {
    const entries = fs.readdirSync(remoteDir).map(name => ({
      Name: name,
      Size: fs.statSync(path.join(remoteDir, name)).size,
    }));
    return { stdout: JSON.stringify(entries) };
  }
  return { stdout: '' };
}

// Builds a data directory with one budget and backs it up to remoteDir.
async function makeBackup() {
  const serverFiles = path.join(dataDir, 'server-files');
  const userFiles = path.join(dataDir, 'user-files');
  fs.mkdirSync(serverFiles, { recursive: true });
  fs.mkdirSync(userFiles, { recursive: true });

  const account = new Database(path.join(serverFiles, 'account.sqlite'));
  account.exec(
    'CREATE TABLE files (id TEXT PRIMARY KEY, group_id TEXT, sync_version SMALLINT, encrypt_meta TEXT, encrypt_keyid TEXT, encrypt_salt TEXT, encrypt_test TEXT, deleted BOOLEAN DEFAULT FALSE, name TEXT)',
  );
  account
    .prepare(
      'INSERT INTO files (id, group_id, sync_version, name, deleted) VALUES (?, ?, ?, ?, ?)',
    )
    .run('budget-1', 'group-1', 2, 'Family Budget', 0);
  account
    .prepare(
      'INSERT INTO files (id, group_id, sync_version, name, deleted) VALUES (?, ?, ?, ?, ?)',
    )
    .run('no-blob', null, 2, 'Never uploaded', 0);
  account.close();

  fs.writeFileSync(path.join(userFiles, 'file-budget-1.blob'), 'zipped budget');
  const group = new Database(path.join(userFiles, 'group-group-1.sqlite'));
  group.exec("CREATE TABLE messages (x); INSERT INTO messages VALUES ('m1')");
  group.close();

  const backup = createDriveBackup({ dataDir, env, rclone: fakeRclone });
  await backup.checkNow();
  return fs.readdirSync(remoteDir)[0];
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-restore-test-'));
  dataDir = path.join(root, 'data');
  remoteDir = path.join(root, 'remote');
  fs.mkdirSync(remoteDir);
  restoredIds = [];
});

afterEach(() => {
  const filesService = new FilesService(getAccountDb());
  for (const id of restoredIds) {
    const file = filesService.get(id as FileId);
    fs.rmSync(getPathForUserFile(id as FileId), { force: true });
    fs.rmSync(getPathForGroupFile(file.groupId as GroupId), { force: true });
    getAccountDb().mutate('DELETE FROM files WHERE id = ?', [id]);
  }
  fs.rmSync(root, { recursive: true, force: true });
});

describe('drive restore', () => {
  it('lists backups newest first, ignoring other files', async () => {
    fs.writeFileSync(
      path.join(remoteDir, 'actual-2026-11-01T08-00-00Z.tar.gz'),
      'a',
    );
    fs.writeFileSync(
      path.join(remoteDir, 'actual-2026-11-30T16-05-00Z.tar.gz'),
      'bb',
    );
    fs.writeFileSync(path.join(remoteDir, 'notes.txt'), 'x');

    const restore = createDriveRestore({ env, rclone: fakeRclone });
    expect(await restore.listBackups()).toEqual([
      {
        name: 'actual-2026-11-30T16-05-00Z.tar.gz',
        takenAt: '2026-11-30T16:05:00Z',
        size: 2,
      },
      {
        name: 'actual-2026-11-01T08-00-00Z.tar.gz',
        takenAt: '2026-11-01T08:00:00Z',
        size: 1,
      },
    ]);
  });

  it('lists the budgets a backup can restore', async () => {
    const backup = await makeBackup();
    const restore = createDriveRestore({ env, rclone: fakeRclone });
    expect(await restore.listBudgets(backup)).toEqual([
      {
        fileId: 'budget-1',
        name: 'Family Budget',
        isEncrypted: false,
        isDeleted: false,
      },
    ]);
  });

  it('restores a budget as a new file with its synced changes', async () => {
    const backup = await makeBackup();
    const restore = createDriveRestore({ env, rclone: fakeRclone });
    const restored = await restore.restoreBudget(backup, 'budget-1');
    restoredIds.push(restored.fileId);

    expect(restored.fileId).not.toBe('budget-1');
    const file = new FilesService(getAccountDb()).get(
      restored.fileId as FileId,
    );
    expect(file.name).toMatch(
      /^Family Budget \(restored from \d{4}-\d{2}-\d{2}\)$/,
    );
    expect(file.groupId).not.toBe('group-1');
    expect(Number(file.syncVersion)).toBe(2);

    expect(
      fs.readFileSync(getPathForUserFile(restored.fileId as FileId), 'utf8'),
    ).toBe('zipped budget');
    const group = new Database(getPathForGroupFile(file.groupId as GroupId));
    expect(group.prepare('SELECT x FROM messages').all()).toEqual([
      { x: 'm1' },
    ]);
    group.close();
  });

  it('refuses names that are not backups and budgets not in the backup', async () => {
    const backup = await makeBackup();
    const restore = createDriveRestore({ env, rclone: fakeRclone });
    await expect(restore.listBudgets('../account.sqlite')).rejects.toThrow(
      RestoreError,
    );
    await expect(restore.restoreBudget(backup, 'no-blob')).rejects.toThrow(
      RestoreError,
    );
  });
});
