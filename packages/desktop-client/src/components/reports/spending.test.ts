import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import {
  computeSpending,
  excludedCategories,
  toggleExcluded,
} from './spending';
import { NO_PAYEE_ID, PAYCHECK_ID, UNCATEGORIZED_ID } from './spendingFlows';
import type { FlowLine } from './spendingFlows';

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

const months = ['2026-01', '2026-02'];

function line(
  category: string,
  payee: string,
  amount: number,
  month = '2026-01',
): FlowLine {
  return { category, payee, month, amount };
}

describe('computeSpending', () => {
  it('breaks spending down by category and by payee, month by month', () => {
    const data = computeSpending({
      months,
      lines: [
        line('rent', 'landlord', 600),
        line('rent', 'landlord', 600, '2026-02'),
        line('food', 'market', 300),
        line('food', 'deli', 100, '2026-02'),
        line('rent', 'market', 400),
      ],
      categoryGroups,
      payeeNames,
    });

    expect(data.byCategory.total).toBe(2000);
    expect(data.byCategory.groups).toEqual([
      {
        id: 'rent',
        name: 'Rent',
        amount: 1600,
        share: 0.8,
        history: [1000, 600],
        children: [
          {
            id: 'landlord',
            name: 'Landlord',
            amount: 1200,
            share: 0.75,
            history: [600, 600],
          },
          {
            id: 'market',
            name: 'Market',
            amount: 400,
            share: 0.25,
            history: [400, 0],
          },
        ],
      },
      {
        id: 'food',
        name: 'Food',
        amount: 400,
        share: 0.2,
        history: [300, 100],
        children: [
          {
            id: 'market',
            name: 'Market',
            amount: 300,
            share: 0.75,
            history: [300, 0],
          },
          {
            id: 'deli',
            name: 'Deli',
            amount: 100,
            share: 0.25,
            history: [0, 100],
          },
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

  it('leaves out months outside the range', () => {
    const data = computeSpending({
      months,
      lines: [
        line('rent', 'landlord', 1000),
        line('rent', 'landlord', 9, '2025-12'),
      ],
      categoryGroups,
      payeeNames,
    });

    expect(data.byCategory.total).toBe(1000);
  });

  it('nets refunds into the total and lists what they outweigh last', () => {
    const data = computeSpending({
      months,
      lines: [
        line('rent', 'landlord', 1000),
        line('food', 'market', 50),
        line('food', 'deli', -80),
      ],
      categoryGroups,
      payeeNames,
    });

    expect(data.byCategory.total).toBe(970);
    expect(data.byCategory.groups.map(g => [g.id, g.amount])).toEqual([
      ['rent', 1000],
      ['food', -30],
    ]);
    expect(data.byPayee.total).toBe(970);
    expect(data.byPayee.groups.map(g => [g.id, g.amount])).toEqual([
      ['landlord', 1000],
      ['market', 50],
      ['deli', -80],
    ]);
  });

  it('shares what was spent among the rows that spent', () => {
    const data = computeSpending({
      months,
      lines: [
        line('rent', 'landlord', 100),
        line('food', 'market', 100),
        line('food', 'deli', -150),
      ],
      categoryGroups,
      payeeNames,
    });

    expect(data.byPayee.groups.map(g => [g.id, g.share])).toEqual([
      ['landlord', 0.5],
      ['market', 0.5],
      ['deli', 0],
    ]);
  });

  it('keeps rows that netted to nothing in the monthly totals', () => {
    const data = computeSpending({
      months,
      lines: [
        line('rent', 'landlord', 1000),
        line('food', 'market', 500),
        line('food', 'market', -500, '2026-02'),
      ],
      categoryGroups,
      payeeNames,
    });

    expect(data.byPayee.groups.map(g => g.id)).toEqual(['landlord']);
    expect(data.byPayee.history).toEqual([1500, -500]);
    expect(data.byPayee.total).toBe(1000);
  });

  it('names uncategorized spending, paycheck deductions and missing payees', () => {
    const data = computeSpending({
      months,
      lines: [
        line(UNCATEGORIZED_ID, NO_PAYEE_ID, 25),
        line(PAYCHECK_ID, 'insurer', 150),
      ],
      categoryGroups,
      payeeNames: new Map([['insurer', 'Insurer']]),
    });

    expect(data.byCategory.groups).toMatchObject([
      { id: PAYCHECK_ID, name: 'Paycheck deductions' },
      {
        id: UNCATEGORIZED_ID,
        name: 'Uncategorized',
        children: [{ id: NO_PAYEE_ID, name: 'No payee' }],
      },
    ]);
  });

  it('has nothing to show without spending', () => {
    const data = computeSpending({
      months,
      lines: [],
      categoryGroups,
      payeeNames,
    });
    expect(data.byCategory).toEqual({ total: 0, history: [0, 0], groups: [] });
  });
});

describe('excludedCategories', () => {
  it('leaves out picked categories and every category of a picked group', () => {
    expect(
      excludedCategories(categoryGroups, new Set(['bills', 'invest'])),
    ).toEqual(new Set(['rent', 'food', 'invest']));
  });
});

describe('toggleExcluded', () => {
  it('picks a group in place of its categories', () => {
    expect(toggleExcluded(categoryGroups, new Set(['rent']), 'bills')).toEqual([
      'bills',
    ]);
  });

  it('unpicks a group', () => {
    expect(toggleExcluded(categoryGroups, new Set(['bills']), 'bills')).toEqual(
      [],
    );
  });

  it('toggles a category on its own', () => {
    expect(toggleExcluded(categoryGroups, new Set(), 'rent')).toEqual(['rent']);
    expect(toggleExcluded(categoryGroups, new Set(['rent']), 'rent')).toEqual(
      [],
    );
  });

  it("keeps a picked group's other categories when one is unpicked", () => {
    expect(toggleExcluded(categoryGroups, new Set(['bills']), 'rent')).toEqual([
      'food',
    ]);
  });
});
