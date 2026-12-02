import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as CRDT from '@actual-app/crdt';

import * as fs from '#platform/server/fs';
import * as sqlite from '#platform/server/sqlite';
import * as db from '#server/db';
import { handlers } from '#server/main';
import { runHandler } from '#server/mutators';
import * as prefs from '#server/prefs';
import { resumeFullSync, setSyncingMode, stopFullSync } from '#server/sync';
import * as mockSyncServer from '#server/tests/mockSyncServer';

import * as tabCopies from './tab-copies';

const BUDGET_ID = 'tab-budget';
const TEMPLATE = join(__dirname, '../../mocks/files/default-budget-template');

let documentDir: string;
let posted: unknown[];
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

function copiesDir() {
  return join(documentDir, '.tab-copies');
}

async function listCopies(): Promise<string[]> {
  return (await fs.exists(copiesDir())) ? fs.listDir(copiesDir()) : [];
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

function accountNames() {
  return db
    .all<{ name: string }>('SELECT name FROM accounts WHERE tombstone = 0')
    .map(row => row.name);
}

// Opens the budget in this tab while another tab has it, and makes an
// edit the server never gets: like a tab closed before it could sync
async function leaveCopyWithUnsentEdit() {
  const releaseOwner = await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
  expect(await loadBudget()).toEqual({});
  expect(tabCopies.isCopy()).toBe(true);
  // Outside tests, loading saves this to the copy's metadata
  const [copyId] = await listCopies();
  const metadataPath = join(copiesDir(), copyId, 'metadata.json');
  const metadata = JSON.parse(await fs.readFile(metadataPath));
  await fs.writeFile(
    metadataPath,
    JSON.stringify({ ...metadata, resetClock: false }),
  );

  setSyncingMode('enabled');
  await stopFullSync();
  db.insertAccount({ name: 'Made in a closed tab', offbudget: 0 });
  await closeBudget();
  resumeFullSync();
  releaseOwner();
  return copyId;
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
    openChannel: () => ({
      post: message => posted.push(message),
      close: () => undefined,
    }),
  });
  mockSyncServer.reset();
});

