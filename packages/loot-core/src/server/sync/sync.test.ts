// @ts-strict-ignore
import { getClock, Timestamp } from '@actual-app/crdt';

import {
  extendBudgetMonths,
  getBudgetCellValue,
  loadBudgetState,
} from '#server/budget/state';
import { createQueryCell, getQueryCellValue } from '#server/cells/query-cells';
import * as db from '#server/db';
import { runMutator } from '#server/mutators';
import * as prefs from '#server/prefs';
import * as mockSyncServer from '#server/tests/mockSyncServer';
import { undo, withUndo } from '#server/undo';
import { q } from '#shared/query';

import * as encoder from './encoder';
import { isError } from './utils';

import {
  addSyncListener,
  applyMessages,
  batchMessages,
  discardMessageBatch,
  endMessageBatch,
  fullSync,
  receiveMessages,
  sendMessages,
  setSyncingMode,
  startMessageBatch,
  waitForScheduledSyncs,
} from './index';

beforeEach(() => {
  mockSyncServer.reset();
  setSyncingMode('enabled');
  return global.emptyDatabase()();
});

afterEach(() => {
  global.resetTime();
  setSyncingMode('disabled');
});

describe('Sync', () => {
  it('should send messages to the server', async () => {
    void prefs.loadPrefs();
    void prefs.savePrefs({ groupId: 'group' });

    let timestamp = Timestamp.send();
    sendMessages([
      {
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 3200,
        timestamp,
      },
    ]);
    await waitForScheduledSyncs();

    global.stepForwardInTime();

    timestamp = Timestamp.send();
    sendMessages([
      {
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 4200,
        timestamp,
      },
    ]);

    await waitForScheduledSyncs();

    expect(getClock().timestamp.toString()).toEqual(timestamp.toString());
    expect(mockSyncServer.getClock().merkle).toEqual(getClock().merkle);

    expect(
      db.all<db.DbCrdtMessage>('SELECT * FROM messages_crdt'),
    ).toMatchSnapshot();
    expect(
      db.all<db.DbClockMessage>('SELECT * FROM messages_clock'),
    ).toMatchSnapshot();
  });

  it('should resend old messages to the server', async () => {
    void prefs.loadPrefs();
    void prefs.savePrefs({ groupId: 'group' });

    global.stepForwardInTime(Date.parse('2018-11-13T13:20:00.000Z'));

    applyMessages([
      global.stepForwardInTime() || {
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 3200,
        timestamp: Timestamp.send(),
      },
      global.stepForwardInTime() || {
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 4200,
        timestamp: Timestamp.send(),
      },
    ]);

    // Move the clock forward so that the above 2 messages are not
    // automatically sent out, but will need to be re-sent by way of
    // the merkle tree
    void prefs.savePrefs({
      lastSyncedTimestamp: getClock().timestamp.toString(),
    });

    expect(mockSyncServer.getMessages().length).toBe(0);

    const result = await fullSync();
    if (isError(result)) throw result.error;
    expect(result.messages.length).toBe(0);
    expect(mockSyncServer.getMessages().length).toBe(2);
  });

  it('should sync multiple clients', async () => {
    void prefs.loadPrefs();
    void prefs.savePrefs({
      groupId: 'group',
      lastSyncedTimestamp: Timestamp.zero.toString(),
    });

    await mockSyncServer.handlers['/sync/sync'](
      await encoder.encode(
        'group',
        'client',
        Timestamp.parse('1970-01-01T01:17:37.000Z-0000-0000testinguuid2'),
        [
          {
            dataset: 'transactions',
            row: 'foo',
            column: 'amount',
            value: 'N:3200',
            timestamp: Timestamp.parse(
              '1970-01-02T05:17:36.789Z-0000-0000testinguuid2',
            ),
          },
          {
            dataset: 'transactions',
            row: 'foo',
            column: 'amount',
            value: 'N:4200',
            timestamp: Timestamp.parse(
              '1970-01-02T10:17:36.999Z-0000-0000testinguuid2',
            ),
          },
        ],
      ),
    );

    applyMessages([
      global.stepForwardInTime(Date.parse('1970-01-03T10:17:37.000Z')) || {
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 5000,
        timestamp: Timestamp.send(),
      },
    ]);

    const result = await fullSync();
    if (isError(result)) throw result.error;
    expect(result.messages.length).toBe(2);
    expect(mockSyncServer.getMessages().length).toBe(3);
  });

  it('should advance the clock once per received batch', async () => {
    // `Date.now()` is frozen here, standing in for the 100ms rounding Firefox
    // applies under resistFingerprinting. The counter only resets when
    // `Date.now()` advances, so one tick per message overflowed its 16 bits
    // once a sync carried more than 65535 of them.
    const node = '0000testinguuid2';
    const base = Date.parse('1970-01-02T00:00:00.000Z');

    const messages = [];
    for (let i = 0; i < 100; i++) {
      messages.push({
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 'N:1',
        timestamp: Timestamp.parse(
          `${new Date(base + i).toISOString()}-0000-${node}`,
        ),
      });
    }

    await receiveMessages(messages);

    expect(getClock().timestamp.counter()).toBe(0);

    // The clock must still sort above every timestamp it received.
    const latest = messages[messages.length - 1].timestamp.toString();
    expect(getClock().timestamp.toString() > latest).toBe(true);
  });

  it('should reject a batch holding a far-future timestamp', async () => {
    // `toISOString` writes years above 9999 as `+010000-…`, which sorts below
    // every normal timestamp. The batch maximum must not rank it last, which
    // would let it skip the clock drift check.
    const message = (millis: number) => ({
      dataset: 'transactions',
      row: 'foo',
      column: 'amount',
      value: 'N:1',
      timestamp: Timestamp.parse(
        `${new Date(millis).toISOString()}-0000-0000testinguuid2`,
      ),
    });

    await expect(
      receiveMessages([
        message(Date.parse('1970-01-02T00:00:00.000Z')),
        message(253402300800000),
      ]),
    ).rejects.toMatchObject({ reason: 'clock-drift' });
  });
});

