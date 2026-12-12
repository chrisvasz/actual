import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { computeSpending, NO_PAYEE_ID, UNCATEGORIZED_ID } from './spending';

const categoryGroups: CategoryGroupEntity[] = [
  {
    id: 'bills',
    name: 'Bills',
    categories: [
      { id: 'rent', name: 'Rent', group: 'bills' },
      { id: 'food', name: 'Food', group: 'bills' },
    ],
  },
  {
    id: 'savings',
    name: 'Savings',
    categories: [{ id: 'invest', name: 'Invest', group: 'savings' }],
  },
  {
    id: 'income',
    name: 'Income',
    is_income: true,
    categories: [
      { id: 'salary', name: 'Salary', group: 'income', is_income: true },
    ],
  },
];

const payeeNames = new Map([
  ['landlord', 'Landlord'],
  ['market', 'Market'],
  ['deli', 'Deli'],
  ['broker', 'Broker'],
  ['boss', 'Boss'],
]);

describe('computeSpending', () => {
  it('breaks spending down by category and by payee', () => {
    const data = computeSpending({
      sums: [
        { category: 'rent', payee: 'landlord', amount: -1200 },
        { category: 'food', payee: 'market', amount: -300 },
        { category: 'food', payee: 'deli', amount: -100 },
        { category: 'rent', payee: 'market', amount: -400 },
      ],
      categoryGroups,
      excludedGroups: new Set(),
      payeeNames,
    });

    expect(data.byCategory.total).toBe(2000);
    expect(data.byCategory.groups).toEqual([
      {
        id: 'rent',
        name: 'Rent',
        amount: 1600,
        share: 0.8,
        children: [
          { id: 'landlord', name: 'Landlord', amount: 1200, share: 0.75 },
          { id: 'market', name: 'Market', amount: 400, share: 0.25 },
        ],
      },
      {
        id: 'food',
        name: 'Food',
        amount: 400,
        share: 0.2,
        children: [
          { id: 'market', name: 'Market', amount: 300, share: 0.75 },
          { id: 'deli', name: 'Deli', amount: 100, share: 0.25 },
        ],
      },
    ]);

    expect(data.byPayee.total).toBe(2000);
    expect(data.byPayee.groups.map(g => [g.id, g.amount])).toEqual([
      ['landlord', 1200],
      ['market', 700],
      ['deli', 100],
    ]);
    expect(data.byPayee.groups[1].children.map(c => c.id)).toEqual([
      'rent',
      'food',
    ]);
  });

  it('leaves out income and excluded groups', () => {
    const data = computeSpending({
      sums: [
        { category: 'rent', payee: 'landlord', amount: -1000 },
        { category: 'invest', payee: 'broker', amount: -500 },
        { category: 'salary', payee: 'boss', amount: 4000 },
      ],
      categoryGroups,
      excludedGroups: new Set(['savings']),
      payeeNames,
    });

    expect(data.byCategory.groups.map(g => g.id)).toEqual(['rent']);
    expect(data.byPayee.groups.map(g => g.id)).toEqual(['landlord']);
  });

  it('nets refunds and drops what refunds outweigh', () => {
    const data = computeSpending({
      sums: [
        { category: 'rent', payee: 'landlord', amount: -1000 },
        { category: 'food', payee: 'market', amount: -50 },
        { category: 'food', payee: 'deli', amount: 80 },
      ],
      categoryGroups,
      excludedGroups: new Set(),
      payeeNames,
    });

    expect(data.byCategory.total).toBe(1000);
    expect(data.byCategory.groups.map(g => g.id)).toEqual(['rent']);
    expect(data.byPayee.groups.map(g => [g.id, g.amount])).toEqual([
      ['landlord', 1000],
      ['market', 50],
    ]);
  });

  it('names uncategorized spending and missing payees', () => {
    const data = computeSpending({
      sums: [{ category: null, payee: null, amount: -25 }],
      categoryGroups,
      excludedGroups: new Set(),
      payeeNames,
    });

    expect(data.byCategory.groups[0]).toMatchObject({
      id: UNCATEGORIZED_ID,
      name: 'Uncategorized',
      children: [{ id: NO_PAYEE_ID, name: 'No payee' }],
    });
  });

  it('has nothing to show without spending', () => {
    const data = computeSpending({
      sums: [],
      categoryGroups,
      excludedGroups: new Set(),
      payeeNames,
    });
    expect(data.byCategory).toEqual({ total: 0, groups: [] });
  });
});
