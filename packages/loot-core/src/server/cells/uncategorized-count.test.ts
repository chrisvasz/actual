import { aqlQuery } from '#server/aql';
import { generateBudget } from '#server/budget/test-helpers/generate-budget';
import * as db from '#server/db';
import { uncategorizedCountQuery } from '#shared/uncategorized';

import { getFullRun } from './query-cells';
import { countUncategorizedTransactions } from './uncategorized-count';

beforeEach(global.emptyDatabase());

function countWithAql(): number {
  return aqlQuery(uncategorizedCountQuery()).data as number;
}

function sql(statement: string, params: Array<string | number | null> = []) {
  db.runQuery(statement, params);
}

function account(id: string, offbudget: number | null, tombstone = 0) {
  sql(
    'INSERT INTO accounts (id, name, offbudget, closed, tombstone) VALUES (?, ?, ?, 0, ?)',
    [id, id, offbudget, tombstone],
  );
}

function category(id: string, tombstone: number | null = 0, mapTo = id) {
  sql(
    "INSERT INTO categories (id, name, is_income, cat_group, tombstone) VALUES (?, ?, 0, 'group', ?)",
    [id, id, tombstone],
  );
  sql('INSERT INTO category_mapping (id, transferId) VALUES (?, ?)', [
    id,
    mapTo,
  ]);
}

function payee(id: string, transferAcct: string | null, tombstone = 0) {
  sql(
    'INSERT INTO payees (id, name, transfer_acct, tombstone) VALUES (?, ?, ?, ?)',
    [id, id, transferAcct, tombstone],
  );
  sql('INSERT INTO payee_mapping (id, targetId) VALUES (?, ?)', [id, id]);
}

let nextId = 0;
function transaction(fields: {
  acct?: string | null;
  category?: string | null;
  description?: string | null;
  date?: number | null;
  isParent?: number | null;
  isChild?: number | null;
  parent_id?: string | null;
  tombstone?: number | null;
  id?: string;
}) {
  const id = fields.id ?? `t${nextId++}`;
  sql(
    `INSERT INTO transactions
       (id, acct, category, description, date, amount, isParent, isChild, parent_id, tombstone, sort_order)
     VALUES (?, ?, ?, ?, ?, -100, ?, ?, ?, ?, 0)`,
    [
      id,
      fields.acct === undefined ? 'on' : fields.acct,
      fields.category ?? null,
      fields.description ?? null,
      fields.date === undefined ? 20240101 : fields.date,
      fields.isParent === undefined ? 0 : fields.isParent,
      fields.isChild === undefined ? 0 : fields.isChild,
      fields.parent_id ?? null,
      fields.tombstone === undefined ? 0 : fields.tombstone,
    ],
  );
  return id;
}

