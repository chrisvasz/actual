import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useLiveQuery } from '#hooks/useLiveQuery';

import type { MonthlySum } from './loanPayoff';

type AccountMonthlySum = MonthlySum & { account: AccountEntity['id'] };

/**
 * Each account's cleared transactions summed by month, through the current
 * month, keyed by account id. Pass `accountId` to read one account alone.
 * Leaving uncleared transactions out lets an account hold what a loan paid
 * for, like a home's value, without it counting toward the loan.
 */
export function useClearedMonthlySums(
  accountId?: AccountEntity['id'],
): ReadonlyMap<AccountEntity['id'], MonthlySum[]> {
  const currentMonth = monthUtils.currentMonth();
  const { data } = useLiveQuery<AccountMonthlySum>(
    () =>
      q('transactions')
        .filter({
          cleared: true,
          date: { $lte: monthUtils.lastDayOfMonth(currentMonth) },
          ...(accountId && { account: accountId }),
        })
        .groupBy(['account', { $month: '$date' }])
        .select([
          'account',
          { month: { $month: '$date' } },
          { amount: { $sum: '$amount' } },
        ]),
    [currentMonth, accountId],
  );

  const sumsByAccount = new Map<AccountEntity['id'], MonthlySum[]>();
  for (const { account, month, amount } of data ?? []) {
    const accountSums = sumsByAccount.get(account) ?? [];
    accountSums.push({ month, amount });
    sumsByAccount.set(account, accountSums);
  }
  return sumsByAccount;
}
