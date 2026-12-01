import { q } from '@actual-app/core/shared/query';
import { contributionsQuery } from '@actual-app/core/shared/reportQueries';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useLiveQuery } from '#hooks/useLiveQuery';
import { useSyncedPref } from '#hooks/useSyncedPref';

// An id no payee or account has, for a filter that should match nothing
const NO_PAYEE = '__none__';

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
 * balance. A 401(k) with a payer set counts only that payer's deposits.
 * Otherwise every deposit counts, reconciliation adjustments included,
 * except those that are never contributions: a 401(k)'s employer match and
 * the Net Worth report's market changes.
 */
export function useContributionsBetween(
  account: AccountEntity,
  start: string,
  end: string,
): number {
  const [marketPayee] = useSyncedPref('reports.market-payee');
  const { data } = useLiveQuery<{ amount: number | null }>(
    () => contributionsQuery(account, start, end, marketPayee ?? null),
    [
      account.id,
      account.kind,
      account.contribution_payee,
      account.match_payee,
      start,
      end,
      marketPayee,
    ],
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
 * and included, net of refunds, as a total in integer cents that's never
 * negative: what it paid its fee payee. 0 without a fee payee.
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
          // Without a fee payee, nothing matches
          payee: payee ?? NO_PAYEE,
        })
        .select([{ amount: { $sum: '$amount' } }]),
    [accountId, start, end, payee],
  );
  return payee ? Math.max(-(data?.[0]?.amount ?? 0), 0) : 0;
}

/**
 * The fees charged to each of `accounts` from `start` to `end`, both
 * `yyyy-MM-dd` and included, net of refunds, by account id: what each paid
 * its own fee payee, never negative. Accounts without a fee payee are left
 * out.
 */
export function useFeesByAccount(
  accounts: readonly AccountEntity[],
  start: string,
  end: string,
): ReadonlyMap<string, number> {
  const withPayee = accounts.filter(account => account.fee_payee);
  const accountIds = withPayee.map(account => account.id);
  const payeeIds = [
    ...new Set(withPayee.map(account => account.fee_payee ?? '')),
  ];
  const key = withPayee
    .map(account => `${account.id}:${account.fee_payee}`)
    .join(',');
  const { data } = useLiveQuery<{
    account: string;
    payee: string;
    amount: number;
  }>(
    () =>
      q('transactions')
        .filter({
          date: { $gte: start, $lte: end },
          // Without any fee payees, nothing matches
          account: { $oneof: accountIds.length ? accountIds : [NO_PAYEE] },
          payee: { $oneof: payeeIds.length ? payeeIds : [NO_PAYEE] },
        })
        .groupBy(['account', 'payee'])
        .select(['account', 'payee', { amount: { $sum: '$amount' } }]),
    [start, end, key],
  );
  const feePayeeOf = new Map(
    withPayee.map(account => [account.id, account.fee_payee]),
  );
  const fees = new Map<string, number>();
  for (const row of data ?? []) {
    if (feePayeeOf.get(row.account) === row.payee) {
      fees.set(row.account, (fees.get(row.account) ?? 0) - row.amount);
    }
  }
  for (const [id, amount] of fees) {
    fees.set(id, Math.max(amount, 0));
  }
  return fees;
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
