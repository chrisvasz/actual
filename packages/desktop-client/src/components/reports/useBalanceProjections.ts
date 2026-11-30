import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useLiveQuery } from '#hooks/useLiveQuery';

import { projectBalance } from './balanceProjection';
import type { BalanceProjection } from './balanceProjection';
import { useMatchBetween } from './useYearContributions';

type BalanceProjections = {
  /** The account's balance today, in integer cents */
  balance: number;
  /** What's planned to go in each year, the limit when it's not set */
  yearlyContribution: number;
  /**
   * What a 401(k)'s employer puts in on top of it each year, in integer
   * cents: its set match, or the last 12 months' when it's not set
   */
  yearlyMatch: number;
  /** A 401(k)'s match deposited over the last 12 months, counting this one */
  recentMatch: number;
  /**
   * With `yearlyContribution` and `yearlyMatch` going in each year, null
   * until a return and year are set
   */
  withContributions: BalanceProjection | null;
};

/**
 * Where a 401(k) or investment account gets to by the end of its target year at its
 * expected return with its planned yearly contribution, and a 401(k)'s
 * employer match on top of it, going in. The return
 * is after inflation, so it reads in today's dollars.
 */
export function useBalanceProjections(
  account: AccountEntity,
): BalanceProjections {
  const accountId = account.id;
  const { data } = useLiveQuery<{ amount: number | null }>(
    () =>
      q('transactions')
        .filter({ account: accountId })
        .options({ splits: 'none' })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId],
  );
  const balance = data?.[0]?.amount ?? 0;
  const yearlyContribution =
    account.planned_contribution ?? account.contribution_limit ?? 0;
  const today = monthUtils.currentDay();
  const yearAgo = monthUtils.firstDayOfMonth(
    monthUtils.subMonths(monthUtils.currentMonth(), 11),
  );
  const recentMatch = useMatchBetween(account, yearAgo, today);
  const yearlyMatch =
    account.kind === '401k' ? (account.employer_match ?? recentMatch) : 0;
  const annualReturn = account.expected_return;
  const targetYear = account.target_year;

  if (annualReturn == null || targetYear == null) {
    return {
      balance,
      yearlyContribution,
      yearlyMatch,
      recentMatch,
      withContributions: null,
    };
  }

  return {
    balance,
    yearlyContribution,
    yearlyMatch,
    recentMatch,
    withContributions: projectBalance({
      balance,
      yearlyDeposits: yearlyContribution + yearlyMatch,
      annualReturn,
      targetYear,
      today,
    }),
  };
}