describe('receiveMessages', () => {
  function conflictingMessages() {
    const timestamp = new Timestamp(Date.now() + 5000, 0, '0000000000000001');
    // Duplicate timestamps make the batch fail inside the database transaction.
    return ['foo', 'bar'].map(row => ({
      dataset: 'transactions',
      row,
      column: 'amount',
      value: 3200,
      timestamp,
    }));
  }

  // Holds the mutator queue so the receives below wait in it; otherwise
  // the fork's synchronous apply finishes each one before it returns
  function blockMutators() {
    let release: (() => void) | undefined;
    const blocked = runMutator(
      () => new Promise<void>(resolve => (release = resolve)),
    );
    if (!release) {
      throw new Error('mutator queue was not idle');
    }
    const unblock = release;
    return async () => {
      unblock();
      await blocked;
    };
  }

  it('discards failed clock advances before receiving the next queued batch', async () => {
    const messages = conflictingMessages();
    const unblock = blockMutators();
    const failedBatch = receiveMessages(messages);
    const nextBatch = receiveMessages([
      {
        ...messages[0],
        timestamp: new Timestamp(Date.now() + 1000, 0, '0000000000000002'),
      },
    ]);
    await unblock();

    await expect(failedBatch).rejects.toThrow(/UNIQUE constraint failed/);
    await expect(nextBatch).resolves.toHaveLength(1);
    expect(getClock().timestamp.millis()).toBe(Date.now() + 1000);
    expect(getClock().timestamp.counter()).toBe(1);
  });

  it('does not reuse timestamps issued while a failed receive is pending', async () => {
    const unblock = blockMutators();
    const failedBatch = receiveMessages(conflictingMessages());
    const issued = Timestamp.send();
    await unblock();

    await expect(failedBatch).rejects.toThrow(/UNIQUE constraint failed/);
    expect(Timestamp.send().toString() > issued.toString()).toBe(true);
  });

  it('keeps the received clock when a step after the commit fails', async () => {
    const [message] = conflictingMessages();
    const removeListener = addSyncListener(() => {
      throw new Error('listener failed');
    });

    try {
      await expect(receiveMessages([message])).rejects.toThrow(
        'listener failed',
      );
    } finally {
      removeListener();
    }
    expect(getClock().timestamp.millis()).toBe(message.timestamp.millis());
  });

  it('should apply messages for payee_locations, which no longer has a feature', async () => {
    // Other devices running older versions may still send these; the
    // table stays so the batch applies.
    const message = (column: string, value: string | number) => ({
      dataset: 'payee_locations',
      row: 'loc1',
      column,
      value,
      timestamp: Timestamp.send(),
    });

    await receiveMessages([
      message('payee_id', 'payee1'),
      message('latitude', 40.7),
      message('longitude', -74),
      message('created_at', 1),
      {
        dataset: 'transactions',
        row: 't1',
        column: 'amount',
        value: 1234,
        timestamp: Timestamp.send(),
      },
    ]);

    expect(
      db.first('SELECT payee_id, latitude FROM payee_locations WHERE id = ?', [
        'loc1',
      ]),
    ).toEqual({ payee_id: 'payee1', latitude: 40.7 });
    expect(
      db.first('SELECT amount FROM transactions WHERE id = ?', ['t1']),
    ).toEqual({ amount: 1234 });

    // Updates to an existing row apply too
    await receiveMessages([message('tombstone', 1)]);
    expect(
      db.first('SELECT tombstone FROM payee_locations WHERE id = ?', ['loc1']),
    ).toEqual({ tombstone: 1 });
    expect(db.runQuery('SELECT * FROM messages_pending', [], true)).toEqual([]);
  });
});

