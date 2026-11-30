import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { computeIncomeSplit, guessSplitGroups, shareOf } from './incomeSplit';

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
  savingGroups: new Set(['savings']),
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
        { category: 'ira', month: '2026-01', amount: -2000 },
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
      giving: 1000,
      spending: 17500,
      saving: 1500,
    });
    const row = split.periods[0];
    const shares = (['giving', 'spending', 'saving'] as const).map(
      part => shareOf(row, part) ?? 0,
    );
    expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it('counts a saving group as spending when it is not picked', () => {
    const split = computeIncomeSplit({
      ...groups,
      savingGroups: new Set(),
      months: ['2026-01'],
      sums: [
        { category: 'salary', month: '2026-01', amount: 10000 },
        { category: 'ira', month: '2026-01', amount: -2000 },
      ],
    });
    expect(split.total).toMatchObject({ spending: 2000, saving: 8000 });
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
      shareOf({ income: 0, giving: 0, spending: 100, saving: -100 }, 'saving'),
    ).toBeNull();
  });
});

describe('guessSplitGroups', () => {
  it('picks groups by name', () => {
    expect(guessSplitGroups(categoryGroups)).toEqual({
      giving: ['giving'],
      saving: ['savings'],
    });
  });
});
