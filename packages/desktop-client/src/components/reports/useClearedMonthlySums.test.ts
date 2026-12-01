import type { QueryState } from '@actual-app/core/shared/query';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { initLiveReads } from '#mocks/live-reads';

import { useClearedMonthlySums } from './useClearedMonthlySums';

let filters: Array<Record<string, unknown>>;

beforeEach(() => {
  filters = [];
  initLiveReads((query: QueryState) => {
    filters.push(Object.assign({}, ...(query.filterExpressions as object[])));
    return {
      data: [
        { account: 'mortgage', month: '2026-01', amount: -30_000_000 },
        { account: 'car', month: '2026-01', amount: -2_000_000 },
        { account: 'mortgage', month: '2026-02', amount: 150_000 },
      ],
      dependencies: ['transactions'],
    };
  });
});

describe('useClearedMonthlySums', () => {
  it("groups each account's monthly sums under its id", () => {
    const { result } = renderHook(() => useClearedMonthlySums());
    expect(result.current).toEqual(
      new Map([
        [
          'mortgage',
          [
            { month: '2026-01', amount: -30_000_000 },
            { month: '2026-02', amount: 150_000 },
          ],
        ],
        ['car', [{ month: '2026-01', amount: -2_000_000 }]],
      ]),
    );
  });

  it('reads cleared transactions only, with no cutoff date', () => {
    renderHook(() => useClearedMonthlySums('mortgage'));
    expect(filters[0]).toEqual({ cleared: true, account: 'mortgage' });
  });
});