function registerBudgetMonths(months: string[]) {
  extendBudgetMonths(months);
}

async function asSecondClient(func) {
  void prefs.loadPrefs();
  void prefs.savePrefs({
    groupId: 'group',
    lastSyncedTimestamp: Timestamp.zero.toString(),
  });

  await func();
  await waitForScheduledSyncs();

  await global.emptyDatabase()();
  void prefs.savePrefs({
    groupId: 'group',
    lastSyncedTimestamp: Timestamp.zero.toString(),
  });
}

function expectCellToExist(sheetName, name) {
  const value = getBudgetCellValue(sheetName, name);
  expect(value).not.toBe(null);
}

function expectCellNotToExist(sheetName, name) {
  const value = getBudgetCellValue(sheetName, name);
  expect(value).toBe(null);
}

describe('Message batches', () => {
  function amountMessage(row: string, value: number) {
    return {
      dataset: 'transactions',
      row,
      column: 'amount',
      value,
      timestamp: Timestamp.send(),
    };
  }

  function crdtRows() {
    return db.all<db.DbCrdtMessage>('SELECT * FROM messages_crdt');
  }

  it('applies nothing from a discarded batch', async () => {
    void prefs.loadPrefs();
    void prefs.savePrefs({ groupId: 'group' });

    const error = new Error('batch failed');
    const run = async () => {
      expect(startMessageBatch()).toBe(true);
      try {
        sendMessages([amountMessage('foo', 3200)]);
        // A nested start joins the open batch
        expect(startMessageBatch()).toBe(false);
        sendMessages([amountMessage('bar', 4200)]);
        await Promise.resolve();
        throw error;
      } catch (e) {
        discardMessageBatch(e);
        throw e;
      }
    };

    await expect(run()).rejects.toBe(error);
    expect(crdtRows()).toEqual([]);
    expect(db.all('SELECT id FROM transactions')).toEqual([]);

    // Batching state is reset, so later batches still apply
    expect(startMessageBatch()).toBe(true);
    sendMessages([amountMessage('baz', 100)]);
    endMessageBatch();

    batchMessages(() => {
      sendMessages([amountMessage('qux', 200)]);
    });

    expect(crdtRows().map(row => row.row)).toEqual(['baz', 'qux']);
    await waitForScheduledSyncs();
  });
});

describe('No-op edits', () => {
  beforeEach(() => {
    void prefs.loadPrefs();
    void prefs.savePrefs({ groupId: 'group' });
  });

  function message(column: string, value: unknown) {
    return {
      dataset: 'transactions',
      row: 'foo',
      column,
      value,
      timestamp: Timestamp.send(),
    } as Parameters<typeof sendMessages>[0][number];
  }

  function crdtColumns() {
    return db
      .all<db.DbCrdtMessage>('SELECT * FROM messages_crdt')
      .map(row => `${row.column}=${String(row.value)}`);
  }

  it('drops local writes of the value a row already has', async () => {
    sendMessages([message('amount', 3200), message('notes', 'hi')]);
    await waitForScheduledSyncs();

    sendMessages([
      message('amount', 3200),
      message('notes', 'hi'),
      message('cleared', 0),
    ]);
    await waitForScheduledSyncs();

    expect(crdtColumns()).toEqual([
      'amount=N:3200',
      'notes=S:hi',
      'cleared=N:0',
    ]);
  });

  it('keeps a cell written more than once in a batch', async () => {
    sendMessages([message('amount', 3200)]);
    batchMessages(() => {
      sendMessages([message('amount', 100), message('amount', 3200)]);
    });
    await waitForScheduledSyncs();

    expect(crdtColumns()).toEqual([
      'amount=N:3200',
      'amount=N:100',
      'amount=N:3200',
    ]);
  });

  it('records no undo step and leaves the last change undoable', async () => {
    sendMessages([message('amount', 100)]);
    await withUndo(async () => {
      sendMessages([message('amount', 3200)]);
    });
    await withUndo(async () => {
      sendMessages([message('amount', 3200)]);
    });

    await undo();
    expect(
      db.first<{ amount: number }>(
        'SELECT amount FROM transactions WHERE id = ?',
        ['foo'],
      ).amount,
    ).toBe(100);
    await waitForScheduledSyncs();
  });
});

