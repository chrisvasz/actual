import { q } from '@actual-app/core/shared/query';
import type {
  AccountEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { format } from 'date-fns';

import { useSheetValue } from '#hooks/useSheetValue';

// Uncleared transactions dated on or before an account's last reconciliation
// should have shown up on that statement: a missed check, a duplicate, a
// pending charge that never posted.

/**
 * The statement date the account was last reconciled through, as
 * `yyyy-MM-dd`, or null when it has none to check against. A mortgage keeps
 * the home's value uncleared on purpose, so it never has any.
 */
export function reconciledThroughDate(
  account: Pick<AccountEntity, 'kind' | 'last_reconciled'> | undefined,
): string | null {
  if (!account?.last_reconciled || account.kind === 'mortgage') {
    return null;
  }
  const time = parseInt(account.last_reconciled, 10);
  if (Number.isNaN(time)) {
    return null;
  }
  return format(new Date(time), 'yyyy-MM-dd');
}

export function isUnclearedBeforeReconciliation(
  transaction: Pick<TransactionEntity, 'cleared' | 'date'>,
  account: Pick<AccountEntity, 'kind' | 'last_reconciled'> | undefined,
) {
  const throughDate = reconciledThroughDate(account);
  return (
    throughDate != null &&
    !transaction.cleared &&
    transaction.date != null &&
    transaction.date <= throughDate
  );
}

/** How many of the account's transactions are uncleared before its last reconciliation */
export function useUnclearedBeforeReconciliationCount(
  account: Pick<AccountEntity, 'id' | 'kind' | 'last_reconciled'>,
) {
  const throughDate = reconciledThroughDate(account) ?? '0000-00-00';
  const count = useSheetValue<'balance', `balance-query-${string}`>({
    name: `balance-query-${account.id}-uncleared-thru-${throughDate}`,
    query: q('transactions')
      .filter({
        account: account.id,
        cleared: false,
        date: { $lte: throughDate },
      })
      .calculate({ $count: '$id' }),
  });
  return count ?? 0;
}
