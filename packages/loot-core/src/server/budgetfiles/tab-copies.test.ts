import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as CRDT from '@actual-app/crdt';

import * as fs from '#platform/server/fs';
import * as sqlite from '#platform/server/sqlite';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { flushRunningMutators, runHandler } from '#server/mutators';
import * as prefs from '#server/prefs';
import { setSyncingMode, waitForScheduledSyncs } from '#server/sync';
import * as mockSyncServer from '#server/tests/mockSyncServer';

import * as tabCopies from './tab-copies';

const BUDGET_ID = 'tab-budget';
const TEMPLATE = join(__dirname, '../../mocks/files/default-budget-template');

let documentDir: string;
let posted: unknown[];
let onTabMessage: (message: { type: 'synced'; budgetId: string }) => void;
const otherTabLocks: (() => void)[] = [];

// Holds the Web Lock `name` the way another tab would
function holdInAnotherTab(name: string): Promise<() => void> {
  return new Promise(resolve => {
    void navigator.locks.request(
      name,
      () =>
        new Promise<void>(release => {
          const releaseLock = () => release();
          otherTabLocks.push(releaseLock);
          resolve(releaseLock);
        }),
    );
  });
}

async function createBudget(
  id: string,
  metadata: Record<string, unknown> = {
    groupId: 'group',
    cloudFileId: 'cloud-file',
  },
) {
  const dir = fs.getBudgetDir(id);
  await fs.mkdir(dir);
  await fs.copyFile(join(TEMPLATE, 'db.sqlite'), join(dir, 'db.sqlite'));
  await fs.writeFile(
    join(dir, 'metadata.json'),
    JSON.stringify({ id, budgetName: 'Tabs', ...metadata }),
  );
}

async function readClockNode(dbPath: string) {
  const database = await sqlite.openDatabase(dbPath);
  try {
    const [row] = sqlite.runQuery<{ clock: string }>(
      database,
      'SELECT clock FROM messages_clock',
      [],
      true,
    );
    return CRDT.deserializeClock(row.clock).timestamp.node();
  } finally {
    sqlite.closeDatabase(database);
  }
}

async function loadBudget() {
  return runHandler(handlers['load-budget'], { id: BUDGET_ID });
}

async function closeBudget() {
  await runHandler(handlers['close-budget']);
}

beforeEach(() => {
  // The template budget's clock is from 2019, too far from the fake time
  // (`new Date()` reads the real clock, not `Date.now`)
  vi.spyOn(Date, 'now').mockImplementation(() => new Date().getTime());
  documentDir = mkdtempSync(join(tmpdir(), 'actual-tab-copies-'));
  fs._setDocumentDir(documentDir);
  posted = [];
  tabCopies._setTabCoordination({
    locks: navigator.locks,
    openChannel: onMessage => {
      onTabMessage = onMessage;
      return {
        post: message => posted.push(message),
        close: () => undefined,
      };
    },
  });
  mockSyncServer.reset();
});