describe('Sync projections', () => {
  test('synced categories should have budgets created', async () => {
    let groupId, fooId, barId;
    await asSecondClient(async () => {
      await loadBudgetState();
      groupId = db.insertCategoryGroup({ id: 'group1', name: 'group1' });
      fooId = db.insertCategory({ name: 'foo', cat_group: 'group1' });
      barId = db.insertCategory({ name: 'bar', cat_group: 'group1' });
    });

    await loadBudgetState();
    registerBudgetMonths(['2017-01', '2017-02']);
    expectCellNotToExist('budget201701', 'sum-amount-' + fooId);
    expectCellNotToExist('budget201701', 'sum-amount-' + barId);
    expectCellNotToExist('budget201701', 'group-sum-amount-' + barId);

    await fullSync();

    // Make sure the budget cells have been created
    expectCellToExist('budget201701', 'sum-amount-' + fooId);
    expectCellToExist('budget201702', 'sum-amount-' + fooId);
    expectCellToExist('budget201701', 'sum-amount-' + barId);
    expectCellToExist('budget201702', 'sum-amount-' + barId);
    expectCellToExist('budget201701', 'group-sum-amount-' + groupId);
    expectCellToExist('budget201702', 'group-sum-amount-' + groupId);
  });

  test('creating and deleting categories in same sync', async () => {
    // It should work when the client creates a category and deletes
    // it in the same sync (should do nothing)
    let fooId;
    await asSecondClient(async () => {
      await loadBudgetState();
      db.insertCategoryGroup({ id: 'group1', name: 'group1' });
      fooId = db.insertCategory({ name: 'foo', cat_group: 'group1' });
      db.deleteCategory({ id: fooId });
    });

    await loadBudgetState();
    registerBudgetMonths(['2017-01', '2017-02']);
    expectCellNotToExist('budget201701', 'sum-amount-' + fooId);
    await fullSync();
    expectCellNotToExist('budget201701', 'sum-amount-' + fooId);
  });

  test('synced categories should have budgets deleted', async () => {
    let fooId;
    await asSecondClient(async () => {
      await loadBudgetState();
      db.insertCategoryGroup({
        id: 'group1',
        name: 'group1',
      });
      fooId = db.insertCategory({ name: 'foo', cat_group: 'group1' });
      db.deleteCategory({ id: fooId });
    });

    await loadBudgetState();
    registerBudgetMonths(['2017-01', '2017-02']);

    // Get all the messages. We'll apply them in two passes
    const messages = mockSyncServer.getMessages();

    // Apply all but the last message (which deletes the category)
    applyMessages(messages.slice(0, -1));
    expect(db.getCategories().length).toBe(1);
    expectCellToExist('budget201701', 'sum-amount-' + fooId);

    // Apply the last message and make sure it deleted the appropriate
    // budget cells
    applyMessages([messages[messages.length - 1]]);
    expect(db.getCategories().length).toBe(0);
    expectCellNotToExist('budget201701', 'sum-amount-' + fooId);
  });

  test('creating and deleting groups in same sync', async () => {
    // It should work when the client creates a category and deletes
    // it in the same sync (should do nothing)
    let groupId;
    await asSecondClient(async () => {
      await loadBudgetState();
      groupId = db.insertCategoryGroup({ id: 'group1', name: 'group1' });
      db.deleteCategoryGroup({ id: groupId });
    });

    await loadBudgetState();
    registerBudgetMonths(['2017-01', '2017-02']);
    expectCellNotToExist('budget201701', 'group-sum-amount-' + groupId);
    await fullSync();
    expectCellNotToExist('budget201701', 'group-sum-amount-' + groupId);
  });

  test('synced groups should have budgets deleted', async () => {
    // Create the message list which creates categories and groups and
    // then deletes them. Go ahead and include a category deletion in
    // the same pass to make sure that works.
    let groupId, fooId;
    await asSecondClient(async () => {
      await loadBudgetState();
      groupId = db.insertCategoryGroup({
        id: 'group1',
        name: 'group1',
      });
      fooId = db.insertCategory({ name: 'foo', cat_group: 'group1' });
      db.deleteCategory({ id: fooId });
      db.deleteCategoryGroup({ id: groupId });
    });

    await loadBudgetState();
    registerBudgetMonths(['2017-01', '2017-02']);

    // Get all the messages. We'll apply them in two passes
    const messages = mockSyncServer.getMessages();

    const firstMessages = messages.filter(m => m.column !== 'tombstone');
    const secondMessages = messages.filter(m => m.column === 'tombstone');

    // Apply all the good messages
    applyMessages(firstMessages);
    expect(db.getCategories().length).toBe(1);
    expect(db.getCategoriesGrouped().length).toBe(1);
    expectCellToExist('budget201701', 'sum-amount-' + fooId);
    expectCellToExist('budget201701', 'group-sum-amount-' + groupId);

    // Apply the messages that deletes it
    applyMessages(secondMessages);
    expect(db.getCategories().length).toBe(0);
    expect(db.getCategoriesGrouped().length).toBe(0);
    expectCellNotToExist('budget201701', 'sum-amount-' + fooId);
    expectCellNotToExist('budget201701', 'group-sum-amount-' + groupId);
  });

  test('categories should update the budget when moved', async () => {
    let groupId, fooId;
    await asSecondClient(async () => {
      await loadBudgetState();
      groupId = db.insertCategoryGroup({ id: 'group1', name: 'group1' });
      db.insertCategoryGroup({ id: 'group2', name: 'group2' });
      fooId = db.insertCategory({ name: 'foo', cat_group: 'group1' });
      db.moveCategory(fooId, 'group2', null);
    });

    await loadBudgetState();
    registerBudgetMonths(['2017-01', '2017-02']);

    // Get all the messages. We'll apply them in two passes
    const messages = mockSyncServer.getMessages();

    const firstMessages = messages.slice(0, -2);
    const secondMessages = messages.slice(-2);

    // Apply all the good messages
    applyMessages(firstMessages);
    const [cat] = db.getCategories();
    expect(cat.cat_group).toBe('group1');
    expectCellToExist('budget201701', 'group-sum-amount-' + groupId);

    // Apply the messages that deletes it
    applyMessages(secondMessages);
  });
});

