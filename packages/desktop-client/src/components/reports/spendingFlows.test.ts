import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { computeExpenses } from './expenses';
import { computeIncomeSplit } from './incomeSplit';
import { computeSpending } from './spending';
import {
  classifyFlows,
  NO_PAYEE_ID,
  PAYCHECK_ID,
  toMonthlyCategorySums,
  UNCATEGORIZED_ID,
} from './spendingFlows';
import type { FlowSum } from './spendingFlows';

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
    id: 'giving',
    name: 'Giving',
    categories: [{ id: 'church', name: 'Church', group: 'giving' }],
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

const givingGroups = new Set(['giving']);

function sum(
  category: string | null,
  month: string,
  amount: number,
  payee: string | null = 'store',
): FlowSum {
  return { category, payee, month, amount };
}

describe('classifyFlows', () => {
  it('splits each month into income, giving, spending and saving', () => {
    const flows = classifyFlows({
      sums: [
        sum('salary', '2026-01', 10000, 'boss'),
        sum('rent', '2026-01', -5000),
        sum('church', '2026-01', -1000),
        sum(null, '2026-01', -500),
        sum('rent', '2026-02', -12000),
      ],
      categoryGroups,
      givingGroups,
    });

    expect(flows.byMonth.get('2026-01')).toEqual({
      income: 10000,
      taxes: 0,
      giving: 1000,
      spending: 5500,
      saving: 3500,
    });
    expect(flows.byMonth.get('2026-02')).toMatchObject({
      spending: 12000,
      saving: -12000,
    });
    expect(flows.giving).toEqual([
      { category: 'church', payee: 'store', month: '2026-01', amount: 1000 },
    ]);
  });

  it('counts uncategorized money and deleted categories as uncategorized spending', () => {
    const flows = classifyFlows({
      sums: [sum(null, '2026-01', -500, null), sum('gone', '2026-01', -50)],
      categoryGroups,
      givingGroups,
    });

    expect(flows.spending).toEqual([
      {
        category: UNCATEGORIZED_ID,
        payee: NO_PAYEE_ID,
        month: '2026-01',
        amount: 500,
      },
      {
        category: UNCATEGORIZED_ID,
        payee: 'store',
        month: '2026-01',
        amount: 50,
      },
    ]);
  });

  it('counts gross pay, taxes net of refunds and paycheck deductions', () => {
    const flows = classifyFlows({
      sums: [sum('rent', '2026-01', -2000)],
      taxes: [
        { month: '2026-01', amount: -1200 },
        // A refund
        { month: '2026-04', amount: 300 },
      ],
      paycheckIn: [{ month: '2026-01', amount: 5000 }],
      paycheckOut: [{ payee: 'insurer', month: '2026-01', amount: -150 }],
      categoryGroups,
      givingGroups,
    });

    expect(flows.byMonth.get('2026-01')).toEqual({
      income: 5000,
      taxes: 1200,
      giving: 0,
      spending: 2150,
      saving: 1650,
    });
    expect(flows.byMonth.get('2026-04')).toMatchObject({
      taxes: -300,
      saving: 300,
    });
    expect(flows.spending).toContainEqual({
      category: PAYCHECK_ID,
      payee: 'insurer',
      month: '2026-01',
      amount: 150,
    });
  });

  it('gives every report the same spending', () => {
    const months = ['2026-01', '2026-02'];
    const flows = classifyFlows({
      sums: [
        sum('salary', '2026-01', 10000, 'boss'),
        sum('rent', '2026-01', -2000, 'landlord'),
        sum('food', '2026-01', -300),
        // A refund that outweighs its payee's spending
        sum('food', '2026-02', 120, 'deli'),
        sum('food', '2026-02', -40),
        sum('church', '2026-02', -500),
        sum(null, '2026-02', -60, null),
        sum('gone', '2026-02', -25),
      ],
      paycheckOut: [{ payee: 'insurer', month: '2026-02', amount: -150 }],
      categoryGroups,
      givingGroups,
    });

    const split = computeIncomeSplit({ months, flows });
    const spending = computeSpending({
      months,
      lines: flows.spending,
      categoryGroups,
      payeeNames: new Map(),
    });
    const expenses = computeExpenses({
      months,
      sums: toMonthlyCategorySums(flows.spending),
      budgets: [],
      categoryGroups: categoryGroups.filter(g => !givingGroups.has(g.id)),
      excludedGroups: new Set(),
    });

    expect(split.total.spending).toBe(2455);
    expect(spending.byCategory.total).toBe(2455);
    expect(spending.byPayee.total).toBe(2455);
    expect(expenses.total.history.reduce((a, b) => a + b)).toBe(2455);
  });
});

describe('toMonthlyCategorySums', () => {
  it('sums lines by category and month as money going out', () => {
    expect(
      toMonthlyCategorySums([
        { category: 'rent', payee: 'a', month: '2026-01', amount: 100 },
        { category: 'rent', payee: 'b', month: '2026-01', amount: 50 },
        { category: 'rent', payee: 'a', month: '2026-02', amount: 10 },
      ]),
    ).toEqual([
      { category: 'rent', month: '2026-01', amount: -150 },
      { category: 'rent', month: '2026-02', amount: -10 },
    ]);
  });
});