// One of each case the count's SQL handles differently from the view's
function buildEdgeCases() {
  sql(
    "INSERT INTO category_groups (id, name, is_income) VALUES ('group', 'group', 0)",
  );
  account('on', 0);
  account('on2', 0);
  account('off', 1);
  account('deleted', 0, 1);
  account('null-offbudget', null);
  account('deleted-off', 1, 1);

  category('live');
  category('deleted', 1);
  category('null-tombstone', null);
  category('merged', 1, 'live');
  category('merged-into-deleted', 1, 'deleted');
  sql(
    "INSERT INTO category_mapping (id, transferId) VALUES ('mapped-to-null', NULL)",
  );
  sql(
    "INSERT INTO category_mapping (id, transferId) VALUES ('mapped-to-missing', 'nowhere')",
  );

  payee('plain', null);
  payee('to-on', 'on2');
  payee('to-off', 'off');
  payee('to-deleted-on', 'deleted');
  payee('to-deleted-off', 'deleted-off');
  payee('to-null-offbudget', 'null-offbudget');
  payee('to-missing', 'missing-account');
  payee('deleted-transfer', 'on2', 1);
  // Merged payees, and payee mappings to nowhere
  sql(
    "INSERT INTO payees (id, name, tombstone) VALUES ('merged-on', 'merged-on', 1)",
  );
  sql("INSERT INTO payee_mapping (id, targetId) VALUES ('merged-on', 'to-on')");
  sql(
    "INSERT INTO payees (id, name, tombstone) VALUES ('merged-off', 'merged-off', 1)",
  );
  sql(
    "INSERT INTO payee_mapping (id, targetId) VALUES ('merged-off', 'to-off')",
  );
  sql(
    "INSERT INTO payee_mapping (id, targetId) VALUES ('mapped-to-null-payee', NULL)",
  );

  // Categories
  for (const cat of [
    null,
    '',
    'live',
    'deleted',
    'null-tombstone',
    'merged',
    'merged-into-deleted',
    'mapped-to-null',
    'mapped-to-missing',
    'never-mapped',
  ]) {
    transaction({ category: cat });
  }
  // Accounts
  for (const acct of ['off', 'deleted', 'null-offbudget', 'missing', null]) {
    transaction({ acct });
  }
  // Payees
  for (const description of [
    'plain',
    'to-on',
    'to-off',
    'to-deleted-on',
    'to-deleted-off',
    'to-null-offbudget',
    'to-missing',
    'deleted-transfer',
    'merged-on',
    'merged-off',
    'mapped-to-null-payee',
    'never-mapped-payee',
  ]) {
    transaction({ description });
  }
  // Flags
  transaction({ date: null });
  transaction({ tombstone: null });
  transaction({ tombstone: 1 });
  transaction({ isParent: null });
  transaction({ isChild: null });
  // Splits
  const parent = transaction({ isParent: 1 });
  transaction({ isChild: 1, parent_id: parent });
  transaction({ isChild: 1, parent_id: parent, category: 'live' });
  const deadParent = transaction({ isParent: 1, tombstone: 1 });
  transaction({ isChild: 1, parent_id: deadParent });
  const nullTombstoneParent = transaction({ isParent: 1, tombstone: null });
  transaction({ isChild: 1, parent_id: nullTombstoneParent });
  transaction({ isChild: 1, parent_id: 'missing-parent' });
  transaction({ isChild: 1, parent_id: null });
  const offParent = transaction({ isParent: 1, acct: 'off' });
  transaction({ isChild: 1, parent_id: offParent });
  transaction({ parent_id: parent });
}

describe('countUncategorizedTransactions', () => {
  it('matches the query on a generated budget', async () => {
    // Includes splits, transfers, off-budget accounts, and merged and
    // deleted categories
    await generateBudget({ seed: 1, years: 2, transactionsPerMonth: 60 });
    const expected = countWithAql();
    expect(expected).toBeGreaterThan(0);
    expect(countUncategorizedTransactions()).toBe(expected);
  });

  it('matches the query on edge cases', () => {
    buildEdgeCases();
    const expected = countWithAql();
    expect(expected).toBeGreaterThan(10);
    expect(countUncategorizedTransactions()).toBe(expected);
  });

  it('counts a hand-built budget exactly', () => {
    sql(
      "INSERT INTO category_groups (id, name, is_income) VALUES ('group', 'group', 0)",
    );
    account('on', 0);
    account('on2', 0);
    account('off', 1);
    category('live');
    payee('plain', null);
    payee('to-on', 'on2');
    payee('to-off', 'off');

    // Needs a category
    transaction({ description: 'plain' });
    transaction({ description: 'to-off' });
    // Doesn't: categorized, a transfer between on-budget accounts,
    // off-budget, or deleted
    transaction({ category: 'live' });
    transaction({ description: 'to-on' });
    transaction({ acct: 'off' });
    transaction({ tombstone: 1 });
    // A split counts its uncategorized lines, never the parent
    const parent = transaction({ isParent: 1 });
    transaction({ isChild: 1, parent_id: parent });
    transaction({ isChild: 1, parent_id: parent, category: 'live' });

    expect(countUncategorizedTransactions()).toBe(3);
    expect(countWithAql()).toBe(3);
  });

  it('recounts after a transaction moves off-budget or gets a category', () => {
    sql(
      "INSERT INTO category_groups (id, name, is_income) VALUES ('group', 'group', 0)",
    );
    account('on', 0);
    account('off', 1);
    category('live');
    const first = transaction({});
    const second = transaction({});
    expect(countUncategorizedTransactions()).toBe(2);

    sql("UPDATE transactions SET acct = 'off' WHERE id = ?", [first]);
    expect(countUncategorizedTransactions()).toBe(1);

    sql("UPDATE transactions SET category = 'live' WHERE id = ?", [second]);
    expect(countUncategorizedTransactions()).toBe(0);
    expect(countWithAql()).toBe(0);
  });

  it('counts a cell bound to the query', () => {
    // The client binds the same query, from the same function
    expect(getFullRun(uncategorizedCountQuery().serialize())).toBe(
      countUncategorizedTransactions,
    );
  });
});
