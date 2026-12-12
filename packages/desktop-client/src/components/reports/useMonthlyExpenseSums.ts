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
    excludeOffBudgetTransfers = false,
  }: {
    excludedPayees?: readonly string[];
    excludeOffBudgetTransfers?: boolean;
  } = {},
): readonly MonthlyCategorySum[] | null {
  const { data } = useLiveQuery<MonthlyCategorySum>(
    () =>
      monthlyExpenseSumsQuery(firstMonth, lastMonth, {
        excludedPayees,
        excludeOffBudgetTransfers,
      }),
    [firstMonth, lastMonth, excludedPayees.join(), excludeOffBudgetTransfers],
  );
  return data;
}
