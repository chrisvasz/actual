import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { computeIncomeSplit, shareOf } from './incomeSplit';

const categoryGroups: CategoryGroupEntity[] = [
  {
    id: 'bills',
    name: 'Bills',
    categories: [{ id: 'rent', name: 'Rent', group: 'bills' }],
  },
  {
    id: 'giving',
    name: 'Giving',
    categories: [{ id: 'church', name: 'Church', group: 'giving' }],
  },
  {
    id: 'savings',
    name: 'Savings',
    categories: [{ id: 'ira', name: 'IRA', group: 'savings' }],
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

const groups = {
  categoryGroups,
  givingGroups: new Set(['giving']),
};

describe('computeIncomeSplit', () => {
  it('splits income into giving, spending and what is left as saving', () => {
    const split = computeIncomeSplit({
      ...groups,
      months: ['2026-01', '2026-02'],
      sums: [
        { category: 'salary', month: '2026-01', amount: 10000 },
        { category: 'rent', month: '2026-01', amount: -5000 },
        { category: 'church', month: '2026-01', amount: -1000 },
        { category: null, month: '2026-01', amount: -500 },
        { category: 'salary', month: '2026-02', amount: 10000 },
        { category: 'rent', month: '2026-02', amount: -12000 },
        // Outside the range
        { category: 'salary', month: '2025-12', amount: 99999 },
      ],
    });

    expect(split.periods[0]).toMatchObject({
      start: '2026-01',
      label: 'Jan',
      income: 10000,
      giving: 1000,
      spending: 5500,
      saving: 3500,
    });
    expect(split.periods[1]).toMatchObject({ spending: 12000, saving: -2000 });
    expect(split.total).toEqual({
      income: 20000,
      taxes: 0,
      giving: 1000,
      spending: 17500,
      saving: 1500,
    });
    const row = split.periods[0];
    const shares = (['giving', 'saving', 'spending', 'taxes'] as const).map(
      part => shareOf(row, part) ?? 0,
    );
    expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it('counts money moved out through a category as spending', () => {
    // Moves to saving accounts are left out of the sums, so whatever is left
    // in them went somewhere else
    const split = computeIncomeSplit({
      ...groups,
      months: ['2026-01'],
      sums: [
        { category: 'salary', month: '2026-01', amount: 10000 },
        { category: 'ira', month: '2026-01', amount: -2000 },
      ],
    });
    expect(split.total).toMatchObject({ spending: 2000, saving: 8000 });
  });

  it('counts gross pay from paychecks and taxes net of refunds', () => {
    const split = computeIncomeSplit({
      ...groups,
      months: ['2026-01', '2026-04'],
      // Take-home pay is left out of these, counted from the paycheck
      sums: [{ category: 'rent', month: '2026-01', amount: -2000 }],
      taxes: [
        { month: '2026-01', amount: -1200 },
        // A refund
        { month: '2026-04', amount: 300 },
      ],
      paycheck: [
        // Gross pay and a health premium
        { month: '2026-01', amount: 5000 },
        { month: '2026-01', amount: -150 },
      ],
    });

    expect(split.periods[0]).toMatchObject({
      income: 5000,
      taxes: 1200,
      spending: 2150,
      saving: 1650,
    });
    expect(split.periods[1]).toMatchObject({
      income: 0,
      taxes: -300,
      saving: 300,
    });
    expect(shareOf(split.periods[0], 'taxes')).toBeCloseTo(0.24);
  });

  it('breaks spending down by group, category and source', () => {
    const split = computeIncomeSplit({
      categoryGroups: [
        ...categoryGroups,
        {
          id: 'food',
          name: 'Food',
          categories: [
            { id: 'groceries', name: 'Groceries', group: 'food' },
            { id: 'dining', name: 'Dining', group: 'food' },
            { id: 'snacks', name: 'Snacks', group: 'food' },
          ],
        },
      ],
      givingGroups: new Set(['giving']),
      months: ['2026-01', '2026-02'],
      sums: [
        { category: 'salary', month: '2026-01', amount: 10000 },
        { category: 'rent', month: '2026-01', amount: -2000 },
        { category: 'rent', month: '2026-02', amount: -2000 },
        { category: 'groceries', month: '2026-01', amount: -600 },
        { category: 'dining', month: '2026-02', amount: -300 },
        // A refund
        { category: 'dining', month: '2026-02', amount: 100 },
        { category: 'church', month: '2026-01', amount: -500 },
        { category: null, month: '2026-02', amount: -400 },
        // A deleted category
        { category: 'gone', month: '2026-01', amount: -50 },
        // Outside the range
        { category: 'rent', month: '2025-12', amount: -9999 },
      ],
      paycheck: [
        { month: '2026-01', amount: 5000 },
        { month: '2026-01', amount: -150 },
        { month: '2026-02', amount: -150 },
      ],
    });

    expect(split.spendingSources).toEqual([
      {
        id: 'bills',
        name: 'Bills',
        amount: 4000,
        history: [2000, 2000],
        categories: [
          { id: 'rent', name: 'Rent', amount: 4000, history: [2000, 2000] },
        ],
      },
      {
        id: 'food',
        name: 'Food',
        amount: 800,
        history: [600, 200],
        categories: [
          {
            id: 'groceries',
            name: 'Groceries',
            amount: 600,
            history: [600, 0],
          },
          { id: 'dining', name: 'Dining', amount: 200, history: [0, 200] },
        ],
      },
      {
        id: 'uncategorized',
        name: 'Uncategorized',
        amount: 450,
        history: [50, 400],
        categories: [],
      },
      {
        id: 'paycheck',
        name: 'Paycheck deductions',
        amount: 300,
        history: [150, 150],
        categories: [],
      },
    ]);
    const total = split.spendingSources.reduce((a, b) => a + b.amount, 0);
    expect(total).toBe(split.total.spending);
  });

  it('splits by year past two years', () => {
    const months = monthUtils.rangeInclusive('2023-07', '2026-06');
    const split = computeIncomeSplit({ ...groups, months, sums: [] });
    expect(split.periods.map(p => [p.label, p.months.length])).toEqual([
      ['2023', 6],
      ['2024', 12],
      ['2025', 12],
      ['2026', 6],
    ]);
  });

  it('has no share without income', () => {
    expect(
      shareOf(
        { income: 0, taxes: 0, giving: 0, spending: 100, saving: -100 },
        'saving',
      ),
    ).toBeNull();
  });
});
