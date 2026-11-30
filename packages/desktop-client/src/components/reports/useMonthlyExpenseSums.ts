import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { useLiveQuery } from '#hooks/useLiveQuery';

import type { MonthlyCategorySum } from './expenses';

/**
 * On-budget spending by category and month from `firstMonth` to `lastMonth`,
 * both `yyyy-MM`, leaving out transfers between on-budget accounts.
 */
export function useMonthlyExpenseSums(
  firstMonth: string,
  lastMonth: string,
): readonly MonthlyCategorySum[] | null {
  const { data } = useLiveQuery<MonthlyCategorySum>(
    () =>
      q('transactions')
        .filter({
          'account.offbudget': false,
          date: {
            $gte: monthUtils.firstDayOfMonth(firstMonth),
            $lte: monthUtils.lastDayOfMonth(lastMonth),
          },
          // Uncategorized transfers between on-budget accounts move money
          // around the budget without spending it
          $or: [
            { category: { $ne: null } },
            { 'payee.transfer_acct': null },
            { 'payee.transfer_acct.offbudget': true },
          ],
        })
        .groupBy(['category', { $month: '$date' }])
        .select([
          'category',
          { month: { $month: '$date' } },
          { amount: { $sum: '$amount' } },
        ]),
    [firstMonth, lastMonth],
  );
  return data;
}
