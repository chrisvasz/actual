// Opening one budget in several browser tabs.
//
// Each tab runs its own backend, which keeps the open budget in memory and
// persists every commit to storage. Two tabs can't both write the budget's
// stored files (they'd overwrite each other's pages) or share one CRDT
// node id (the sync server would take their messages for one device's).
// So the first tab to open a budget owns it and writes its files as
// usual. Every other tab opens it in memory: it loads the stored files
// but keeps its changes to them in memory (`persistence.keepInMemory`),
// with a node id of its own, as if it were another device. The tabs
// exchange changes through the sync server, so this needs one: a budget
// that isn't synced can only be open in one tab.
//
// A tab that opened a budget in memory keeps nothing once it closes, so
// a change it hadn't synced yet is lost. It syncs a second after each
// change like any tab, and while something is unsent, the browser asks
// before the tab closes.
//
// The owner holds the Web Lock `actual-budget:<id>` while the budget is
// open. Without Web Locks (the API and tests), a budget always opens as
// the owner.

import * as CRDT from '@actual-app/crdt';

import * as fs from '#platform/server/fs';
import * as persistence from '#platform/server/persistence';
import * as prefs from '#server/prefs';
import { getServer } from '#server/server-config';
import { scheduleFullSync, setMessagesSentListener } from '#server/sync';
import * as Platform from '#shared/platform';
import type { MetadataPrefs } from '#types/prefs';

const CHANNEL_NAME = 'actual-tab-copies';

// A tab sent changes to the budget to the sync server
type TabMessage = { type: 'synced'; budgetId: string };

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

type Session = {
  budgetId: string;
  // Set when this tab owns the budget
  release: (() => void) | null;
};

let session: Session | null = null;

// Tests turn tab coordination on (or off again) with this
export function _setTabCoordination(value: TabCoordination | null) {
  releaseBudget();
  channel?.close();
  channel = null;
  coordination = value;
}

function budgetLockName(id: string) {
  return `actual-budget:${id}`;
}

// Takes the lock `name` if no other tab holds it, and holds it until the
// returned function is called
function tryHoldLock(
  locks: LockManager,
  name: string,
): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    locks
      .request(name, { ifAvailable: true }, lock => {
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
    channel = coordination.openChannel(message => {
      if (session && message.budgetId === session.budgetId) {
        scheduleFullSync();
      }
    });
  }
  return channel;
}

export type ClaimResult = 'owner' | 'in-memory' | 'open-in-another-tab';

/**
 * Claims the budget `id` for this tab before it's loaded. The first tab
 * to open it owns its files (`owner`). If another tab has it open, a
 * synced budget opens in memory with a new node id (`in-memory`); one
 * without a sync server can't (`open-in-another-tab`). Call
 * `releaseBudget` once the budget is closed.
 */
export async function claimBudget(id: string): Promise<ClaimResult> {
  releaseBudget();
  if (!coordination) {
    return 'owner';
  }

  const release = await tryHoldLock(coordination.locks, budgetLockName(id));
  if (release) {
    session = { budgetId: id, release };
    return 'owner';
  }

  const metadataPath = fs.join(fs.getBudgetDir(id), 'metadata.json');
  let metadata: MetadataPrefs;
  try {
    metadata = JSON.parse(await fs.readFile(metadataPath));
  } catch {
    return 'open-in-another-tab';
  }
  if (!metadata.groupId || !metadata.cloudFileId || !getServer()) {
    return 'open-in-another-tab';
  }

  persistence.keepInMemory(fs.getBudgetDir(id));
  session = { budgetId: id, release: null };
  globalThis.addEventListener?.('beforeunload', warnOfUnsentChanges);
  // Loading the budget gives it a node id of its own
  await fs.writeFile(
    metadataPath,
    JSON.stringify({ ...metadata, resetClock: true }),
  );
  return 'in-memory';
}

/**
 * Lets other tabs have the budget this tab claimed, and drops whatever it
 * kept in memory. Call it once the database is closed and the prefs are
 * unloaded.
 */
export function releaseBudget() {
  const current = session;
  if (!current) {
    return;
  }
  session = null;
  setMessagesSentListener(null);
  if (current.release) {
    current.release();
  } else {
    globalThis.removeEventListener?.('beforeunload', warnOfUnsentChanges);
    persistence.keepInMemory(null);
  }
}

/** Whether this tab has the open budget in memory rather than owning it. */
export function isInMemory(): boolean {
  return session != null && session.release == null;
}

/** Whether another tab owns the budget `id`. */
export async function isOpenInAnotherTab(id: string): Promise<boolean> {
  if (!coordination || (session?.budgetId === id && session.release)) {
    return false;
  }
  const { held = [] } = await coordination.locks.query();
  return held.some(lock => lock.name === budgetLockName(id));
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

function warnOfUnsentChanges(event: Event) {
  if (prefs.getPrefs() && !isFullySynced()) {
    // Makes the browser ask before the tab closes
    event.preventDefault();
  }
}

/**
 * Called once the claimed budget is open and syncing: from then on, when
 * this tab sends changes to the server, other tabs with the budget open
 * sync right away instead of waiting for their next sync.
 */
export function startSyncNudges() {
  const current = session;
  const channel = getChannel();
  if (!current || !channel) {
    return;
  }
  setMessagesSentListener(() =>
    channel.post({ type: 'synced', budgetId: current.budgetId }),
  );
}