afterEach(async () => {
  await closeBudget();
  setSyncingMode('disabled');
  otherTabLocks.splice(0).forEach(release => release());
  tabCopies._setTabCoordination(null);
  fs._setDocumentDir(null as unknown as string);
  rmSync(documentDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('Opening a budget in several tabs', { timeout: 20_000 }, () => {
  test("the first tab opens the budget's own files", async () => {
    await createBudget(BUDGET_ID);

    expect(await loadBudget()).toEqual({});

    expect(tabCopies.isCopy()).toBe(false);
    expect(fs.getBudgetDir(BUDGET_ID)).toBe(join(documentDir, BUDGET_ID));
    expect(await listCopies()).toEqual([]);
  });

  test('another tab opens a copy with a node id of its own', async () => {
    await createBudget(BUDGET_ID);
    const ownNode = await readClockNode(
      join(documentDir, BUDGET_ID, 'db.sqlite'),
    );
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    expect(await loadBudget()).toEqual({});

    expect(tabCopies.isCopy()).toBe(true);
    const [copyId] = await listCopies();
    const copyDir = join(copiesDir(), copyId);
    expect(fs.getBudgetDir(BUDGET_ID)).toBe(copyDir);
    expect(prefs.getPrefs().id).toBe(BUDGET_ID);
    expect(posted).toEqual([
      { type: 'copy-opened', budgetId: BUDGET_ID, copyId },
    ]);

    const copyNode = await readClockNode(join(copyDir, 'db.sqlite'));
    expect(copyNode).not.toBe(ownNode);
    expect(copyNode).toBe(
      CRDT.deserializeClock(
        CRDT.serializeClock(CRDT.getClock()),
      ).timestamp.node(),
    );
    // The other tab's files are untouched
    expect(await readClockNode(join(documentDir, BUDGET_ID, 'db.sqlite'))).toBe(
      ownNode,
    );
  });

  test('a budget without a sync server opens in one tab only', async () => {
    await createBudget(BUDGET_ID, {});
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    expect(await loadBudget()).toEqual({
      error: 'budget-open-in-another-tab',
    });
    expect(prefs.getPrefs()).toBe(null);
    expect(await listCopies()).toEqual([]);
  });

  test("copies don't show up as budgets", async () => {
    await createBudget(BUDGET_ID);
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();

    const budgets = await runHandler(handlers['get-budgets']);

    expect(budgets.map(budget => budget.id)).toEqual([BUDGET_ID]);
  });

  test("a budget open in another tab can't be deleted", async () => {
    await createBudget(BUDGET_ID);
    const release = await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);

    expect(await runHandler(handlers['delete-budget'], { id: BUDGET_ID })).toBe(
      'fail',
    );
    expect(await fs.exists(fs.getBudgetDir(BUDGET_ID))).toBe(true);

    release();
    expect(await runHandler(handlers['delete-budget'], { id: BUDGET_ID })).toBe(
      'ok',
    );
  });

  test('closing a copy whose changes all reached the server removes it', async () => {
    await createBudget(BUDGET_ID);
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();
    setSyncingMode('enabled');
    db.insertAccount({ name: 'Synced from a copy', offbudget: 0 });
    // The edit's sync, then one that confirms nothing is left
    await runHandler(handlers['sync']);
    expect(tabCopies.isFullySynced()).toBe(true);

    await closeBudget();

    expect(await listCopies()).toEqual([]);
    expect(mockSyncServer.getMessages().map(msg => msg.value)).toContain(
      'Synced from a copy',
    );
  });

  test('changes a closed tab never sent are applied and sent on', async () => {
    await createBudget(BUDGET_ID);
    const copyId = await leaveCopyWithUnsentEdit();
    expect(await listCopies()).toEqual([copyId]);
    expect(mockSyncServer.getMessages()).toEqual([]);

    expect(await loadBudget()).toEqual({});
    expect(tabCopies.isCopy()).toBe(false);
    expect(accountNames()).not.toContain('Made in a closed tab');
    setSyncingMode('enabled');
    // The owner synced after the edit was made, so only the merkle
    // difference can make it send the edit
    db.insertAccount({ name: 'Made in the owner', offbudget: 0 });
    await runHandler(handlers['sync']);
    const syncedAt = prefs.getPrefs().lastSyncedTimestamp;

    expect(await tabCopies.recoverCopy(join(copiesDir(), copyId))).toBe(
      'applied',
    );

    expect(accountNames()).toContain('Made in a closed tab');
    expect(await listCopies()).toEqual([]);
    // The owner's sync sends them, with the closed tab's timestamps
    await runHandler(handlers['sync']);
    const [sent] = mockSyncServer
      .getMessages()
      .filter(msg => msg.value === 'Made in a closed tab');
    expect(sent.timestamp.toString() < String(syncedAt)).toBe(true);
    expect(
      mockSyncServer
        .getMessages()
        .filter(msg => msg.value === 'Made in a closed tab'),
    ).toHaveLength(1);
  });

  test('a copy is applied once its tab closes, not before', async () => {
    await createBudget(BUDGET_ID);
    const copyId = await leaveCopyWithUnsentEdit();
    // Its tab is still open
    const releaseCopy = await holdInAnotherTab(`actual-budget-copy:${copyId}`);
    await loadBudget();
    setSyncingMode('enabled');

    await tabCopies.watchCopies();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(await listCopies()).toEqual([copyId]);
    expect(accountNames()).not.toContain('Made in a closed tab');

    releaseCopy();

    await vi.waitFor(async () => expect(await listCopies()).toEqual([]));
    expect(accountNames()).toContain('Made in a closed tab');
  });

  test('a copy with nothing of its own is removed', async () => {
    await createBudget(BUDGET_ID);
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();
    // Closed before it could sync, but without edits
    await closeBudget();
    otherTabLocks.splice(0).forEach(release => release());
    const [copyId] = await listCopies();
    await loadBudget();
    setSyncingMode('enabled');

    expect(await tabCopies.recoverCopy(join(copiesDir(), copyId))).toBe(
      'removed',
    );
    expect(await listCopies()).toEqual([]);
  });

  test('an unfinished copy is removed', async () => {
    await createBudget(BUDGET_ID);
    await fs.mkdir(copiesDir());
    await fs.mkdir(join(copiesDir(), 'unfinished'));
    await fs.copyFile(
      join(TEMPLATE, 'db.sqlite'),
      join(copiesDir(), 'unfinished', 'db.sqlite'),
    );
    await loadBudget();
    setSyncingMode('enabled');

    await tabCopies.watchCopies();

    await vi.waitFor(async () => expect(await listCopies()).toEqual([]));
  });

  test('a copy of a budget that was reset is removed unapplied', async () => {
    await createBudget(BUDGET_ID);
    const copyId = await leaveCopyWithUnsentEdit();
    await loadBudget();
    await prefs.savePrefs({ groupId: 'another-group' });
    setSyncingMode('enabled');

    expect(await tabCopies.recoverCopy(join(copiesDir(), copyId))).toBe(
      'removed',
    );
    expect(accountNames()).not.toContain('Made in a closed tab');
  });

  test('a copy of another budget is kept until that one opens', async () => {
    await createBudget(BUDGET_ID);
    await createBudget('other-budget');
    const copyId = await leaveCopyWithUnsentEdit();
    await runHandler(handlers['load-budget'], { id: 'other-budget' });
    setSyncingMode('enabled');

    expect(await tabCopies.recoverCopy(join(copiesDir(), copyId))).toBe('kept');
    expect(await listCopies()).toEqual([copyId]);
  });

  test('a copy of a deleted budget is removed', async () => {
    await createBudget(BUDGET_ID);
    await createBudget('other-budget');
    const copyId = await leaveCopyWithUnsentEdit();
    await runHandler(handlers['delete-budget'], { id: BUDGET_ID });
    await runHandler(handlers['load-budget'], { id: 'other-budget' });
    setSyncingMode('enabled');

    expect(await tabCopies.recoverCopy(join(copiesDir(), copyId))).toBe(
      'removed',
    );
  });

  test("a copy leaves closed tabs' copies to the owner", async () => {
    await createBudget(BUDGET_ID);
    const copyId = await leaveCopyWithUnsentEdit();
    // This tab opens another copy while the owner is open
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();
    expect(tabCopies.isCopy()).toBe(true);
    setSyncingMode('enabled');

    await tabCopies.watchCopies();
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(await listCopies()).toContain(copyId);
    expect(accountNames()).not.toContain('Made in a closed tab');
  });

  test('a copy counts the budget as open in another tab', async () => {
    await createBudget(BUDGET_ID);
    await holdInAnotherTab(`actual-budget:${BUDGET_ID}`);
    await loadBudget();

    expect(await tabCopies.isOpenInAnotherTab(BUDGET_ID)).toBe(true);
    expect(
      await runHandler(handlers['download-budget'], {
        cloudFileId: 'cloud-file',
        localId: BUDGET_ID,
      }),
    ).toEqual({ error: { reason: 'budget-open-in-another-tab' } });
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

  test('a tab tells the others when it sends changes', async () => {
    await createBudget(BUDGET_ID);
    await loadBudget();
    setSyncingMode('enabled');
    await tabCopies.watchCopies();
    db.insertAccount({ name: 'Sent', offbudget: 0 });

    await runHandler(handlers['sync']);

    expect(posted).toContainEqual({ type: 'synced', budgetId: BUDGET_ID });
  });
});
