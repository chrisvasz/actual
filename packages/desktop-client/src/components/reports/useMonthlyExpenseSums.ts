import { monthlyExpenseSumsQuery } from '@actual-app/core/shared/reportQueries';

import { useLiveQuery } from '#hooks/useLiveQuery';

import type { MonthlyCategorySum } from './expenses';

/**
 * On-budget transactions by category and month from `firstMonth` to
 * `lastMonth`, both `yyyy-MM`, as `monthlyExpenseSumsQuery` picks them.
 */
export function useMonthlyExpenseSums(
  firstMonth: string,
  lastMonth: string,
  {
    excludedPayees = [],
    excludedTransferAccounts = [],
  }: {
    excludedPayees?: readonly string[];
    excludedTransferAccounts?: readonly string[];
  } = {},
): readonly MonthlyCategorySum[] | null {
  const { data } = useLiveQuery<MonthlyCategorySum>(
    () =>
      monthlyExpenseSumsQuery(firstMonth, lastMonth, {
        excludedPayees,
        excludedTransferAccounts,
      }),
    [
      firstMonth,
      lastMonth,
      excludedPayees.join(),
      excludedTransferAccounts.join(),
    ],
  );
  return data;
}
