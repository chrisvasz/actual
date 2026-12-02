// Opening one budget in several browser tabs.
//
// Each tab runs its own backend, which keeps the open budget in memory and
// persists every commit to storage. Two tabs can't share one stored copy
// (they'd overwrite each other's pages) or one CRDT node id (the sync
// server would take their messages for one device's). So the first tab to
// open a budget owns its stored files, and every other tab opens a copy of
// them with a node id of its own, as if it were another device: the tabs
// exchange changes through the sync server. That needs a sync server, so a
// budget that isn't synced can only be open in one tab.
//
// Web Locks tell the tabs apart: the owner holds `actual-budget:<id>` and
// each copy `actual-budget-copy:<copyId>`, for as long as the budget is
// open. A browser releases a closed tab's locks, so a copy whose lock is
// free belongs to no tab. Such a copy may hold changes its tab never got
// to send (a tab can't sync while it closes), so before it's removed, a
// tab with its budget open applies the copy's own messages: they keep
// their timestamps and node id, so applying them is like receiving them
// from the server, and that tab's next sync sends them on. Every tab with
// a budget open waits on the locks of that budget's copies, so this
// happens as soon as a copy's tab closes; copies no tab was waiting on are
// handled when their budget is next opened.
//
// Without Web Locks (the API and tests), a budget always opens as it is.

import * as CRDT from '@actual-app/crdt';
import { v4 as uuidv4 } from 'uuid';

import { captureException } from '#platform/exceptions';
import * as fs from '#platform/server/fs';
import { logger } from '#platform/server/log';
import * as persistence from '#platform/server/persistence';
import * as sqlite from '#platform/server/sqlite';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import { getServer } from '#server/server-config';
import {
  applyMessages,
  checkSyncingMode,
  scheduleFullSync,
  setMessagesSentListener,
} from '#server/sync';
import type { Message } from '#server/sync';
import { deserializeValueSafe } from '#server/sync/serialization';
import * as Platform from '#shared/platform';
import type { MetadataPrefs } from '#types/prefs';

// Copies live next to the budgets. The name can't be a budget id (those
// have no dots), and the budget list skips it (it has no metadata.json).
const COPIES_DIR = '.tab-copies';
const CHANNEL_NAME = 'actual-tab-copies';

type TabMessage =
  // A tab opened a copy of the budget
  | { type: 'copy-opened'; budgetId: string; copyId: string }
  // A tab sent changes to the budget to the sync server
  | { type: 'synced'; budgetId: string };

type Channel = { post: (message: TabMessage) => void; close: () => void };

export type TabCoordination = {
  locks: LockManager;
  openChannel: (onMessage: (message: TabMessage) => void) => Channel | null;
};

function openBroadcastChannel(
  onMessage: (message: TabMessage) => void,
): Channel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = event => onMessage(event.data as TabMessage);
  return {
    post: message => channel.postMessage(message),
    close: () => channel.close(),
  };
}

let coordination: TabCoordination | null =
  Platform.isBrowser && globalThis.navigator?.locks
    ? { locks: globalThis.navigator.locks, openChannel: openBroadcastChannel }
    : null;
let channel: Channel | null = null;

// Tests turn tab coordination on (or off again) with this
export function _setTabCoordination(value: TabCoordination | null) {
  channel?.close();
  channel = null;
  session?.stopWatching.abort();
  session = null;
  coordination = value;
}

type Session = {
  budgetId: string;
  release: () => void;
  // Set when this tab opened a copy of the budget
  copy: { id: string; dir: string } | null;
  // Copies this tab waits on
  watching: Set<string>;
  stopWatching: AbortController;
};

let session: Session | null = null;

function budgetLockName(id: string) {
  return `actual-budget:${id}`;
}

function copyLockName(copyId: string) {
  return `actual-budget-copy:${copyId}`;
}

// Takes the lock `name` and holds it until the returned function is
// called. With `ifAvailable`, resolves to null if another tab holds it.
function holdLock(
  locks: LockManager,
  name: string,
  { ifAvailable }: { ifAvailable: boolean },
): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    locks
      .request(name, { ifAvailable }, lock => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        return new Promise<void>(release => resolve(() => release()));
      })
      .catch(reject);
  });
}

function getChannel(): Channel | null {
  if (coordination && !channel) {
    channel = coordination.openChannel(onTabMessage);
  }
  return channel;
}

function onTabMessage(message: TabMessage) {
  if (!session || message.budgetId !== session.budgetId) {
    return;
  }
  if (message.type === 'copy-opened') {
    watchCopy(message.copyId);
  } else if (message.type === 'synced') {
    scheduleFullSync();
  }
}

function copiesDir() {
  return fs.join(fs.getDocumentDir(), COPIES_DIR);
}

async function readMetadata(dir: string): Promise<MetadataPrefs | null> {
  const path = fs.join(dir, 'metadata.json');
  if (!(await fs.exists(path))) {
    return null;
  }
  try {
    return JSON.parse(await fs.readFile(path));
  } catch {
    return null;
  }
}

