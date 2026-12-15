import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { computeIncomeSplit, shareOf } from './incomeSplit';
import { classifyFlows } from './spendingFlows';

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

const givingGroups = new Set(['giving']);

function flowsOf(sums: [string | null, string, number][]) {
  return classifyFlows({
    sums: sums.map(([category, month, amount]) => ({
      category,
      payee: null,
      month,
      amount,
    })),
    categoryGroups,
    givingGroups,
  });
}

describe('computeIncomeSplit', () => {
  it('sums the months of the range into periods and a total', () => {
    const split = computeIncomeSplit({
      months: ['2026-01', '2026-02'],
      flows: flowsOf([
        ['salary', '2026-01', 10000],
        ['rent', '2026-01', -5000],
        ['church', '2026-01', -1000],
        [null, '2026-01', -500],
        ['salary', '2026-02', 10000],
        ['rent', '2026-02', -12000],
        // Outside the range
        ['salary', '2025-12', 99999],
      ]),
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
      months: ['2026-01'],
      flows: flowsOf([
        ['salary', '2026-01', 10000],
        ['ira', '2026-01', -2000],
      ]),
    });
    expect(split.total).toMatchObject({ spending: 2000, saving: 8000 });
  });

  it('splits by year past two years', () => {
    const months = monthUtils.rangeInclusive('2023-07', '2026-06');
    const split = computeIncomeSplit({ months, flows: flowsOf([]) });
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
