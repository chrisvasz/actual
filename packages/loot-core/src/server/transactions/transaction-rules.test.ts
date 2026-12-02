import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { Condition } from '#server/rules';
// @ts-strict-ignore
import { q } from '#shared/query';

import {
  actionsReferenceBalance,
  conditionsToAQL,
  deleteRule,
  getProbableCategory,
  getRules,
  insertRule,
  loadRules,
  makeRule,
  resetState,
  runRules,
  updateCategoryRules,
  updateRule,
} from './transaction-rules';

// TODO: write tests to make sure payee renaming is "pre" and category
// setting is "null" stage

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  loadMappings();
});

async function getMatchingTransactions(conds) {
  const { filters } = conditionsToAQL(conds);
  const { data } = aqlQuery(
    q('transactions').filter({ $and: filters }).select('*'),
  );
  return data;
}

describe('Transaction rules', () => {
  test('makeRule validates rule data', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => null);

    // Parse errors
    expect(makeRule({ conditions: '{', actions: '[]' })).toBe(null);
    expect(makeRule({ conditions: '[]', actions: '{' })).toBe(null);
    expect(makeRule({ conditions: '{}', actions: '{}' })).toBe(null);

    // This is valid
    expect(makeRule({ conditions: '[]', actions: '[]' })).not.toBe(null);

    // condition has invalid operator
    expect(
      makeRule({
        conditions: JSON.stringify([
          { op: 'noop', field: 'date', value: '2019-05' },
        ]),
        actions: JSON.stringify([
          { op: 'set', field: 'name', value: 'Sarah' },
          { op: 'set', field: 'category', value: 'Sarah' },
        ]),
      }),
    ).toBe(null);

    // setting an invalid field
    expect(
      makeRule({
        conditions: JSON.stringify([
          { op: 'is', field: 'date', value: '2019-05' },
        ]),
        actions: JSON.stringify([
          { op: 'set', field: 'notes', value: 'Sarah' },
          { op: 'set', field: 'invalid', value: 'Sarah' },
        ]),
      }),
    ).toBe(null);

    // condition has valid operator & setting valid fields
    expect(
      makeRule({
        conditions: JSON.stringify([
          { op: 'is', field: 'date', value: '2019-05' },
        ]),
        actions: JSON.stringify([
          { op: 'set', field: 'notes', value: 'Sarah' },
          { op: 'set', field: 'category', value: 'Sarah' },
        ]),
      }),
    ).not.toBe(null);

    spy.mockRestore();
  });

  test('insert a rule into the database', async () => {
    loadRules();
    insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [],
      actions: [],
    });
    expect(db.all<db.DbRule>('SELECT * FROM rules').length).toBe(1);
    // Make sure it was projected
    expect(getRules().length).toBe(1);

    insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'date', value: '2019-05' }],
      actions: [
        { op: 'set', field: 'notes', value: 'Sarah' },
        { op: 'set', field: 'category', value: 'food' },
      ],
    });
    expect(db.all<db.DbRule>('SELECT * FROM rules').length).toBe(2);
    expect(getRules().length).toBe(2);

    const spy = vi.spyOn(console, 'warn').mockImplementation(() => null);

    // Try to insert an invalid rule (don't use `insertRule` because
    // that will validate the input)
    db.insertWithUUID('rules', { conditions: '{', actions: '}' });
    // It will be in the database
    expect(db.all<db.DbRule>('SELECT * FROM rules').length).toBe(3);
    // But it will be ignored
    expect(getRules().length).toBe(2);

    spy.mockRestore();

    // Finally make sure the rule is actually in place and runs
    const transaction = runRules({
      date: '2019-05-10',
      notes: '',
      category: null,
    });
    expect(transaction.date).toBe('2019-05-10');
    expect(transaction.notes).toBe('Sarah');
    expect(transaction.category).toBe('food');
  });

  test('update a rule in the database', async () => {
    loadRules();
    const id = insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: 'kroger' }],
      actions: [
        { op: 'set', field: 'notes', value: 'Sarah' },
        { op: 'set', field: 'category', value: 'food' },
      ],
    });
    expect(getRules().length).toBe(1);

    let transaction = runRules({
      imported_payee: 'Kroger',
      notes: '',
      category: null,
    });
    expect(transaction.imported_payee).toBe('Kroger');
    expect(transaction.notes).toBe('Sarah');
    expect(transaction.category).toBe('food');

    // Change the action
    updateRule({
      id,
      actions: [{ op: 'set', field: 'category', value: 'bars' }],
    });
    expect(getRules().length).toBe(1);

    transaction = runRules({
      imported_payee: 'Kroger',
      notes: '',
      category: null,
    });
    expect(transaction.imported_payee).toBe('Kroger');
    expect(transaction.notes).toBe('');
    expect(transaction.category).toBe('bars');

    // If changing the condition, make sure the rule is re-indexed
    updateRule({
      id,
      conditions: [{ op: 'is', field: 'imported_payee', value: 'ABC' }],
    });
    transaction = runRules({
      imported_payee: 'ABC',
      notes: '',
      category: null,
    });
    expect(transaction.category).toBe('bars');
    expect(getRules().length).toBe(1);
  });

  test('delete a rule in the database', async () => {
    loadRules();
    const id = insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'kroger' }],
      actions: [
        { op: 'set', field: 'notes', value: 'Sarah' },
        { op: 'set', field: 'category', value: 'food' },
      ],
    });
    expect(getRules().length).toBe(1);

    let transaction = runRules({
      payee: 'Kroger',
      notes: '',
      category: null,
    });
    expect(transaction.payee).toBe('Kroger');
    expect(transaction.category).toBe('food');

    deleteRule(id);
    expect(getRules().length).toBe(0);
    transaction = runRules({
      payee: 'Kroger',
      notes: '',
      category: null,
    });
    expect(transaction.payee).toBe('Kroger');
    expect(transaction.category).toBe(null);
  });

  test('payee rules match after a staged formula sets payee name', async () => {
    loadRules();

    db.insertPayee({ id: 'amazon_id', name: 'Amazon' });

    insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: 'AMZN MKTP' }],
      actions: [
        {
          op: 'set',
          field: 'payee_name',
          value: null,
          options: { formula: '="Amazon"' },
        },
      ],
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'amazon_id' }],
      actions: [{ op: 'set', field: 'category', value: 'shopping' }],
    });

    const transaction = runRules({
      imported_payee: 'AMZN MKTP',
      payee: null,
      category: null,
    });

    expect(transaction.payee).toBe('amazon_id');
    expect(transaction.category).toBe('shopping');
  });

  test('loadRules loads all the rules', async () => {
    loadRules();
    insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'contains', field: 'imported_payee', value: 'lowes' }],
      actions: [{ op: 'set', field: 'payee', value: 'lowes' }],
    });

    insertRule({
      stage: 'post',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: 'kroger' }],
      actions: [{ op: 'set', field: 'notes', value: 'Sarah' }],
    });

    resetState();

    expect(getRules().length).toBe(0);
    loadRules();
    expect(getRules().length).toBe(2);

    let transaction = runRules({
      imported_payee: 'blah Lowes blah',
      payee: null,
      category: null,
    });
    expect(transaction.payee).toBe('lowes');

    transaction = runRules({
      imported_payee: 'kroger',
      category: null,
    });
    expect(transaction.notes).toBe('Sarah');
  });

  test('ids in rules are migrated as mapping changes', async () => {
    loadRules();

    db.insertPayee({ id: 'home_id', name: 'home' });
    db.insertPayee({ id: 'lowes_id', name: 'lowes' });
    db.insertCategoryGroup({ name: 'group' });
    db.insertCategory({
      id: 'food_id',
      name: 'food',
      cat_group: 'group',
    });
    db.insertCategory({
      id: 'beer_id',
      name: 'beer',
      cat_group: 'group',
    });

    insertRule({
      id: 'one',
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'contains', field: 'imported_payee', value: 'lowes' }],
      actions: [{ op: 'set', field: 'payee', value: 'lowes_id' }],
    });

    insertRule({
      id: 'two',
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [
        { op: 'is', field: 'payee', value: 'lowes_id' },
        { op: 'is', field: 'category', value: 'food_id' },
      ],
      actions: [{ op: 'set', field: 'notes', value: 'Sarah' }],
    });

    let rule1 = getRules().find(r => r.id === 'one');
    let rule2 = getRules().find(r => r.id === 'two');

    expect(rule1.actions[0].value).toBe('lowes_id');
    expect(rule2.conditions[0].value).toBe('lowes_id');
    db.mergePayees('home_id', ['lowes_id']);
    expect(rule1.actions[0].value).toBe('home_id');
    expect(rule2.conditions[0].value).toBe('home_id');

    expect(rule2.conditions[1].value).toBe('food_id');
    db.deleteCategory({ id: 'food_id' }, 'beer_id');
    expect(rule2.conditions[1].value).toBe('beer_id');

    loadRules();

    // Make sure mappings work when loading fresh
    rule1 = getRules().find(r => r.id === 'one');
    rule2 = getRules().find(r => r.id === 'two');
    expect(rule1.actions[0].value).toBe('home_id');
    expect(rule2.conditions[0].value).toBe('home_id');
    expect(rule2.conditions[1].value).toBe('beer_id');
  });

  test('await runRules runs all the rules in each phase', async () => {
    loadRules();
    insertRule({
      stage: 'post',
      conditionsOp: 'and',
      conditions: [
        {
          op: 'oneOf',
          field: 'payee',
          value: ['kroger', 'kroger1', 'kroger2', 'kroger3', 'kroger4'],
        },
      ],
      actions: [{ op: 'set', field: 'notes', value: 'got it2' }],
    });

    insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: '123 kroger' }],
      actions: [{ op: 'set', field: 'payee', value: 'kroger3' }],
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [
        { op: 'contains', field: 'imported_payee', value: 'kroger' },
      ],
      actions: [{ op: 'set', field: 'payee', value: 'kroger4' }],
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'kroger4' }],
      actions: [{ op: 'set', field: 'notes', value: 'got it' }],
    });

    expect(
      runRules({
        imported_payee: '123 kroger',
        date: '2020-08-11',
        amount: 50,
      }),
    ).toEqual({
      date: '2020-08-11',
      imported_payee: '123 kroger',
      payee: 'kroger4',
      amount: 50,
      notes: 'got it2',
    });
  });

  test('"payee is nothing" matches a transaction without a payee field', () => {
    loadRules();
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: null }],
      actions: [{ op: 'set', field: 'notes', value: 'no payee' }],
    });

    // Bank sync leaves `payee` out entirely when the import has no payee
    expect(
      runRules({
        imported_payee: 'kroger',
        date: '2020-08-11',
        amount: 50,
      }),
    ).toEqual({
      imported_payee: 'kroger',
      date: '2020-08-11',
      amount: 50,
      notes: 'no payee',
    });

    // A payee set by a rule action is kept
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: null }],
      actions: [{ op: 'set', field: 'payee', value: 'kroger' }],
    });
    expect(
      runRules({
        imported_payee: 'kroger',
        date: '2020-08-11',
        amount: 50,
      }),
    ).toEqual({
      imported_payee: 'kroger',
      date: '2020-08-11',
      amount: 50,
      payee: 'kroger',
      notes: 'no payee',
    });
  });

  test('"category is nothing" matches a transaction without a category field', () => {
    loadRules();
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'category', value: null }],
      actions: [{ op: 'set', field: 'notes', value: 'no category' }],
    });

    expect(
      runRules({
        payee: 'kroger',
        date: '2020-08-11',
        amount: 50,
      }),
    ).toEqual({
      payee: 'kroger',
      date: '2020-08-11',
      amount: 50,
      notes: 'no category',
    });
  });

  test('category_group condition matches categories in that group (live)', async () => {
    loadRules();
    const billsGroupId = db.insertCategoryGroup({ name: 'Bills' });
    const electricId = db.insertCategory({
      name: 'Electric',
      cat_group: billsGroupId,
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'category_group', value: billsGroupId }],
      actions: [{ op: 'set', field: 'notes', value: 'bills-matched' }],
    });

    const transaction = runRules({
      date: '2020-01-01',
      category: electricId,
      notes: '',
    });

    expect(transaction.notes).toBe('bills-matched');
    expect(transaction).not.toHaveProperty('category_group');
  });

  test('category_group condition does not match an unrelated group (live)', async () => {
    loadRules();
    const billsGroupId = db.insertCategoryGroup({ name: 'Bills' });
    const funGroupId = db.insertCategoryGroup({ name: 'Fun' });
    const moviesId = db.insertCategory({
      name: 'Movies',
      cat_group: funGroupId,
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'category_group', value: billsGroupId }],
      actions: [{ op: 'set', field: 'notes', value: 'bills-matched' }],
    });

    const transaction = runRules({
      date: '2020-01-01',
      category: moviesId,
      notes: '',
    });

    expect(transaction.notes).toBe('');
    expect(transaction).not.toHaveProperty('category_group');
  });

  test('category_group condition observes a category set earlier in the same rule chain (live)', async () => {
    loadRules();
    const billsGroupId = db.insertCategoryGroup({ name: 'Bills' });
    const electricId = db.insertCategory({
      name: 'Electric',
      cat_group: billsGroupId,
    });
    db.insertPayee({ id: 'power_co_id', name: 'Power Co' });

    // Runs first (pre stage): sets category based on payee. Nothing
    // about category_group is checked here.
    insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'power_co_id' }],
      actions: [{ op: 'set', field: 'category', value: electricId }],
    });

    // Runs after (post stage): checks category_group. This should see
    // the category the *first* rule just set, not whatever the
    // transaction started with.
    insertRule({
      stage: 'post',
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'category_group', value: billsGroupId }],
      actions: [{ op: 'set', field: 'notes', value: 'bills-matched' }],
    });

    const transaction = runRules({
      date: '2020-01-01',
      payee: 'power_co_id',
      category: null,
      notes: '',
    });

    expect(transaction.category).toBe(electricId);
    expect(transaction.notes).toBe('bills-matched');
  });

  test('transactions can be queried by rule', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const categoryGroupId = db.insertCategoryGroup({ name: 'general' });
    const foodCategoryId = db.insertCategory({
      name: 'food',
      cat_group: categoryGroupId,
    });
    const krogerId = db.insertPayee({ name: 'kroger' });
    const lowesId = db.insertPayee({
      name: 'lowes',
      category: foodCategoryId,
    });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: krogerId,
      category: foodCategoryId,
      notes: 'barr',
      amount: 353,
    });
    db.insertTransaction({
      id: '2',
      date: '2020-10-15',
      account,
      payee: krogerId,
      notes: 'fooo',
      amount: 453,
    });
    db.insertTransaction({
      id: '3',
      date: '2020-10-15',
      account,
      payee: lowesId,
      notes: 'FooO',
      amount: -322,
    });
    db.insertTransaction({
      id: '4',
      date: '2020-10-16',
      account,
      payee: lowesId,
      notes: null,
      amount: 101,
    });
    db.insertTransaction({
      id: '5',
      date: '2020-10-16',
      account,
      payee: lowesId,
      category: foodCategoryId,
      notes: '',
      amount: 124,
    });

    let transactions = await getMatchingTransactions([
      { field: 'date', op: 'is', value: '2020-10-15' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['2', '3']);

    transactions = await getMatchingTransactions([
      { field: 'payee', op: 'is', value: lowesId },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['4', '5', '3']);

    transactions = await getMatchingTransactions([
      { field: 'amount', op: 'is', value: 353 },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['1']);

    transactions = await getMatchingTransactions([
      { field: 'notes', op: 'is', value: 'FooO' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['2', '3']);

    transactions = await getMatchingTransactions([
      { field: 'notes', op: 'contains', value: 'oo' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['2', '3']);

    transactions = await getMatchingTransactions([
      { field: 'notes', op: 'is', value: 'barr' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['1']);

    transactions = await getMatchingTransactions([
      { field: 'notes', op: 'is', value: '' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['4', '5']);

    transactions = await getMatchingTransactions([
      { field: 'amount', op: 'gt', value: 300 },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['2', '1']);

    transactions = await getMatchingTransactions([
      { field: 'amount', op: 'gt', value: 400 },
      { field: 'amount', op: 'lt', value: 500 },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['2']);

    transactions = await getMatchingTransactions([
      { field: 'amount', op: 'gt', value: 300, options: { inflow: true } },
      { field: 'amount', op: 'lt', value: 400, options: { inflow: true } },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['1']);

    // If `inflow` is true, it should never return outflow transactions
    transactions = await getMatchingTransactions([
      { field: 'amount', op: 'gt', value: -1000, options: { inflow: true } },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['4', '5', '2', '1']);

    // Same thing for `outflow`: never return `inflow` transactions
    transactions = await getMatchingTransactions([
      { field: 'amount', op: 'gt', value: 300, options: { outflow: true } },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['3']);

    transactions = await getMatchingTransactions([
      { field: 'date', op: 'gt', value: '2020-10-10' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['4', '5', '2', '3']);

    //Condition special cases
    //is category null
    transactions = await getMatchingTransactions([
      { field: 'category', op: 'is', value: null },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['4', '2', '3']);

    //category is not X
    transactions = await getMatchingTransactions([
      { field: 'category', op: 'isNot', value: null },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['5', '1']);

    // todo: isapprox
  });

  test('transactions can be queried by hasTags', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #tagContent',
      amount: 123,
    });

    db.insertTransaction({
      id: '2',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1 issue',
      amount: 123,
    });

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'hasTags', value: '#Tag_1' },
    ]);

    expect(transactions.map(t => t.id)).toEqual(['2']);
  });

  test('transactions can be queried by a notes regex that is still being typed', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      notes: 'Invoice #123',
      amount: 123,
    });

    // An incomplete pattern matches nothing instead of failing the query
    for (const value of ['#\\', '#[', '#\\d+(']) {
      const transactions = await getMatchingTransactions([
        { field: 'notes', op: 'matches', value },
      ]);
      expect(transactions).toEqual([]);
    }

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'matches', value: '#\\d+' },
    ]);
    expect(transactions.map(t => t.id)).toEqual(['1']);
  });

  test('transactions can be queried by hasTags if no "#" is included', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #tagContent',
      amount: 123,
    });

    db.insertTransaction({
      id: '2',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1 issue',
      amount: 123,
    });

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'hasTags', value: 'Tag_1' },
    ]);

    expect(transactions.map(t => t.id)).toEqual(['2']);
  });

  test('transactions can be queried by hasTags with multiple tags present', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1',
      amount: 123,
    });

    db.insertTransaction({
      id: '2',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1 #Tag_2 issue',
      amount: 123,
    });

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'hasTags', value: '#Tag_1 #Tag_2' },
    ]);

    expect(transactions.map(t => t.id)).toEqual(['2']);
  });

  test('transactions can be queried by hasTags when tag starts with dollar', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #$Bug_Test issue',
      amount: 123,
    });

    db.insertTransaction({
      id: '2',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1 issue',
      amount: 123,
    });

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'hasTags', value: '#$Bug_Test' },
    ]);

    expect(transactions.map(t => t.id)).toEqual(['1']);
  });

  test('transactions can be queried by hasAnyTag with two tags returns everything', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_2 issue',
      amount: 123,
    });

    db.insertTransaction({
      id: '2',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1 issue',
      amount: 123,
    });

    db.insertTransaction({
      id: '3',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_3 issue',
      amount: 123,
    });

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'hasAnyTag', value: '#Tag_1 Tag_2' },
    ]);

    expect(transactions.map(t => t.id)).toEqual(['1', '2']);
  });

  test('transactions can be queried by hasAnyTag with one tag', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    db.insertTransaction({
      id: '1',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_2 issue',
      amount: 123,
    });

    db.insertTransaction({
      id: '2',
      date: '2020-10-01',
      account,
      payee: payeeId,
      notes: 'Follow up #Tag_1 issue',
      amount: 123,
    });

    const transactions = await getMatchingTransactions([
      { field: 'notes', op: 'hasAnyTag', value: '##Tag_1' },
    ]);

    expect(transactions.map(t => t.id)).toEqual(['2']);
  });

  test('date isbetween builds an inclusive range condition', () => {
    const { filters } = conditionsToAQL([
      {
        field: 'date',
        op: 'isbetween',
        value: { num1: '2020-10-05', num2: '2020-10-15' },
      },
    ]);
    expect(filters).toStrictEqual([
      { date: [{ $gte: '2020-10-05' }, { $lte: '2020-10-15' }] },
    ]);

    // The bounds may be given in either order
    const { filters: reversed } = conditionsToAQL([
      {
        field: 'date',
        op: 'isbetween',
        value: { num1: '2020-10-15', num2: '2020-10-05' },
      },
    ]);
    expect(reversed).toStrictEqual(filters);
  });

  test('transactions can be queried by a date range', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    for (const [id, date] of [
      ['1', '2020-10-04'],
      ['2', '2020-10-05'],
      ['3', '2020-10-10'],
      ['4', '2020-10-15'],
      ['5', '2020-10-16'],
    ]) {
      db.insertTransaction({
        id,
        date,
        account,
        payee: payeeId,
        amount: 1,
      });
    }

    // Both bounds are inclusive
    const transactions = await getMatchingTransactions([
      {
        field: 'date',
        op: 'isbetween',
        value: { num1: '2020-10-05', num2: '2020-10-15' },
      },
    ]);
    expect(transactions.map(t => t.id).sort()).toEqual(['2', '3', '4']);
  });

  test('amount isbetween builds an inclusive range condition', () => {
    const { filters } = conditionsToAQL([
      { field: 'amount', op: 'isbetween', value: { num1: 1000, num2: 5000 } },
    ]);
    expect(filters).toStrictEqual([
      { $and: [{ amount: { $gte: 1000 } }, { amount: { $lte: 5000 } }] },
    ]);

    // The bounds may be given in either order
    const { filters: reversed } = conditionsToAQL([
      { field: 'amount', op: 'isbetween', value: { num1: 5000, num2: 1000 } },
    ]);
    expect(reversed).toStrictEqual(filters);
  });

  test('amount isbetween keeps the inflow/outflow sign handling', () => {
    const { filters: outflow } = conditionsToAQL([
      {
        field: 'amount',
        op: 'isbetween',
        options: { outflow: true },
        value: { num1: 1000, num2: 5000 },
      },
    ]);
    expect(outflow).toStrictEqual([
      {
        $and: [
          { amount: { $lte: 0 } },
          { amount: { $transform: '$neg', $gte: 1000 } },
          { amount: { $transform: '$neg', $lte: 5000 } },
        ],
      },
    ]);

    const { filters: inflow } = conditionsToAQL([
      {
        field: 'amount',
        op: 'isbetween',
        options: { inflow: true },
        value: { num1: 1000, num2: 5000 },
      },
    ]);
    expect(inflow).toStrictEqual([
      {
        $and: [
          { amount: { $gte: 0 } },
          { amount: { $gte: 1000 } },
          { amount: { $lte: 5000 } },
        ],
      },
    ]);
  });

  test('transactions can be queried by an outflow amount range', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    for (const [id, amount] of [
      ['1', -500],
      ['2', -1000],
      ['3', -3000],
      ['4', -5000],
      ['5', -6000],
      // An inflow of the same magnitude must not be picked up
      ['6', 3000],
    ]) {
      db.insertTransaction({
        id,
        date: '2020-10-01',
        account,
        payee: payeeId,
        amount,
      });
    }

    // Outflow bounds are positive magnitudes, and both are inclusive
    const transactions = await getMatchingTransactions([
      {
        field: 'amount',
        op: 'isbetween',
        options: { outflow: true },
        value: { num1: 1000, num2: 5000 },
      },
    ]);
    expect(transactions.map(t => t.id).sort()).toEqual(['2', '3', '4']);

    const inflowTransactions = await getMatchingTransactions([
      {
        field: 'amount',
        op: 'isbetween',
        options: { inflow: true },
        value: { num1: 1000, num2: 5000 },
      },
    ]);
    expect(inflowTransactions.map(t => t.id)).toEqual(['6']);
  });

  test('a zero amount stays inside a zero-bound inflow or outflow range', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    const payeeId = db.insertPayee({ name: 'payee' });

    for (const [id, amount] of [
      ['1', 0],
      ['2', -3000],
      ['3', 3000],
    ]) {
      db.insertTransaction({
        id,
        date: '2020-10-01',
        account,
        payee: payeeId,
        amount,
      });
    }

    const value = { num1: 0, num2: 5000 };

    const outflow = await getMatchingTransactions([
      { field: 'amount', op: 'isbetween', options: { outflow: true }, value },
    ]);
    expect(outflow.map(t => t.id).sort()).toEqual(['1', '2']);

    const inflow = await getMatchingTransactions([
      { field: 'amount', op: 'isbetween', options: { inflow: true }, value },
    ]);
    expect(inflow.map(t => t.id).sort()).toEqual(['1', '3']);

    // The query results must agree with the in-memory rule evaluation
    const outflowCond = new Condition('isbetween', 'amount', value, {
      outflow: true,
    });
    const inflowCond = new Condition('isbetween', 'amount', value, {
      inflow: true,
    });
    expect(outflowCond.eval({ amount: 0 })).toBe(true);
    expect(inflowCond.eval({ amount: 0 })).toBe(true);
  });

  test('and sub expression builds $and condition', async () => {
    const conds = [{ field: 'category', op: 'is', value: null }];
    const { filters } = conditionsToAQL(conds);
    expect(filters).toStrictEqual([
      {
        $and: [
          { category: { $eq: null } },
          { transfer_id: { $eq: null } },
          { is_parent: { $eq: false } },
        ],
      },
    ]);
  });
});

