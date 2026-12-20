import { q } from '@actual-app/core/shared/query';
import { describe, expect, it } from 'vitest';

import {
  conditionForBreakdownRow,
  makeBreakdownQuery,
  rankBreakdown,
} from './breakdownQuery';

describe('makeBreakdownQuery', () => {
  const rowsQuery = q('transactions')
    .filter({ account: 'checking' })
    .options({ splits: 'grouped' })
    .orderBy({ date: 'desc' })
    .select('*');

  it('sums the filtered rows per payee, counting split parts on their own', () => {
    const state = makeBreakdownQuery(rowsQuery, 'payee').serialize();
    expect(state.filterExpressions).toEqual([{ account: 'checking' }]);
    expect(state.tableOptions).toEqual({ splits: 'inline' });
    expect(state.orderExpressions).toEqual([]);
    expect(state.groupExpressions).toEqual(['payee']);
    expect(state.selectExpressions).toEqual([
      { key: 'payee' },
      { total: { $sum: '$amount' } },
      { count: { $count: '$id' } },
    ]);
  });

  it('groups by month of the date', () => {
    const state = makeBreakdownQuery(rowsQuery, 'month').serialize();
    expect(state.groupExpressions).toEqual([{ $month: '$date' }]);
  });
});

describe('rankBreakdown', () => {
  const rows = [
    { key: 'a', total: -500, count: 2 },
    { key: 'b', total: 2000, count: 1 },
    { key: null, total: -9000, count: 4 },
    { key: 'c', total: -500, count: 1 },
  ];

  it('ranks payees by the size of their total', () => {
    expect(rankBreakdown(rows, 'payee').map(r => r.key)).toEqual([
      null,
      'b',
      'a',
      'c',
    ]);
  });

  it('puts months newest first', () => {
    const months = [
      { key: '2026-10', total: -1, count: 1 },
      { key: '2026-12', total: -1, count: 1 },
      { key: '2026-11', total: -9, count: 1 },
    ];
    expect(rankBreakdown(months, 'month').map(r => r.key)).toEqual([
      '2026-12',
      '2026-11',
      '2026-10',
    ]);
  });
});

describe('conditionForBreakdownRow', () => {
  it('filters to a payee', () => {
    expect(conditionForBreakdownRow('payee', 'p1')).toEqual({
      field: 'payee',
      op: 'is',
      value: 'p1',
      type: 'id',
    });
  });

  it('filters to a month', () => {
    expect(conditionForBreakdownRow('month', '2026-11')).toEqual({
      field: 'date',
      op: 'is',
      value: '2026-11',
      options: { month: true },
      type: 'date',
    });
  });

  it('has no filter for transactions without a payee or category', () => {
    expect(conditionForBreakdownRow('category', null)).toBeNull();
  });
});
