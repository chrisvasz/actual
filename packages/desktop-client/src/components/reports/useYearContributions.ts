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
 * both `yyyy-MM-dd` and included: its deposits from the match payee. Without
 * a match payee the match can't be told apart from other deposits, like
 * market gains, so it's 0.
 */
export function useMatchBetween(
  account: AccountEntity,
  start: string,
  end: string,
): number {
  const accountId = account.id;
  const payee = account.kind === '401k' ? account.match_payee : null;
  const { data } = useLiveQuery<{ amount: number | null }>(
    () =>
      q('transactions')
        .filter({
          account: accountId,
          date: { $gte: start, $lte: end },
          amount: { $gt: 0 },
          payee,
        })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId, start, end, payee],
  );
  return payee ? (data?.[0]?.amount ?? 0) : 0;
}

/**
 * The fees charged to an account from `start` to `end`, both `yyyy-MM-dd`
 * and included, as a positive total in integer cents: its payments to its
 * fee payee. 0 without a fee payee.
 */
export function useFeesBetween(
  account: AccountEntity,
  start: string,
  end: string,
): number {
  const accountId = account.id;
  const payee = account.fee_payee;
  const { data } = useLiveQuery<{ amount: number | null }>(
    () =>
      q('transactions')
        .filter({
          account: accountId,
          date: { $gte: start, $lte: end },
          amount: { $lt: 0 },
          payee,
        })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId, start, end, payee],
  );
  return payee ? -(data?.[0]?.amount ?? 0) : 0;
}

/** Payments out of one account to one payee, summed as a positive total */
export type PayeeCharges = {
  account: string;
  payee: string;
  amount: number;
};

/**
 * Every account's payments from `start` to `end`, both `yyyy-MM-dd` and
 * included, summed by payee as positive totals, like the fees charged under
 * a fee payee. Payments with no payee are left out.
 */
export function useChargesByPayee(
  start: string,
  end: string,
): readonly PayeeCharges[] {
  const { data } = useLiveQuery<PayeeCharges>(
    () =>
      q('transactions')
        .filter({
          date: { $gte: start, $lte: end },
          amount: { $lt: 0 },
          payee: { $ne: null },
        })
        .groupBy(['account', 'payee'])
        .select(['account', 'payee', { amount: { $sum: '$amount' } }]),
    [start, end],
  );
  return (data ?? []).map(row => ({ ...row, amount: -row.amount }));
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
