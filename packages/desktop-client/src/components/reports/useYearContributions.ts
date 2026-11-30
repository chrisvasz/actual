import { q } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useLiveQuery } from '#hooks/useLiveQuery';

import { RECONCILIATION_NOTES } from './contributionLimit';

/**
 * The total of an account's deposits dated in `year`, as contributions
 * toward its yearly limit (see `useContributionsBetween`).
 */
export function useYearContributions(
  account: AccountEntity,
  year: string,
): number {
  return useContributionsBetween(account, `${year}-01-01`, `${year}-12-31`);
}

/**
 * The total of an account's deposits dated from `start` to `end`, both
 * `yyyy-MM-dd` and included, as its contributions. The starting balance and
 * the adjustments reconciling makes, which is how investment gains usually
 * come in, are left out. A 401(k) with a payer set counts only that payer's
 * deposits, which leaves out a match paid by another payee.
 */
export function useContributionsBetween(
  account: AccountEntity,
  start: string,
  end: string,
): number {
  const accountId = account.id;
  const payee = account.kind === '401k' ? account.contribution_payee : null;
  const { data } = useLiveQuery<{ amount: number | null }>(
    () =>
      q('transactions')
        .filter({
          account: accountId,
          date: { $gte: start, $lte: end },
          amount: { $gt: 0 },
          starting_balance_flag: false,
          notes: { $ne: RECONCILIATION_NOTES },
          ...(payee && { payee }),
        })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId, start, end, payee],
  );
  return data?.[0]?.amount ?? 0;
}
