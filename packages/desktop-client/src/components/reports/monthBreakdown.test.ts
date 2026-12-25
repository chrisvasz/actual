import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { computeExpenses } from './expenses';
import { computeMonthBreakdown } from './monthBreakdown';
import {
  NO_PAYEE_ID,
  toMonthlyCategorySums,
  UNCATEGORIZED_ID,
} from './spendingFlows';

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
];
const payeeNames = new Map([
  ['landlord', 'Landlord'],
  ['utility', 'Utility'],
  ['shop', 'Shop'],
]);

function line(category: string, payee: string, month: string, amount: number) {
  return { category, payee, month, amount };
}

const lines = [
  line('rent', 'landlord', '2026-01', 1000),
  line('rent', 'landlord', '2026-02', 1000),
  line('power', 'utility', '2026-01', 200),
  line('games', 'shop', '2026-02', 2000),
  line('games', NO_PAYEE_ID, '2026-02', 100),
  line('deleted', 'shop', '2026-02', 30),
  line('rent', 'landlord', '2026-03', 500),
];

function breakdown(month: string, excludedGroups: string[] = []) {
  return computeMonthBreakdown({
    data: computeExpenses({
      months: ['2026-01', '2026-02'],
      partialMonth: '2026-03',
      sums: toMonthlyCategorySums(lines),
      budgets: [],
      categoryGroups,
      excludedGroups: new Set(excludedGroups),
    }),
    lines,
    month,
    payeeNames,
  });
}

describe('computeMonthBreakdown', () => {
  it('breaks a month down by group, category and payee, largest first', () => {
    const [fun, bills, uncategorized] = breakdown('2026-02');

    expect(fun).toMatchObject({ name: 'Fun', spent: 2100, average: 1050 });
    expect(fun.children[0].children).toMatchObject([
      {
        name: 'Shop',
        spent: 2000,
        average: 1000,
        target: { group: 'fun', category: 'games', payee: 'shop' },
      },
      { name: 'No payee', spent: 100, average: 50 },
    ]);
    expect(bills).toMatchObject({ name: 'Bills', spent: 1000, average: 1100 });
    expect(uncategorized).toMatchObject({
      name: 'Uncategorized',
      spent: 30,
      target: { category: UNCATEGORIZED_ID, payee: null },
      children: [{ name: 'Shop', spent: 30, children: [] }],
    });
  });

  it('keeps categories that usually have spending, without payees', () => {
    const bills = breakdown('2026-02').find(row => row.name === 'Bills');
    expect(bills?.children).toMatchObject([
      { name: 'Rent', spent: 1000 },
      { name: 'Power', spent: 0, average: 100, children: [] },
    ]);
  });

  it('reads the month so far, which stays out of the averages', () => {
    const [bills] = breakdown('2026-03');
    expect(bills).toMatchObject({ name: 'Bills', spent: 500, average: 1100 });
    expect(bills.children[0].children).toMatchObject([
      { name: 'Landlord', spent: 500, average: 1000 },
    ]);
  });

  it('leaves out groups that are not counted', () => {
    expect(breakdown('2026-02', ['fun']).map(row => row.name)).toEqual([
      'Bills',
      'Uncategorized',
    ]);
  });
});