describe('Sync account balance cells', () => {
  test('recomputes account totals and group subtotals when transactions sync', async () => {
    void prefs.loadPrefs();
    void prefs.savePrefs({ groupId: 'group' });
    await loadBudgetState();

    function sumOf(filter: Record<string, unknown>) {
      return q('transactions')
        .filter(filter)
        .calculate({ $sum: '$amount' })
        .serialize();
    }
    const queries = {
      '__global!accounts-balance': sumOf({ 'account.closed': false }),
      '__global!onbudget-accounts-balance': sumOf({
        'account.offbudget': false,
      }),
      '__global!account-group-balance-g1-on': sumOf({
        'account.account_group_id': 'g1',
        'account.offbudget': false,
      }),
      '__global!balance-acct1': sumOf({ account: 'acct1' }),
    };
    db.runQuery("INSERT INTO account_groups (id, name) VALUES ('g1', 'g1')");
    db.runQuery(
      "INSERT INTO accounts (id, name, offbudget, account_group_id) VALUES ('acct1', 'acct1', 0, 'g1')",
    );
    for (const [name, query] of Object.entries(queries)) {
      createQueryCell(name, query);
    }
    for (const name of Object.keys(queries)) {
      expect(getQueryCellValue(name)).toBe(0);
    }

    // The transaction arrives in two batches, the way a synced transfer's
    // fields can
    applyMessages([
      {
        dataset: 'transactions',
        row: 'foo',
        column: 'acct',
        value: 'acct1',
        timestamp: Timestamp.send(),
      },
      {
        dataset: 'transactions',
        row: 'foo',
        column: 'date',
        value: 20170101,
        timestamp: Timestamp.send(),
      },
    ]);
    applyMessages([
      {
        dataset: 'transactions',
        row: 'foo',
        column: 'amount',
        value: 3200,
        timestamp: Timestamp.send(),
      },
    ]);

    for (const name of Object.keys(queries)) {
      expect(getQueryCellValue(name)).toBe(3200);
    }
  });
});