export type ClaimResult = 'owner' | 'copy' | 'open-in-another-tab';

/**
 * Claims the budget `id` for this tab before it's loaded. The first tab
 * to open it owns its files (`owner`). If another tab has it open, a
 * synced budget is copied for this tab (`copy`): from then on
 * `fs.getBudgetDir(id)` points at the copy, which opens with a new node
 * id. A budget without a sync server can't be copied
 * (`open-in-another-tab`). Call `releaseBudget` when the budget closes.
 */
export async function claimBudget(id: string): Promise<ClaimResult> {
  await releaseBudget({ isFullySynced: false });
  if (!coordination) {
    return 'owner';
  }
  const { locks } = coordination;

  const release = await holdLock(locks, budgetLockName(id), {
    ifAvailable: true,
  });
  if (release) {
    session = newSession(id, release, null);
    return 'owner';
  }

  const metadata = await readMetadata(fs.getBudgetDir(id));
  if (!metadata?.groupId || !metadata.cloudFileId || !getServer()) {
    return 'open-in-another-tab';
  }

  const copyId = uuidv4();
  const releaseCopy = await holdLock(locks, copyLockName(copyId), {
    ifAvailable: false,
  });
  if (!releaseCopy) {
    throw new Error('Could not lock a new copy');
  }
  const dir = fs.join(copiesDir(), copyId);
  try {
    await copyBudgetFiles(fs.getBudgetDir(id), dir);
  } catch (e) {
    await fs.removeDirRecursively(dir).catch(error => {
      logger.warn('Could not remove an unfinished tab copy', error);
    });
    releaseCopy();
    throw e;
  }
  fs._setBudgetDirOverride({ id, dir });
  session = newSession(id, releaseCopy, { id: copyId, dir });
  getChannel()?.post({ type: 'copy-opened', budgetId: id, copyId });
  return 'copy';
}

function newSession(
  budgetId: string,
  release: () => void,
  copy: Session['copy'],
): Session {
  return {
    budgetId,
    release,
    copy,
    watching: new Set(copy ? [copy.id] : []),
    stopWatching: new AbortController(),
  };
}

// Copies the database first: a copy without metadata is an unfinished
// one. The copy gets a node id of its own when it opens (`resetClock`).
async function copyBudgetFiles(from: string, to: string) {
  const metadata = await fs.readFile(fs.join(from, 'metadata.json'));
  if (!(await fs.exists(copiesDir()))) {
    await fs.mkdir(copiesDir());
  }
  await fs.mkdir(to);
  await fs.copyFile(fs.join(from, 'db.sqlite'), fs.join(to, 'db.sqlite'));
  await fs.writeFile(
    fs.join(to, 'metadata.json'),
    JSON.stringify({ ...JSON.parse(metadata), resetClock: true }),
  );
}

/** Whether this tab has the open budget's copy rather than its files. */
export function isCopy(): boolean {
  return session?.copy != null;
}

/** Whether another tab has the budget `id` open as its owner. */
export async function isOpenInAnotherTab(id: string): Promise<boolean> {
  if (!coordination || (session?.budgetId === id && !session.copy)) {
    return false;
  }
  const { held = [] } = await coordination.locks.query();
  return held.some(lock => lock.name === budgetLockName(id));
}

/**
 * Lets other tabs have the budget this tab claimed. Call it once the
 * database is closed and the prefs are unloaded, with what
 * `isFullySynced` said before that. A copy whose changes all reached the
 * server is removed; otherwise it stays for the owner to apply them.
 */
export async function releaseBudget({
  isFullySynced,
}: {
  isFullySynced: boolean;
}): Promise<void> {
  const current = session;
  if (!current) {
    return;
  }
  session = null;
  current.stopWatching.abort();
  setMessagesSentListener(null);
  if (current.copy) {
    fs._setBudgetDirOverride(null);
    if (isFullySynced) {
      await fs.removeDirRecursively(current.copy.dir).catch(error => {
        logger.warn('Could not remove a tab copy', error);
      });
    }
  }
  current.release();
}

/** Whether every change to the open budget has reached the server. */
export function isFullySynced(): boolean {
  const { lastSyncedTimestamp } = prefs.getPrefs() ?? {};
  // No clock when the budget failed to open before loading it
  const clock = CRDT.getClock() as CRDT.Clock | undefined;
  return (
    lastSyncedTimestamp != null &&
    lastSyncedTimestamp === clock?.timestamp.toString()
  );
}

/**
 * Called once the claimed budget is open and syncing: tells other tabs
 * when this one sends changes, and in the tab that owns the budget,
 * applies the changes left in copies no tab has open, and from then on in
 * every copy whose tab closes. Only the owner does that: its files are
 * the budget's own, so what it takes over is never lost with a copy.
 */
