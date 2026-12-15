import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import {
  computeExpenses,
  computeRunway,
  countedMonths,
  DEBT_PAYMENTS_ID,
  PAYCHECK_ID,
  previousMonths,
  TAXES_ID,
  UNCATEGORIZED_ID,
} from './expenses';

const categoryGroups: CategoryGroupEntity[] = [
  {
    id: 'bills',
    name: 'Bills',
    categories: [
      { id: 'rent', name: 'Rent', group: 'bills' },
      { id: 'power', name: 'Power', group: 'bills' },
    ],
  },
  {
    id: 'fun',
    name: 'Fun',
    categories: [{ id: 'games', name: 'Games', group: 'fun' }],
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

const months = ['2026-01', '2026-02', '2026-03'];

describe('computeExpenses', () => {
  it('averages spending by group and category, leaving out income', () => {
    const data = computeExpenses({
      months,
      sums: [
        { category: 'rent', month: '2026-01', amount: -1000 },
        { category: 'rent', month: '2026-02', amount: -1000 },
        { category: 'rent', month: '2026-03', amount: -1000 },
        { category: 'power', month: '2026-02', amount: -300 },
        { category: 'games', month: '2026-03', amount: -90 },
        { category: 'salary', month: '2026-01', amount: 5000 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(),
    });

    expect(data.total.history).toEqual([1000, 1300, 1090]);
    expect(data.total.average).toBe(1130);
    expect(data.total.median).toBe(1090);
    expect(data.groups.map(group => group.id)).toEqual(['bills', 'fun']);

    const [bills, fun] = data.groups;
    expect(bills).toMatchObject({ average: 1100, history: [1000, 1300, 1000] });
    expect(bills.share).toBeCloseTo(1100 / 1130);
    expect(bills.categories.map(c => [c.id, c.average])).toEqual([
      ['rent', 1000],
      ['power', 100],
    ]);
    expect(fun).toMatchObject({ average: 30 });
  });

  it('nets refunds against spending', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      sums: [
        { category: 'games', month: '2026-01', amount: -100 },
        { category: 'games', month: '2026-01', amount: 40 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(),
    });
    expect(data.total.average).toBe(60);
  });

  it('counts uncategorized and deleted-category spending as uncategorized', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      sums: [
        { category: null, month: '2026-01', amount: -50 },
        { category: 'deleted', month: '2026-01', amount: -25 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(),
    });
    expect(data.groups).toEqual([
      expect.objectContaining({
        id: UNCATEGORIZED_ID,
        average: 75,
        categories: [],
      }),
    ]);
  });

  it('gives each kind of cash outside a category a row of its own', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      sums: [
        { category: TAXES_ID, month: '2026-01', amount: -400 },
        { category: DEBT_PAYMENTS_ID, month: '2026-01', amount: -1500 },
        { category: 'rent', month: '2026-01', amount: -1000 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set([TAXES_ID]),
    });
    expect(data.groups.map(g => [g.id, g.name, g.isExcluded])).toEqual([
      [DEBT_PAYMENTS_ID, 'Debt payments', false],
      ['bills', 'Bills', false],
      [TAXES_ID, 'Taxes', true],
    ]);
    expect(data.total.average).toBe(2500);
  });

  it('gives paycheck deductions a row of their own', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      sums: [
        { category: PAYCHECK_ID, month: '2026-01', amount: -150 },
        { category: 'rent', month: '2026-01', amount: -1000 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(),
    });
    expect(data.groups.map(g => [g.id, g.name, g.average])).toEqual([
      ['bills', 'Bills', 1000],
      [PAYCHECK_ID, 'Paycheck deductions', 150],
    ]);
    expect(data.total.average).toBe(1150);
  });

  it('leaves excluded groups out of the total and lists them last', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      sums: [
        { category: 'rent', month: '2026-01', amount: -1000 },
        { category: 'games', month: '2026-01', amount: -100 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(['bills']),
    });
    expect(data.total.average).toBe(100);
    expect(data.groups.map(group => [group.id, group.isExcluded])).toEqual([
      ['fun', false],
      ['bills', true],
    ]);
    expect(data.groups[1].share).toBeNull();
  });

  it('averages budgeted amounts over the counted months', () => {
    const data = computeExpenses({
      months,
      sums: [{ category: 'rent', month: '2026-01', amount: -1000 }],
      budgets: [
        { category: 'rent', month: '2026-01', amount: 900 },
        { category: 'rent', month: '2026-02', amount: 900 },
        { category: 'rent', month: '2026-03', amount: 900 },
        // Outside the range
        { category: 'rent', month: '2026-04', amount: 5000 },
        { category: 'salary', month: '2026-01', amount: 100 },
      ],
      categoryGroups,
      excludedGroups: new Set(),
    });
    const [bills] = data.groups;
    expect(bills.budgeted).toBe(900);
    expect(bills.categories[0].budgeted).toBe(900);
    expect(data.total.budgeted).toBe(900);
  });

  it('has no budget for rows nothing was budgeted to', () => {
    const data = computeExpenses({
      months,
      sums: [{ category: 'games', month: '2026-01', amount: -30 }],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(),
    });
    expect(data.groups[0].budgeted).toBeNull();
    expect(data.total.budgeted).toBeNull();
  });

  it('reports the current month separately, without counting it', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      partialMonth: '2026-02',
      sums: [
        { category: 'games', month: '2026-01', amount: -100 },
        { category: 'games', month: '2026-02', amount: -40 },
        { category: 'rent', month: '2026-02', amount: -1000 },
      ],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(['bills']),
    });
    expect(data.total.average).toBe(100);
    expect(data.monthToDate).toEqual({ month: '2026-02', amount: 40 });
  });

  it('gives each row its month so far and budget by month', () => {
    const data = computeExpenses({
      months: ['2026-01'],
      partialMonth: '2026-02',
      sums: [
        { category: 'rent', month: '2026-01', amount: -1000 },
        { category: 'rent', month: '2026-02', amount: -500 },
        { category: 'power', month: '2026-02', amount: -80 },
      ],
      budgets: [
        { category: 'rent', month: '2026-01', amount: 1000 },
        { category: 'rent', month: '2026-02', amount: 1100 },
      ],
      categoryGroups,
      excludedGroups: new Set(),
    });
    const [bills] = data.groups;
    expect(bills).toMatchObject({
      history: [1000],
      monthToDate: 580,
      budgetHistory: [1000, 1100],
      // The current month's budget isn't averaged
      budgeted: 1000,
    });
    expect(bills.categories.find(c => c.id === 'power')).toMatchObject({
      history: [0],
      monthToDate: 80,
      budgetHistory: null,
    });
    expect(data.total.monthToDate).toBe(580);
  });

  it('averages to zero without counted months', () => {
    const data = computeExpenses({
      months: [],
      sums: [{ category: 'games', month: '2026-01', amount: -100 }],
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(),
    });
    expect(data.total).toMatchObject({ average: 0, median: 0 });
    expect(data.groups).toEqual([]);
  });
});

