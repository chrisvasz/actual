import type { QueryState } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { initLiveReads } from '#mocks/live-reads';

import { useMatchBetween } from './useYearContributions';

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