export async function watchCopies(): Promise<void> {
  const current = session;
  if (!current) {
    return;
  }
  const channel = getChannel();
  if (channel) {
    setMessagesSentListener(() =>
      channel.post({ type: 'synced', budgetId: current.budgetId }),
    );
  }

  if (current.copy) {
    return;
  }
  await fs.rescan();
  if (!(await fs.exists(copiesDir())) || session !== current) {
    return;
  }
  for (const copyId of await fs.listDir(copiesDir())) {
    watchCopy(copyId);
  }
}

// Applies the copy's changes once no tab has it open. A copy of another
// budget is left alone, unless that budget is gone.
function watchCopy(copyId: string) {
  const current = session;
  if (
    !coordination ||
    !current ||
    current.copy ||
    current.watching.has(copyId)
  ) {
    return;
  }
  current.watching.add(copyId);
  coordination.locks
    .request(
      copyLockName(copyId),
      { signal: current.stopWatching.signal },
      async () => {
        if (session === current) {
          await recoverCopy(fs.join(copiesDir(), copyId));
        }
      },
    )
    .catch(error => {
      if (!current.stopWatching.signal.aborted) {
        logger.warn('Could not recover a tab copy', error);
        captureException(error);
      }
    });
}

export type RecoverResult = 'applied' | 'removed' | 'kept';

/**
 * Applies the changes made in the copy at `dir` to the open budget and
 * removes the copy. Only call it while holding the copy's lock. A copy
 * that never opened or belongs to a budget that was reset or deleted is
 * removed without applying anything; one of another budget is kept.
 */
export async function recoverCopy(dir: string): Promise<RecoverResult> {
  await fs.rescan();
  if (!(await fs.exists(dir))) {
    return 'removed';
  }
  const metadata = await readMetadata(dir);
  const open = prefs.getPrefs();
  if (!open) {
    return 'kept';
  }

  if (metadata && metadata.id !== open.id) {
    // Another budget's: keep it until that budget is opened, unless the
    // budget is gone
    let budgetExists = false;
    try {
      // (Not the directory: another tab's deletion can leave it behind
      // in this tab's tree)
      budgetExists = await fs.exists(
        fs.join(fs.getBudgetDir(metadata.id), 'metadata.json'),
      );
    } catch {
      // An invalid id
    }
    if (budgetExists) {
      return 'kept';
    }
    await fs.removeDirRecursively(dir);
    return 'removed';
  }

  // Unfinished copies (no metadata) and copies that never got their own
  // node id hold no changes of their own
  if (metadata && !metadata.resetClock && metadata.groupId === open.groupId) {
    // Merging needs syncing on, to compare the changes with what's here
    if (!checkSyncingMode('enabled')) {
      return 'kept';
    }
    const messages = await readOwnMessages(fs.join(dir, 'db.sqlite'));
    // (A copy never shares a node id with this tab, but if it somehow
    // did, its messages are this tab's own and mustn't come in as
    // received ones)
    if (
      messages.length === 0 ||
      messages[0].timestamp.node() === CRDT.getClock().timestamp.node()
    ) {
      await fs.removeDirRecursively(dir);
      return 'removed';
    }
    const applied = await runMutator(async () => {
      if (prefs.getPrefs() !== open) {
        return false;
      }
      applyMessages(messages, true);
      return true;
    });
    if (!applied) {
      return 'kept';
    }
    logger.info(`Merged ${messages.length} messages from a closed tab`);
    scheduleFullSync();
    // The copy goes only once this budget has stored what it took over
    await persistence.flush();
    await fs.removeDirRecursively(dir);
    return 'applied';
  }

  await fs.removeDirRecursively(dir);
  return 'removed';
}

// The messages the copy's own node made. The rest came from the server
// or from the budget it was copied from.
async function readOwnMessages(path: string): Promise<Message[]> {
  const bytes = await fs.readFile(path, 'binary');
  const db = await sqlite.openDatabase(bytes);
  try {
    const clockRow = sqlite.runQuery<{ clock: string }>(
      db,
      'SELECT clock FROM messages_clock',
      [],
      true,
    )[0];
    if (!clockRow) {
      return [];
    }
    const node = CRDT.deserializeClock(clockRow.clock).timestamp.node();
    const rows = sqlite.runQuery<{
      timestamp: string;
      dataset: string;
      row: string;
      column: string;
      value: string;
    }>(
      db,
      'SELECT timestamp, dataset, row, column, value FROM messages_crdt WHERE timestamp LIKE ? ORDER BY timestamp',
      ['%-' + node],
      true,
    );
    return rows.flatMap(row => {
      const timestamp = CRDT.Timestamp.parse(row.timestamp);
      return timestamp
        ? [
            {
              dataset: row.dataset,
              row: row.row,
              column: row.column,
              value: deserializeValueSafe(row.value),
              timestamp,
            },
          ]
        : [];
    });
  } finally {
    sqlite.closeDatabase(db);
  }
}
