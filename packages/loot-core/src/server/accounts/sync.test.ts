// @ts-strict-ignore
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { insertRule, loadRules } from '#server/transactions/transaction-rules';
import * as monthUtils from '#shared/months';
import type { ImportTransactionsOpts } from '#types/api-handlers';

import { app as accountsApp } from './app';
import { addTransactions, reconcileTransactions } from './sync';

vi.mock('#shared/months', async () => ({
  ...(await vi.importActual('#shared/months')),
  currentDay: vi.fn(),
  currentMonth: vi.fn(),
}));

beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(monthUtils.currentDay).mockReturnValue('2017-10-15');
  vi.mocked(monthUtils.currentMonth).mockReturnValue('2017-10');
  await global.emptyDatabase()();
  loadMappings();
  loadRules();
});

function getAllTransactions() {
  return db.all<
    db.DbViewTransactionInternal & { payee_name: db.DbPayee['name'] }
  >(
    `SELECT t.*, p.name as payee_name
       FROM v_transactions_internal t
       LEFT JOIN payees p ON p.id = t.payee
       ORDER BY date DESC, amount DESC, id
     `,
  );
}

async function prepareDatabase() {
  db.insertCategoryGroup({ id: 'group1', name: 'group1', is_income: 1 });
  db.insertCategory({
    name: 'income',
    cat_group: 'group1',
    is_income: 1,
  });

  const id = db.insertAccount({ id: 'one', name: 'Checking' });
  db.insertPayee({
    id: 'transfer-' + id,
    name: '',
    transfer_acct: id,
  });

  return { id };
}

async function getAllPayees() {
  return db.getPayees().filter(p => p.transfer_acct == null);
}