describe('Learning categories', () => {
  function expectCategoryRule(rule, category, expectedPayee) {
    expect(rule.conditions.length).toBe(1);
    expect(rule.conditions[0].op).toBe('is');
    expect(rule.conditions[0].field).toBe('payee');
    expect(rule.conditions[0].value).toBe(expectedPayee);
    expect(rule.actions.length).toBe(1);
    expect(rule.actions[0].op).toBe('set');
    expect(rule.actions[0].field).toBe('category');
    expect(rule.actions[0].value).toBe(category);
  }

  async function insertTransaction(
    transaction,
    expectedCategory,
    expectedRuleCount = 1,
    expectedPayee = 'foo',
  ) {
    db.insertTransaction(transaction);
    updateCategoryRules([transaction]);
    expect(getRules().length).toBe(expectedRuleCount);

    if (expectedRuleCount > 0) {
      expectCategoryRule(
        getRules()[expectedRuleCount - 1],
        expectedCategory,
        expectedPayee,
      );
    }
  }

  async function loadData() {
    loadRules();
    db.insertAccount({ id: 'acct', name: 'acct' });
    db.insertCategoryGroup({ id: 'catg', name: 'catg' });
    db.insertCategory({ id: 'food', name: 'food', cat_group: 'catg' });
    db.insertCategory({ id: 'beer', name: 'beer', cat_group: 'catg' });
    db.insertCategory({ id: 'fun', name: 'fun', cat_group: 'catg' });
    db.insertPayee({ id: 'foo', name: 'foo' });
    db.insertPayee({ id: 'bar', name: 'bar' });
  }

  test('getProbableCategory estimates a category winner', () => {
    let winner = getProbableCategory([{ category: 'foo' }]);
    // It needs at least 3 transactions
    expect(winner).toBe(null);

    winner = getProbableCategory([
      { category: 'foo' },
      { category: 'foo' },
      { category: 'foo' },
    ]);
    expect(winner).toBe('foo');

    winner = getProbableCategory([
      { category: 'bar' },
      { category: 'foo' },
      { category: 'foo' },
      { category: 'foo' },
    ]);
    expect(winner).toBe('foo');

    winner = getProbableCategory([
      { category: 'bar' },
      { category: 'bar' },
      { category: 'bar' },
      { category: 'foo' },
      { category: 'foo' },
      { category: 'foo' },
    ]);
    expect(winner).toBe('bar');
  });

  test('creates rule when inserting transactions', async () => {
    await loadData();

    await insertTransaction(
      {
        id: 'one',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      null,
      0,
    );

    await insertTransaction(
      {
        id: 'two',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      null,
      0,
    );

    await insertTransaction(
      {
        id: 'three',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      'food',
    );
  });

  test('leaves existing rule alone if probable category is ambiguous', async () => {
    await loadData();

    await insertTransaction(
      {
        id: 'one',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      null,
      0,
    );

    await insertTransaction(
      {
        id: 'two',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'beer',
      },
      null,
      0,
    );

    await insertTransaction(
      {
        id: 'three',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'beer',
      },
      null,
      0,
    );

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'category', value: 'fun' }],
    });

    // Even though the system couldn't figure out the category to set,
    // it should leave the existing rule alone
    await insertTransaction(
      {
        id: 'four',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'bills',
      },
      'fun',
      1,
    );
  });

  test('updates an existing rule', async () => {
    await loadData();

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'category', value: 'beer' }],
    });

    await insertTransaction(
      {
        id: 'one',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      'beer',
      1,
    );
    await insertTransaction(
      {
        id: 'two',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      'beer',
      1,
    );
    await insertTransaction(
      {
        id: 'three',
        date: '2016-12-01',
        account: 'acct',
        payee: 'foo',
        category: 'food',
      },
      'food',
      1,
    );
  });

  test('works with multiple payees', async () => {
    await loadData();

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'category', value: 'beer' }],
    });

    // Use a new payee, so the category should be remembered
    await insertTransaction(
      {
        id: 'three',
        date: '2016-12-03',
        account: 'acct',
        payee: 'bar',
        category: 'fun',
      },
      'beer',
      1,
    );
    await insertTransaction(
      {
        id: 'four',
        date: '2016-12-03',
        account: 'acct',
        payee: 'bar',
        category: 'fun',
      },
      'beer',
      1,
    );
    await insertTransaction(
      {
        id: 'five',
        date: '2016-12-03',
        account: 'acct',
        payee: 'bar',
        category: 'fun',
      },
      'fun',
      2,
      'bar',
    );
  });

  test('does not create a rule if a "one of" rule already sets the category', async () => {
    await loadData();

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'oneOf', field: 'payee', value: ['foo', 'bar'] }],
      actions: [{ op: 'set', field: 'category', value: 'food' }],
    });

    const trans = {
      date: '2016-12-01',
      account: 'acct',
      payee: 'foo',
      category: 'food',
    };
    db.insertTransaction({ ...trans, id: 'one' });
    db.insertTransaction({ ...trans, id: 'two' });
    db.insertTransaction({ ...trans, id: 'three' });
    updateCategoryRules([{ ...trans, id: 'three' }]);

    expect(getRules().length).toBe(1);
    expect(getRules()[0].conditions[0].op).toBe('oneOf');
  });

  test('creates a rule if a "one of" rule sets a different category', async () => {
    await loadData();

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'oneOf', field: 'payee', value: ['foo', 'bar'] }],
      actions: [{ op: 'set', field: 'category', value: 'beer' }],
    });

    const trans = {
      date: '2016-12-01',
      account: 'acct',
      payee: 'foo',
      category: 'food',
    };
    db.insertTransaction({ ...trans, id: 'one' });
    db.insertTransaction({ ...trans, id: 'two' });
    db.insertTransaction({ ...trans, id: 'three' });
    updateCategoryRules([{ ...trans, id: 'three' }]);

    expect(getRules().length).toBe(2);
    expectCategoryRule(getRules()[1], 'food', 'foo');
  });

  test('updates rules correctly even if multiple rules exist', async () => {
    await loadData();

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'category', value: 'unknown1' }],
    });
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'category', value: 'unknown2' }],
    });
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: null }],
      actions: [{ op: 'set', field: 'category', value: 'beer' }],
    });

    let trans = {
      date: '2016-12-01',
      account: 'acct',
      payee: 'foo',
      category: 'food',
    };
    db.insertTransaction({ ...trans, id: 'one' });
    db.insertTransaction({ ...trans, id: 'two' });
    db.insertTransaction({ ...trans, id: 'three' });
    updateCategoryRules([{ ...trans, id: 'three' }]);
    expect(getRules()).toMatchSnapshot();

    trans = {
      date: '2016-12-02',
      account: 'acct',
      payee: 'foo',
      category: 'beer',
    };
    db.insertTransaction({ ...trans, id: 'four' });
    db.insertTransaction({ ...trans, id: 'five' });
    db.insertTransaction({ ...trans, id: 'six' });
    updateCategoryRules([{ ...trans, id: 'three' }]);
    expect(getRules()).toMatchSnapshot();

    const rules = getRules();
    const getPayees = cat => {
      const arr = rules
        .filter(rule => rule.actions[0].value === cat)
        .map(r => r.conditions.map(c => c.value));
      return Array.prototype.concat.apply([], arr);
    };

    // The `foo` payee has been removed from all rules and added to
    // the correct one
    expect(getPayees('unknown1')).toEqual([]);
    expect(getPayees('unknown2')).toEqual([]);
    expect(getPayees('food')).toEqual([]);
    expect(getPayees('beer')).toEqual(['foo', 'foo', null]);
  });

  test('avoids remembering categories for `null` payee', async () => {
    await loadData();

    expect(getRules().length).toBe(0);
    const trans = {
      date: '2016-12-01',
      account: 'acct',
      payee: null,
      category: 'food',
    };
    db.insertTransaction({ ...trans, id: 'one' });
    db.insertTransaction({ ...trans, id: 'two' });
    db.insertTransaction({ ...trans, id: 'three' });
    updateCategoryRules([{ ...trans, id: 'three' }]);
    expect(getRules().length).toBe(0);
  });

  test('avoids remembering categories for payees specified by the user', async () => {
    await loadData();

    expect(getRules().length).toBe(0);
    db.insertPayee({
      id: 'supermarket_id',
      name: 'supermarket',
      learn_categories: 0,
    });

    const trans = {
      date: '2016-12-01',
      account: 'acct',
      payee: 'supermarket_id',
      category: 'food',
    };
    db.insertTransaction({ ...trans, id: 'one' });
    db.insertTransaction({ ...trans, id: 'two' });
    db.insertTransaction({ ...trans, id: 'three' });
    updateCategoryRules([{ ...trans, id: 'three' }]);
    expect(getRules().length).toBe(0);
  });

  test('adding transaction with `null` payee never changes rules', async () => {
    await loadData();

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'category', value: 'unknown1' }],
    });
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'oneOf', field: 'payee', value: ['foo', 'bar'] }],
      actions: [{ op: 'set', field: 'category', value: 'unknown1' }],
    });

    expect(getRules().length).toBe(2);
    const trans = {
      date: '2016-12-01',
      account: 'acct',
      payee: null,
      category: 'food',
    };
    db.insertTransaction({ ...trans, id: 'one' });
    db.insertTransaction({ ...trans, id: 'two' });
    db.insertTransaction({ ...trans, id: 'three' });
    updateCategoryRules([{ ...trans, id: 'three' }]);

    // This should not have changed the category! This is tested
    // because this was a bug when rules were released
    const rules = getRules();
    expect(rules.length).toBe(2);
    expect(rules[0].actions[0].value).toBe('unknown1');
    expect(rules[1].actions[0].value).toBe('unknown1');
  });

  test('rules are saved with internal field names', async () => {
    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'imported_payee', value: 'foo' }],
      actions: [{ op: 'set', field: 'payee', value: 'unknown1' }],
    });

    // The rule that the system sees should use the new public names
    let [rule] = getRules();
    expect(rule.conditions[0].field).toBe('imported_payee');
    expect(rule.actions[0].field).toBe('payee');

    // Internally, it should still be stored with the internal names
    // so that it's backwards compatible
    const rawRule = db.first<db.DbRule>('SELECT * FROM rules');
    const parsedRule = {
      ...rawRule,
      conditions: JSON.parse(rawRule.conditions),
      actions: JSON.parse(rawRule.actions),
    };
    expect(parsedRule.conditions[0].field).toBe('imported_description');
    expect(parsedRule.actions[0].field).toBe('description');

    loadRules();

    // Make sure reloading everything from the db still uses the new
    // public names
    [rule] = getRules();
    expect(rule.conditions[0].field).toBe('imported_payee');
    expect(rule.actions[0].field).toBe('payee');
  });

  test('rules with public field names are loaded correctly', async () => {
    db.insertWithUUID('rules', {
      stage: null,
      conditions_op: 'and',
      conditions: JSON.stringify([
        { op: 'is', field: 'imported_payee', value: 'foo' },
      ]),
      actions: JSON.stringify([{ op: 'set', field: 'payee', value: 'payee1' }]),
    });

    loadRules();

    // This rule internally has been stored with the public names.
    // Making this work now allows us to switch to it by default in
    // the future
    const rawRule = db.first<db.DbRule>('SELECT * FROM rules');
    const parsedRule = {
      ...rawRule,
      conditions: JSON.parse(rawRule.conditions),
      actions: JSON.parse(rawRule.actions),
    };
    expect(parsedRule.conditions[0].field).toBe('imported_payee');
    expect(parsedRule.actions[0].field).toBe('payee');

    const [rule] = getRules();
    expect(rule.conditions[0].field).toBe('imported_payee');
    expect(rule.actions[0].field).toBe('payee');
  });

  // TODO: write tests for split transactions
});

