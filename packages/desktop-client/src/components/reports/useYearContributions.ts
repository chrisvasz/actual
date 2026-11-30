import { q } from '@actual-app/core/shared/query';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useLiveQuery } from '#hooks/useLiveQuery';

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
 * `yyyy-MM-dd` and included, as its contributions, leaving out the starting
 * balance. A 401(k) with a payer set counts only that payer's deposits, which
 * leaves out a match paid by another payee.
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
          ...(payee && { payee }),
        })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId, start, end, payee],
  );
  return data?.[0]?.amount ?? 0;
}

/**
 * The total of a 401(k)'s employer match deposited from `start` to `end`,
 * both `yyyy-MM-dd` and included: its deposits from payees other than its
 * contribution payee. Deposits with no payee, like reconciliation
 * adjustments, aren't a match. Without a contribution payee the match can't
 * be told apart, so it's 0.
 */
export function useMatchBetween(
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
          $and: [{ payee: { $ne: null } }, { payee: { $ne: payee } }],
        })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId, start, end, payee],
  );
  return payee ? (data?.[0]?.amount ?? 0) : 0;
}

/** Deposits into one account from one payee, summed */
export type PayeeDeposits = {
  account: string;
  payee: string;
  amount: number;
};

/**
 * Every account's deposits from `start` to `end`, both `yyyy-MM-dd` and
 * included, summed by payee. Deposits with no payee, like reconciliation
 * adjustments, and starting balances are left out.
 */
export function useDepositsByPayee(
  start: string,
  end: string,
): readonly PayeeDeposits[] {
  const { data } = useLiveQuery<PayeeDeposits>(
    () =>
      q('transactions')
        .filter({
          date: { $gte: start, $lte: end },
          amount: { $gt: 0 },
          starting_balance_flag: false,
          payee: { $ne: null },
        })
        .groupBy(['account', 'payee'])
        .select(['account', 'payee', { amount: { $sum: '$amount' } }]),
    [start, end],
  );
  return data ?? [];
}
