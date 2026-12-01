import * as monthUtils from '@actual-app/core/shared/months';
import type { QueryState } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { initLiveReads } from '#mocks/live-reads';

import { feeWindowStart } from './fees';
import { useBalanceProjections } from './useBalanceProjections';

const account = {
  id: 'k',
  kind: '401k',
  contribution_limit: 2_450_000,
  planned_contribution: null,
  employer_match: null,
  match_payee: 'employer',
  fee_payee: null,
  fee_rate: null,
  expected_return: 5,
  target_year: 2030,
} as AccountEntity;

type Filter = Record<string, unknown>;

let queries: Filter[];

/** Every filter of `query` merged into one object */
function filterOf(query: QueryState): Filter {
  return Object.assign({}, ...(query.filterExpressions as Filter[]));
}

beforeEach(() => {
  queries = [];
  initLiveReads(query => {
    const filter = filterOf(query);
    queries.push(filter);
    // The match payee's deposits, then the balance a year ago, then today's
    const amount =
      filter.payee === 'employer'
        ? 600_000
        : (filter.date as Filter | undefined)?.$lt
          ? 1_000_000
          : 5_000_000;
    return { data: [{ amount }], dependencies: ['transactions'] };
  });
});

describe('useBalanceProjections', () => {
  const today = monthUtils.currentDay();

  it('measures the match over the 365 days ending today, like the fees', () => {
    const { result } = renderHook(() => useBalanceProjections(account));

    const matchQuery = queries.find(filter => filter.payee === 'employer');
    expect(matchQuery?.date).toEqual({
      $gte: feeWindowStart(today),
      $lte: today,
    });
    expect(result.current.recentMatch).toBe(600_000);
    expect(result.current.yearlyMatch).toBe(600_000);
  });

  it("stops today's balance at the end of this month, as Net Worth does", () => {
    const { result } = renderHook(() => useBalanceProjections(account));

    const balanceQuery = queries.find(
      filter =>
        filter.payee === undefined && !(filter.date as Filter | undefined)?.$lt,
    );
    expect(balanceQuery?.date).toEqual({
      $lte: monthUtils.lastDayOfMonth(monthUtils.currentMonth()),
    });
    expect(result.current.balance).toBe(5_000_000);
  });

  it('plans no contribution when 0 is set, instead of the limit', () => {
    const { result } = renderHook(() =>
      useBalanceProjections({ ...account, planned_contribution: 0 }),
    );
    expect(result.current.yearlyContribution).toBe(0);
  });

  it('follows the limit until a contribution is planned', () => {
    const { result } = renderHook(() => useBalanceProjections(account));
    expect(result.current.yearlyContribution).toBe(2_450_000);
  });

  it('projects at a 0% return, which is set rather than missing', () => {
    const { result } = renderHook(() =>
      useBalanceProjections({ ...account, expected_return: 0 }),
    );
    expect(result.current.withContributions).not.toBeNull();
  });
});