// Counts prepared statements that aggregate amounts, which is what the
// running-balance query does and nothing else in `runRules` does
function countRunningBalanceQueries() {
  const rawDb = db.getDatabase() as unknown as {
    prepare: (sql: string) => unknown;
  };
  const originalPrepare = rawDb.prepare.bind(rawDb);
  let count = 0;
  rawDb.prepare = (sql: string) => {
    if (/SUM\(/i.test(sql)) {
      count++;
    }
    return originalPrepare(sql);
  };
  return () => count;
}

describe('Running balance for rules', () => {
  test('actionsReferenceBalance only flags templates and formulas that use it', () => {
    expect(
      actionsReferenceBalance([
        { options: { template: 'Balance: {{balance}}' } },
      ]),
    ).toBe(true);
    expect(
      actionsReferenceBalance([
        { options: { template: '{{add balance amount}}' } },
      ]),
    ).toBe(true);
    expect(
      actionsReferenceBalance([{ options: { formula: '=balance * 2' } }]),
    ).toBe(true);

    expect(actionsReferenceBalance([])).toBe(false);
    expect(actionsReferenceBalance([{}])).toBe(false);
    expect(
      actionsReferenceBalance([{ options: { template: 'well balanced' } }]),
    ).toBe(false);
    expect(
      actionsReferenceBalance([
        { options: { formula: '=BALANCE_OF("Savings") * 2' } },
      ]),
    ).toBe(false);
  });

  test('a template that uses the balance still sees the running balance', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    db.insertTransaction({
      account,
      date: '2020-01-01',
      amount: 1000,
    });
    db.insertTransaction({
      account,
      date: '2020-01-02',
      amount: 2500,
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [
        { op: 'contains', field: 'imported_payee', value: 'kroger' },
      ],
      actions: [
        {
          op: 'set',
          field: 'notes',
          value: '',
          options: { template: 'Balance: {{balance}}' },
        },
      ],
    });

    const queries = countRunningBalanceQueries();
    const transaction = runRules({
      imported_payee: 'kroger',
      account,
      date: '2020-01-03',
      amount: 50,
    });

    expect(transaction.notes).toBe('Balance: 3500');
    expect(transaction).not.toHaveProperty('balance');
    expect(queries()).toBe(1);
  });

  test('a rule that uses the balance but does not match runs no query', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    db.insertTransaction({
      account,
      date: '2020-01-01',
      amount: 1000,
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [
        { op: 'contains', field: 'imported_payee', value: 'walmart' },
      ],
      actions: [
        {
          op: 'set',
          field: 'notes',
          value: '',
          options: { template: 'Balance: {{balance}}' },
        },
      ],
    });

    const queries = countRunningBalanceQueries();
    const transaction = runRules({
      imported_payee: 'kroger',
      account,
      date: '2020-01-03',
      amount: 50,
    });

    expect(transaction.notes).toBeUndefined();
    expect(queries()).toBe(0);
  });

  test('rules that do not use the balance still apply normally', async () => {
    loadRules();
    const account = db.insertAccount({ name: 'bank' });
    db.insertTransaction({
      account,
      date: '2020-01-01',
      amount: 1000,
    });

    insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [
        { op: 'contains', field: 'imported_payee', value: 'kroger' },
      ],
      actions: [{ op: 'set', field: 'notes', value: 'plain' }],
    });

    const queries = countRunningBalanceQueries();
    const transaction = runRules({
      imported_payee: 'kroger',
      account,
      date: '2020-01-03',
      amount: 50,
    });

    expect(transaction.notes).toBe('plain');
    expect(transaction).not.toHaveProperty('balance');
    expect(queries()).toBe(0);
  });
});
