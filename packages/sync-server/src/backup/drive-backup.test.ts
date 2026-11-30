import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDriveBackup } from './drive-backup';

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
  return fs.readdirSync(remoteDir);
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

  it('skips unchanged data, and backs up changes once they settle', async () => {
    const backup = makeBackup();
    await backup.checkNow();
    expect(uploads()).toHaveLength(1);

    clock += 2 * HOUR;
    await backup.checkNow();
    expect(uploads()).toHaveLength(1);

    // Still being edited, and the last backup is under an hour old: wait.
    touch(path.join(dataDir, 'user-files', 'file-1.blob'), 'changed');
    await backup.checkNow();
    expect(uploads()).toHaveLength(2);
    touch(path.join(dataDir, 'user-files', 'file-1.blob'), 'again');
    clock += 30 * 1000;
    await backup.checkNow();
    expect(uploads()).toHaveLength(2);

    // Quiet for a few minutes: back it up before the machine goes idle.
    clock += 5 * 60 * 1000;
    await backup.checkNow();
    expect(uploads()).toHaveLength(3);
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

  it('reports a missing token as a failure', async () => {
    const backup = makeBackup({ RCLONE_CONFIG_GDRIVE_TYPE: 'drive' });
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({
      state: 'failing',
      lastError:
        'RCLONE_CONFIG_GDRIVE_TOKEN is not set, so nothing can be uploaded.',
    });
  });

  it('reports a failed upload, then recovers on the next check', async () => {
    rcloneStderr = 'Starting\nFailed to copy: invalid_grant';
    const backup = makeBackup();
    await backup.checkNow();
    expect(backup.getStatus()).toMatchObject({
      state: 'failing',
      lastError: 'Failed to copy: invalid_grant',
      lastErrorAt: clock,
    });

    rcloneStderr = null;
    clock += 5 * 60 * 1000;
    await backup.checkNow();
    expect(backup.getStatus().state).toBe('ok');
  });

  it('reports changes left without a backup for a day as stale', async () => {
    const backup = makeBackup();
    await backup.checkNow();
    touch(path.join(dataDir, 'user-files', 'file-1.blob'), 'changed');

    clock += 23 * HOUR;
    expect(backup.getStatus().state).toBe('ok');
    clock += 2 * HOUR;
    expect(backup.getStatus().state).toBe('stale');
  });
});
