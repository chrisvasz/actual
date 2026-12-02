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