afterEach(async () => {
  await closeBudget();
  setSyncingMode('disabled');
  otherTabLocks.splice(0).forEach(release => release());
  tabCopies._setTabCoordination(null);
  vi.unstubAllGlobals();
  fs._setDocumentDir(null as unknown as string);
  rmSync(documentDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// (The node filesystem writes straight to disk, so what a tab keeps in
// memory is covered by the web persistence tests)
describe('Opening a budget in several tabs', { timeout: 20_000 }, () => {
  test('the first tab owns the budget', async () => {
    await createBudget(BUDGET_ID);

    expect(await loadBudget()).toEqual({});

    expect(tabCopies.isInMemory()).toBe(false);
    expect(await tabCopies.isOpenInAnotherTab(BUDGET_ID)).toBe(false);
  });

  test('another tab opens it in memory with a node id of its own', async () => {
    await createBudget(BUDGET_ID);
    const ownNode = await readClockNode(
      join(documentDir, BUDGET_ID, 'db.sqlite'),
    );
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    expect(await loadBudget()).toEqual({});

    expect(tabCopies.isInMemory()).toBe(true);
    expect(prefs.getPrefs().id).toBe(BUDGET_ID);
    const node = CRDT.deserializeClock(
      CRDT.serializeClock(CRDT.getClock()),
    ).timestamp.node();
    expect(node).not.toBe(ownNode);
  });

  test('a budget without a sync server opens in one tab only', async () => {
    await createBudget(BUDGET_ID, {});
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    expect(await loadBudget()).toEqual({
      error: 'budget-open-in-another-tab',
    });
    expect(prefs.getPrefs()).toBe(null);
    expect(tabCopies.isInMemory()).toBe(false);
  });

  test('closing the budget lets another tab own it', async () => {
    await createBudget(BUDGET_ID);
    await loadBudget();
    await closeBudget();

    const { held = [] } = await navigator.locks.query();
    expect(held.map(lock => lock.name)).not.toContain(
      `actual-budget:${BUDGET_ID}`,
    );
  });

  test("a budget another tab owns can't be deleted or replaced", async () => {
    await createBudget(BUDGET_ID);
    const release = await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();
    expect(await tabCopies.isOpenInAnotherTab(BUDGET_ID)).toBe(true);

    expect(
      await runHandler(handlers['download-budget'], {
        cloudFileId: 'cloud-file',
        localId: BUDGET_ID,
      }),
    ).toEqual({ error: { reason: 'budget-open-in-another-tab' } });
    expect(await runHandler(handlers['delete-budget'], { id: BUDGET_ID })).toBe(
      'fail',
    );
    expect(await fs.exists(fs.getBudgetDir(BUDGET_ID))).toBe(true);

    release();
    expect(await runHandler(handlers['delete-budget'], { id: BUDGET_ID })).toBe(
      'ok',
    );
  });

  test("a test budget open in another tab isn't made again", async () => {
    await createBudget(BUDGET_ID);
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    expect(
      await runHandler(handlers['create-budget'], {
        testMode: true,
        testBudgetId: BUDGET_ID,
      }),
    ).toEqual({ error: 'budget-open-in-another-tab' });
    expect(await fs.exists(join(documentDir, BUDGET_ID, 'metadata.json'))).toBe(
      true,
    );
  });

  test('the browser asks before closing a tab with unsent changes', async () => {
    const listeners: EventListener[] = [];
    vi.stubGlobal('addEventListener', (_: string, fn: EventListener) =>
      listeners.push(fn),
    );
    vi.stubGlobal('removeEventListener', (_: string, fn: EventListener) =>
      listeners.splice(listeners.indexOf(fn), 1),
    );
    await createBudget(BUDGET_ID);
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();
    setSyncingMode('enabled');
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      listeners.forEach(listener => listener(event));
      return event.defaultPrevented;
    };

    await runHandler(handlers['sync']);
    expect(closing()).toBe(false);

    db.insertAccount({ name: 'Unsent', offbudget: 0 });
    expect(closing()).toBe(true);

    await runHandler(handlers['sync']);
    expect(closing()).toBe(false);

    await closeBudget();
    expect(listeners).toEqual([]);
  });

  test('only the owner posts due schedules', async () => {
    await createBudget(BUDGET_ID);
    const release = await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();
    setSyncingMode('enabled');
    await runHandler(handlers['sync']);
    await waitForScheduledSyncs();
    await flushRunningMutators();
    expect(prefs.getPrefs().lastScheduleRun).toBeUndefined();

    await closeBudget();
    release();
    await loadBudget();
    setSyncingMode('enabled');
    await runHandler(handlers['sync']);
    await vi.waitFor(() =>
      expect(prefs.getPrefs().lastScheduleRun).toBeDefined(),
    );
  });

  // Writes metadata saying the budget was synced up to its clock
  async function createSyncedBudget(metadata: Record<string, unknown> = {}) {
    await createBudget(BUDGET_ID);
    const database = await sqlite.openDatabase(
      join(documentDir, BUDGET_ID, 'db.sqlite'),
    );
    const [row] = sqlite.runQuery<{ clock: string }>(
      database,
      'SELECT clock FROM messages_clock',
      [],
      true,
    );
    sqlite.closeDatabase(database);
    await fs.writeFile(
      join(documentDir, BUDGET_ID, 'metadata.json'),
      JSON.stringify({
        id: BUDGET_ID,
        budgetName: 'Tabs',
        groupId: 'group',
        cloudFileId: 'cloud-file',
        lastSyncedTimestamp: CRDT.deserializeClock(
          row.clock,
        ).timestamp.toString(),
        ...metadata,
      }),
    );
  }

  test('a tab opened in memory starts as synced as the budget', async () => {
    await createSyncedBudget();
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    await loadBudget();

    expect(tabCopies.isInMemory()).toBe(true);
    expect(tabCopies.isFullySynced()).toBe(true);
    db.insertAccount({ name: 'Unsent', offbudget: 0 });
    expect(tabCopies.isFullySynced()).toBe(false);
  });

  test('a synced budget moved to a new device stays synced', async () => {
    await createSyncedBudget({ resetClock: true });

    await loadBudget();

    expect(tabCopies.isInMemory()).toBe(false);
    expect(prefs.getPrefs().resetClock).toBe(false);
    expect(tabCopies.isFullySynced()).toBe(true);
  });

  test('closing a budget sends its unsent changes', async () => {
    await createBudget(BUDGET_ID);
    await loadBudget();
    setSyncingMode('enabled');
    await runHandler(handlers['sync']);
    const syncRequests = vi.spyOn(
      mockSyncServer.handlers as Record<string, (data: Uint8Array) => unknown>,
      '/sync/sync',
    );
    // The sync right after the change doesn't reach the server
    syncRequests.mockImplementationOnce(() => {
      throw new Error('Unreachable');
    });
    db.insertAccount({ name: 'Unsent', offbudget: 0 });
    await waitForScheduledSyncs().catch(() => undefined);
    expect(tabCopies.isFullySynced()).toBe(false);

    await closeBudget();

    expect(syncRequests).toHaveBeenCalledTimes(2);
  });

  test('tabs nudge each other to sync', async () => {
    await createBudget(BUDGET_ID);
    await loadBudget();
    setSyncingMode('enabled');
    tabCopies.startSyncNudges();
    db.insertAccount({ name: 'Sent', offbudget: 0 });

    await runHandler(handlers['sync']);
    expect(posted).toContainEqual({ type: 'synced', budgetId: BUDGET_ID });

    // Another tab's nudge syncs this one, not a nudge for another budget
    const syncRequests = vi.spyOn(
      mockSyncServer.handlers as Record<string, (data: Uint8Array) => unknown>,
      '/sync/sync',
    );
    onTabMessage({ type: 'synced', budgetId: 'another-budget' });
    await waitForScheduledSyncs();
    expect(syncRequests).not.toHaveBeenCalled();
    onTabMessage({ type: 'synced', budgetId: BUDGET_ID });
    await waitForScheduledSyncs();
    expect(syncRequests).toHaveBeenCalledTimes(1);
  });
});