describe('countedMonths', () => {
  it('stops before the current month', () => {
    expect(countedMonths('2026-01', '2026-04', '2026-04', '2025-01')).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });

  it('starts at the first transaction', () => {
    expect(countedMonths('2026-01', '2026-04', '2026-05', '2026-03')).toEqual([
      '2026-03',
      '2026-04',
    ]);
  });

  it('is empty without complete months or transactions', () => {
    expect(countedMonths('2026-04', '2026-04', '2026-04', '2025-01')).toEqual(
      [],
    );
    expect(countedMonths('2026-01', '2026-03', '2026-04', null)).toEqual([]);
  });
});

describe('previousMonths', () => {
  it('is the equally long stretch just before', () => {
    expect(previousMonths(['2026-03', '2026-04'], '2025-01')).toEqual([
      '2026-01',
      '2026-02',
    ]);
  });

  it('is null when transactions do not cover it', () => {
    expect(previousMonths(['2026-03', '2026-04'], '2026-02')).toBeNull();
    expect(previousMonths([], '2026-01')).toBeNull();
  });
});

describe('computeRunway', () => {
  it('divides the cash by monthly spending', () => {
    expect(
      computeRunway({
        cash: 10000,
        average: 4000,
        median: 5000,
        currentMonth: '2026-11',
      }),
    ).toEqual({ months: 2.5, monthsAtMedian: 2, untilMonth: '2027-01' });
  });

  it('is zero without cash and unknown without spending', () => {
    expect(
      computeRunway({
        cash: -50,
        average: 100,
        median: 0,
        currentMonth: '2026-11',
      }),
    ).toEqual({ months: 0, monthsAtMedian: null, untilMonth: '2026-11' });
    expect(
      computeRunway({
        cash: 500,
        average: 0,
        median: 0,
        currentMonth: '2026-11',
      }),
    ).toEqual({ months: null, monthsAtMedian: null, untilMonth: null });
  });
});