describe('Account sync', () => {
  test('reconcile creates payees correctly', async () => {
    const { id } = await prepareDatabase();

    let payees = await getAllPayees();
    expect(payees.length).toBe(0);

    await reconcileTransactions(id, [
      { date: '2020-01-02', payee_name: 'bakkerij', amount: 4133 },
      { date: '2020-01-03', payee_name: 'kroger', amount: 5000 },
    ]);

    payees = await getAllPayees();
    expect(payees.length).toBe(2);

    const transactions = getAllTransactions();
    expect(transactions.length).toBe(2);
    expect(transactions.find(t => t.amount === 4133).payee).toBe(
      payees.find(p => p.name === 'Bakkerij').id,
    );
    expect(transactions.find(t => t.amount === 5000).payee).toBe(
      payees.find(p => p.name === 'Kroger').id,
    );
  });

  test('reconcile title-cases the payee name by default', async () => {
    const { id } = await prepareDatabase();

    await reconcileTransactions(id, [
      {
        date: '2020-01-02',
        payee_name: 'Nintendo Store New York NY',
        amount: 4133,
      },
    ]);

    const payees = await getAllPayees();
    expect(payees.length).toBe(1);
    expect(payees[0].name).toBe('Nintendo Store New York Ny');

    const transactions = getAllTransactions();
    expect(transactions[0].imported_payee).toBe('Nintendo Store New York Ny');
  });

  test('transactions-add-imported adds every row and returns their ids', async () => {
    const { id } = await prepareDatabase();
    const row = {
      account: id,
      date: '2020-01-02',
      payee_name: 'Kroger',
      amount: -4133,
    };

    // The same row twice: nothing is matched, so both are added
    const { added } = await accountsApp.handlers['transactions-add-imported']({
      accountId: id,
      transactions: [row, row],
    });

    expect(added).toHaveLength(2);
    expect(
      getAllTransactions()
        .map(t => t.id)
        .sort(),
    ).toEqual([...added].sort());
  });

  test('transactions-import title-cases the payee name by default', async () => {
    const { id } = await prepareDatabase();

    await accountsApp.handlers['transactions-import']({
      accountId: id,
      transactions: [
        {
          account: id,
          date: '2020-01-02',
          payee_name: 'Nintendo Store New York NY',
          amount: 4133,
        },
      ],
      isPreview: false,
    });

    const payees = await getAllPayees();
    expect(payees.length).toBe(1);
    expect(payees[0].name).toBe('Nintendo Store New York Ny');

    const transactions = getAllTransactions();
    expect(transactions[0].imported_payee).toBe('Nintendo Store New York Ny');
  });

  test("transactions-import keeps the payee name with payeeNameNormalization 'original'", async () => {
    const { id } = await prepareDatabase();

    await accountsApp.handlers['transactions-import']({
      accountId: id,
      transactions: [
        {
          account: id,
          date: '2020-01-02',
          payee_name: 'Nintendo Store New York NY',
          amount: 4133,
        },
      ],
      isPreview: false,
      opts: { payeeNameNormalization: 'original' },
    });

    const payees = await getAllPayees();
    expect(payees.length).toBe(1);
    expect(payees[0].name).toBe('Nintendo Store New York NY');

    const transactions = getAllTransactions();
    expect(transactions[0].imported_payee).toBe('Nintendo Store New York NY');
  });

  test("transactions-import trims the payee name with payeeNameNormalization 'original'", async () => {
    const { id } = await prepareDatabase();

    await accountsApp.handlers['transactions-import']({
      accountId: id,
      transactions: [
        {
          account: id,
          date: '2020-01-02',
          payee_name: '  Nintendo Store New York NY  ',
          amount: 4133,
        },
      ],
      isPreview: false,
      opts: { payeeNameNormalization: 'original' },
    });

    const payees = await getAllPayees();
    expect(payees.length).toBe(1);
    expect(payees[0].name).toBe('Nintendo Store New York NY');

    const transactions = getAllTransactions();
    expect(transactions[0].imported_payee).toBe('Nintendo Store New York NY');
  });

  test('transactions-import rejects an unknown payeeNameNormalization', async () => {
    const { id } = await prepareDatabase();

    await expect(
      accountsApp.handlers['transactions-import']({
        accountId: id,
        transactions: [
          {
            account: id,
            date: '2020-01-02',
            payee_name: 'Nintendo Store New York NY',
            amount: 4133,
          },
        ],
        isPreview: false,
        opts: {
          payeeNameNormalization: 'titlecase',
        } as unknown as ImportTransactionsOpts,
      }),
    ).rejects.toThrow(/payeeNameNormalization/);

    expect(await getAllPayees()).toEqual([]);
  });

  test('reconcile handles transactions with undefined fields', async () => {
    const { id: acctId } = await prepareDatabase();

    db.insertTransaction({
      id: 'one',
      account: acctId,
      amount: 2948,
      date: '2020-01-01',
    });

    await reconcileTransactions(acctId, [
      { date: '2020-01-02' },
      { date: '2020-01-01', amount: 2948 },
    ]);

    const transactions = getAllTransactions();
    expect(transactions.length).toBe(2);
    expect(transactions).toMatchSnapshot();

    // No payees should be created
    const payees = await getAllPayees();
    expect(payees.length).toBe(0);

    // Make _at least_ the date is required
    await expect(reconcileTransactions(acctId, [{}])).rejects.toThrow(
      /`date` is required/,
    );
  });

  test('reconcile does rematch deleted transactions by default', async () => {
    const { id: acctId } = await prepareDatabase();

    await reconcileTransactions(acctId, [
      { date: '2020-01-01', imported_id: 'finid' },
    ]);

    const transactions1 = getAllTransactions();
    expect(transactions1.length).toBe(1);

    db.deleteTransaction(transactions1[0]);

    await reconcileTransactions(acctId, [
      { date: '2020-01-01', imported_id: 'finid' },
    ]);
    const transactions2 = getAllTransactions();
    expect(transactions2.length).toBe(2);
    expect(transactions2).toMatchSnapshot();
  });

  test('reconcile doesnt rematch deleted transactions with reimportDeleted override false', async () => {
    const { id: acctId } = await prepareDatabase();

    await reconcileTransactions(acctId, [
      { date: '2020-01-01', imported_id: 'finid-override' },
    ]);

    const transactions1 = getAllTransactions();
    expect(transactions1.length).toBe(1);

    db.deleteTransaction(transactions1[0]);

    await reconcileTransactions(
      acctId,
      [{ date: '2020-01-01', imported_id: 'finid-override' }],
      { reimportDeleted: false },
    );
    const transactions2 = getAllTransactions();
    expect(transactions2.length).toBe(1);
  });

  test('reconcile does rematch deleted transactions with reimportDeleted override true', async () => {
    const { id: acctId } = await prepareDatabase();

    await reconcileTransactions(acctId, [
      { date: '2020-01-01', imported_id: 'finid-override2' },
    ]);

    const transactions1 = getAllTransactions();
    expect(transactions1.length).toBe(1);

    db.deleteTransaction(transactions1[0]);

    await reconcileTransactions(
      acctId,
      [{ date: '2020-01-01', imported_id: 'finid-override2' }],
      { reimportDeleted: true },
    );
    const transactions2 = getAllTransactions();
    expect(transactions2.length).toBe(2);
  });

  test('reconcile run rules with inferred payee', async () => {
    const { id: acctId } = await prepareDatabase();
    db.insertCategoryGroup({
      id: 'group2',
      name: 'group2',
    });
    const catId = db.insertCategory({
      name: 'Food',
      cat_group: 'group2',
    });

    const payeeId = db.insertPayee({ name: 'bakkerij' });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: payeeId }],
      actions: [{ op: 'set', field: 'category', value: catId }],
    });

    await reconcileTransactions(acctId, [
      { date: '2020-01-02', payee_name: 'Bakkerij', amount: 4133 },
    ]);

    const transactions = getAllTransactions();
    // Even though the payee was inferred from the string name (no
    // renaming rules ran), it should match the above rule and set the
    // category
    expect(transactions.length).toBe(1);
    expect(transactions[0].payee).toBe(payeeId);
    expect(transactions[0].category).toBe(catId);

    // It also should not have created a payee
    const payees = await getAllPayees();
    expect(payees.length).toBe(1);
    expect(payees[0].id).toBe(payeeId);
  });

  test('reconcile avoids creating blank payees', async () => {
    const { id: acctId } = await prepareDatabase();

    await reconcileTransactions(acctId, [
      { date: '2020-01-02', payee_name: '     ', amount: 4133 },
    ]);

    const transactions = getAllTransactions();
    // Even though the payee was inferred from the string name (no
    // renaming rules ran), it should match the above rule and set the
    // category
    expect(transactions.length).toBe(1);
    expect(transactions[0].payee).toBe(null);
    expect(transactions[0].amount).toBe(4133);
    expect(transactions[0].date).toBe(20200102);

    // It also should not have created a payee
    const payees = await getAllPayees();
    expect(payees.length).toBe(0);
  });

  test('reconcile run rules dont create unnecessary payees', async () => {
    const { id: acctId } = await prepareDatabase();

    const payeeId = db.insertPayee({ name: 'bakkerij-renamed' });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: 'Bakkerij' }],
      actions: [{ op: 'set', field: 'payee', value: payeeId }],
    });

    await reconcileTransactions(acctId, [
      { date: '2020-01-02', payee_name: 'bakkerij', amount: 4133 },
    ]);

    const payees = await getAllPayees();
    expect(payees.length).toBe(1);
    expect(payees[0].id).toBe(payeeId);

    const transactions = getAllTransactions();
    expect(transactions.length).toBe(1);
    expect(transactions[0].payee).toBe(payeeId);
  });

  const testMapped = version => {
    test(`reconcile matches unmapped and mapped payees (${version})`, async () => {
      const { id: acctId } = await prepareDatabase();

      if (version === 'v1') {
        // This is quite complicated, but important to test. If a payee is
        // merged with another, a rule sets the payee of a transaction to
        // the updated one, make sure it still matches an existing
        // transaction that points to the old merged payee
      } else if (version === 'v2') {
        // This is similar to v1, but inverted: make sure that
        // if a rule sets the payee to an *old* payee, that it still
        // matches to a transaction with the new payee that it was merged
        // to
      }

      const payeeId1 = db.insertPayee({ name: 'bakkerij2' });
      const payeeId2 = db.insertPayee({ name: 'bakkerij-renamed' });

      // Insert a rule *before* payees are merged. Not that v2 would
      // fail if we inserted this rule after, because the rule would
      // set to an *old* payee but the matching would take place on a
      // *new* payee. But that's ok - it would fallback to matching
      // amount anyway, so while it loses some fidelity, it's an edge
      // case that we don't need to worry much about because the user
      // shouldn't be able able to create rules for a merged payee.
      // Unless they sync in a rule...
      insertRule({
        stage: null,
        conditionsOp: 'and',
        conditions: [{ op: 'is', field: 'imported_payee', value: 'Bakkerij' }],
        actions: [{ op: 'set', field: 'payee', value: payeeId2 }],
      });

      if (version === 'v1') {
        db.mergePayees(payeeId2, [payeeId1]);
      } else if (version === 'v2') {
        db.mergePayees(payeeId1, [payeeId2]);
      }

      db.insertTransaction({
        id: 'one',
        account: acctId,
        amount: -2947,
        date: '2017-10-15',
        payee: payeeId1,
      });
      // It will try to match to this one first, make sure it matches
      // the above transaction though
      db.insertTransaction({
        id: 'two',
        account: acctId,
        amount: -2947,
        date: '2017-10-17',
        payee: null,
      });

      const { updated } = await reconcileTransactions(acctId, [
        {
          date: '2017-10-17',
          payee_name: 'bakkerij',
          amount: -2947,
          imported_id: 'imported1',
        },
      ]);

      const payees = await getAllPayees();
      expect(payees.length).toBe(1);
      expect(payees[0].id).toBe(version === 'v1' ? payeeId2 : payeeId1);

      expect(updated.length).toBe(1);
      expect(updated[0]).toBe('one');

      const transactions = getAllTransactions();
      expect(transactions.length).toBe(2);
      expect(transactions.find(t => t.id === 'one').imported_id).toBe(
        'imported1',
      );
    });
  };

  testMapped('v1');
  testMapped('v2');

  test('addTransactions simply adds transactions', async () => {
    const { id: acctId } = await prepareDatabase();

    const payeeId = db.insertPayee({ name: 'bakkerij-renamed' });

    // Make sure it still runs rules
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: 'Bakkerij' }],
      actions: [{ op: 'set', field: 'payee', value: payeeId }],
    });

    const transactions = [
      {
        date: '2017-10-17',
        payee_name: 'BAKKerij',
        amount: -2947,
      },
      {
        date: '2017-10-18',
        payee_name: 'bakkERIj2',
        amount: -2947,
      },
      {
        date: '2017-10-19',
        payee_name: 'bakkerij3',
        amount: -2947,
      },
      {
        date: '2017-10-20',
        payee_name: 'BakkeriJ3',
        amount: -2947,
      },
    ];

    const added = await addTransactions(acctId, transactions);
    expect(added.length).toBe(transactions.length);

    const payees = await getAllPayees();
    expect(payees.length).toBe(3);

    const getName = id => payees.find(p => p.id === id).name;

    const allTransactions = getAllTransactions();
    expect(allTransactions.length).toBe(4);
    expect(allTransactions.map(t => getName(t.payee))).toEqual([
      'bakkerij3',
      'bakkerij3',
      'bakkERIj2',
      'bakkerij-renamed',
    ]);
  });

  test('reconcile matches a skipped transaction but does not import it', async () => {
    const { id } = await prepareDatabase();
    await reconcileTransactions(id, [
      { date: '2024-04-05', amount: -899, payee_name: 'Netflix' },
    ]);

    // The Netflix row matches the existing transaction and is skipped (the
    // user unchecked it). It must still take the match, so the coffee row
    // with the same amount is added and not merged into Netflix.
    const { added, updated } = await reconcileTransactions(id, [
      {
        date: '2024-04-05',
        amount: -899,
        payee_name: 'Netflix',
        notes: 'Subscription',
        skipTransaction: true,
      },
      { date: '2024-04-03', amount: -899, payee_name: 'Corner Coffee' },
    ]);

    expect(added).toHaveLength(1);
    expect(updated).toHaveLength(0);
    expect(
      getAllTransactions().map(t => [t.date, t.payee_name, t.notes]),
    ).toEqual([
      [20240405, 'Netflix', null],
      [20240403, 'Corner Coffee', null],
    ]);
  });

  test('reconcile takes the date of a cleared row over a pending import', async () => {
    const { id } = await prepareDatabase();
    await reconcileTransactions(id, [
      {
        date: '2024-04-05',
        amount: -1850,
        payee_name: 'Corner Coffee',
        cleared: false,
      },
    ]);

    const { updated } = await reconcileTransactions(id, [
      {
        date: '2024-04-07',
        amount: -1850,
        payee_name: 'Corner Coffee',
        cleared: true,
      },
    ]);

    expect(updated).toHaveLength(1);
    expect(getAllTransactions().map(t => [t.date, t.cleared])).toEqual([
      [20240407, 1],
    ]);
  });

  test('reconcile takes the date of a cleared row over a hand-entered transaction', async () => {
    const { id } = await prepareDatabase();
    db.insertTransaction({
      id: 'manual',
      account: id,
      amount: -4200,
      date: '2024-04-05',
      cleared: false,
    });

    await reconcileTransactions(id, [
      {
        date: '2024-04-07',
        amount: -4200,
        payee_name: 'Bookshop',
        cleared: true,
      },
    ]);

    expect(getAllTransactions().map(t => [t.id, t.date, t.cleared])).toEqual([
      ['manual', 20240407, 1],
    ]);
  });

  test('reconcile keeps the date of an already cleared transaction', async () => {
    const { id } = await prepareDatabase();
    await reconcileTransactions(id, [
      { date: '2024-04-05', amount: -1850, payee_name: 'Corner Coffee' },
    ]);

    await reconcileTransactions(id, [
      {
        date: '2024-04-07',
        amount: -1850,
        payee_name: 'Corner Coffee',
        cleared: true,
      },
    ]);

    expect(getAllTransactions().map(t => [t.date, t.cleared])).toEqual([
      [20240405, 1],
    ]);
  });

  test('reconcile does not take the date of a pending row', async () => {
    const { id } = await prepareDatabase();
    await reconcileTransactions(id, [
      {
        date: '2024-04-05',
        amount: -1850,
        payee_name: 'Corner Coffee',
        cleared: false,
      },
    ]);

    await reconcileTransactions(id, [
      {
        date: '2024-04-06',
        amount: -1850,
        payee_name: 'Corner Coffee',
        cleared: false,
      },
    ]);

    expect(getAllTransactions().map(t => [t.date, t.cleared])).toEqual([
      [20240405, 0],
    ]);
  });

  test("reconcile does not merge transactions with different 'imported_id' values", async () => {
    const { id } = await prepareDatabase();

    let payees = await getAllPayees();
    expect(payees.length).toBe(0);

    // Add first transaction
    await reconcileTransactions(id, [
      {
        date: '2024-04-05',
        amount: -1239,
        imported_payee: 'Acme Inc.',
        payee_name: 'Acme Inc.',
        imported_id: 'b85cdd57-5a1c-4ca5-bd54-12e5b56fa02c',
        notes: 'TEST TRANSACTION',
        cleared: true,
      },
    ]);

    payees = await getAllPayees();
    expect(payees.length).toBe(1);

    let transactions = getAllTransactions();
    expect(transactions.length).toBe(1);

    // Add second transaction
    await reconcileTransactions(id, [
      {
        date: '2024-04-06',
        amount: -1239,
        imported_payee: 'Acme Inc.',
        payee_name: 'Acme Inc.',
        imported_id: 'ca1589b2-7bc3-4587-a157-476170b383a7',
        notes: 'TEST TRANSACTION',
        cleared: true,
      },
    ]);

    payees = await getAllPayees();
    expect(payees.length).toBe(1);

    transactions = getAllTransactions();
    expect(transactions.length).toBe(2);

    expect(
      transactions.find(
        t => t.imported_id === 'b85cdd57-5a1c-4ca5-bd54-12e5b56fa02c',
      ).amount,
    ).toBe(-1239);
    expect(
      transactions.find(
        t => t.imported_id === 'ca1589b2-7bc3-4587-a157-476170b383a7',
      ).amount,
    ).toBe(-1239);
  });

  test(
    'given an imported tx with no imported_id, ' +
      'when using fuzzy search V2, existing transaction has an imported_id, matches amount, and is within 7 days of imported tx, ' +
      'then imported tx should reconcile with existing transaction from fuzzy match',
    async () => {
      const { id } = await prepareDatabase();

      let payees = await getAllPayees();
      expect(payees.length).toBe(0);

      const existingTx = {
        date: '2024-04-05',
        amount: -1239,
        imported_payee: 'Acme Inc.',
        payee_name: 'Acme Inc.',
        imported_id: 'b85cdd57-5a1c-4ca5-bd54-12e5b56fa02c',
        notes: 'TEST TRANSACTION',
        cleared: true,
      };

      // Add transaction to represent existing transaction with imoprted_id
      await reconcileTransactions(id, [existingTx]);

      payees = await getAllPayees();
      expect(payees.length).toBe(1);

      let transactions = getAllTransactions();
      expect(transactions.length).toBe(1);

      // Import transaction similar to existing but with different date and no imported_id
      await reconcileTransactions(id, [
        {
          ...existingTx,
          date: '2024-04-06',
          imported_id: null,
        },
      ]);

      payees = await getAllPayees();
      expect(payees.length).toBe(1);

      transactions = getAllTransactions();
      expect(transactions.length).toBe(1);

      expect(transactions[0].amount).toBe(-1239);
    },
  );

  test(
    'given an imported tx has an imported_id, ' +
      'when not using fuzzy search V2, existing transaction has an imported_id, matches amount, and is within 7 days of imported tx, ' +
      'then imported tx should reconcile with existing transaction from fuzzy match',
    async () => {
      const { id } = await prepareDatabase();

      let payees = await getAllPayees();
      expect(payees.length).toBe(0);

      const existingTx = {
        date: '2024-04-05',
        amount: -1239,
        imported_payee: 'Acme Inc.',
        payee_name: 'Acme Inc.',
        imported_id: 'b85cdd57-5a1c-4ca5-bd54-12e5b56fa02c',
        notes: 'TEST TRANSACTION',
        cleared: true,
      };

      // Add transaction to represent existing transaction with imoprted_id
      await reconcileTransactions(id, [existingTx]);

      payees = await getAllPayees();
      expect(payees.length).toBe(1);

      let transactions = getAllTransactions();
      expect(transactions.length).toBe(1);

      // Import transaction similar to existing but with different date and imported_id
      await reconcileTransactions(
        id,
        [
          {
            ...existingTx,
            date: '2024-04-06',
            imported_id: 'something-else-entirely',
          },
        ],
        { strictIdChecking: false },
      );

      payees = await getAllPayees();
      expect(payees.length).toBe(1);

      transactions = getAllTransactions();
      expect(transactions.length).toBe(1);

      expect(transactions[0].amount).toBe(-1239);
    },
  );
});
