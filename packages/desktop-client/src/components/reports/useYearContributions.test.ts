import type { QueryState } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { initLiveReads } from '#mocks/live-reads';

import { useFeesByAccount, useMatchBetween } from './useYearContributions';

let rows: unknown[];
let filters: Array<Record<string, unknown>>;

beforeEach(() => {
  rows = [];
  filters = [];
  initLiveReads((query: QueryState) => {
    filters.push(Object.assign({}, ...(query.filterExpressions as object[])));
    return { data: rows, dependencies: ['transactions'] };
  });
});

const k401 = {
  id: 'k',
  kind: '401k',
  match_payee: 'employer',
  fee_payee: 'vanguard',
} as AccountEntity;
const brokerage = {
  id: 'b',
  kind: 'investment',
  match_payee: null,
  fee_payee: 'schwab',
} as AccountEntity;
const plain = { id: 'p', kind: null, fee_payee: null } as AccountEntity;

describe('useFeesByAccount', () => {
  it("nets each account's fees against refunds from its own fee payee", () => {
    rows = [
      { account: 'k', payee: 'vanguard', amount: -3_000 },
      { account: 'k', payee: 'vanguard', amount: 500 },
      // Another account's fee payee doesn't count here
      { account: 'k', payee: 'schwab', amount: -9_000 },
      { account: 'b', payee: 'schwab', amount: -1_200 },
    ];
    const { result } = renderHook(() =>
      useFeesByAccount([k401, brokerage, plain], '2026-01-01', '2026-12-31'),
    );
    expect(result.current).toEqual(
      new Map([
        ['k', 2_500],
        ['b', 1_200],
      ]),
    );
  });

  it('never reports negative fees when refunds outweigh them', () => {
    rows = [{ account: 'b', payee: 'schwab', amount: 800 }];
    const { result } = renderHook(() =>
      useFeesByAccount([brokerage], '2026-01-01', '2026-12-31'),
    );
    expect(result.current.get('b')).toBe(0);
  });

  it('matches nothing without any fee payee', () => {
    renderHook(() => useFeesByAccount([plain], '2026-01-01', '2026-12-31'));
    expect(filters[0]).toMatchObject({
      account: { $oneof: ['__none__'] },
      payee: { $oneof: ['__none__'] },
    });
  });
});

describe('useMatchBetween', () => {
  it("sums a 401(k)'s match payee deposits", () => {
    rows = [{ amount: 75_000 }];
    const { result } = renderHook(() =>
      useMatchBetween(k401, '2026-01-01', '2026-12-31'),
    );
    expect(result.current).toBe(75_000);
    expect(filters[0]).toMatchObject({
      account: 'k',
      payee: 'employer',
      amount: { $gt: 0 },
    });
  });

  it('is 0 without a match payee or outside a 401(k)', () => {
    rows = [{ amount: 75_000 }];
    expect(
      renderHook(() =>
        useMatchBetween(
          { ...k401, match_payee: null },
          '2026-01-01',
          '2026-12-31',
        ),
      ).result.current,
    ).toBe(0);
    expect(
      renderHook(() =>
        useMatchBetween({ ...k401, kind: 'hsa' }, '2026-01-01', '2026-12-31'),
      ).result.current,
    ).toBe(0);
  });
});
