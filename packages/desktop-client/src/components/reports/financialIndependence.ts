import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity, AccountKind } from '@actual-app/core/types/models';

import type { PayeeDeposits } from './useYearContributions';
import { afterTaxShare, DEFAULT_WITHDRAWAL_RATE } from './withdrawal';

/**
 * Account kinds counted as invested until the user picks their own: those
 * with Projected settings. An HSA has none, so it isn't counted unless picked.
 */
export const INVESTED_KINDS: readonly AccountKind[] = ['401k', 'investment'];

/** The yearly return, after inflation, for accounts that don't set one */
export const DEFAULT_RETURN = 5;

/** How far ahead the projection looks before giving up, in months */
export const MAX_MONTHS = 100 * 12;

/** How far the chart runs when FI isn't reached sooner */
const CHART_MONTHS = 50 * 12;

/** One invested account, as the projection grows it */
export type FiAccount = {
  /** In integer cents */
  balance: number;
  /** Added at each month's end, in integer cents */
  monthlyDeposit: number;
  /** A percentage after inflation, like 6, before fees */
  annualReturn: number;
  /** A yearly percentage taken off `annualReturn`, like 0.25 */
  feeRate: number;
  /** The yearly share of the balance drawn in retirement, a percentage like 4 */
  withdrawalRate: number;
  /** The share of a withdrawal left after tax, from 0 to 1 */
  afterTax: number;
};

export type FiProjection = {
  /**
   * The invested total that covers the spending, in integer cents: the
   * spending over what each dollar invested pays out after tax, in the mix
   * of accounts when it's reached, or today's mix when it isn't
   */
  fiNumber: number;
  /** What each dollar invested pays out a year after tax then, as a percentage */
  effectiveRate: number;
  /** Months from now until the withdrawals cover the spending; 0 when they do; null past `MAX_MONTHS` */
  months: number | null;
  /** The `yyyy-MM` month it's reached, null when it isn't */
  month: string | null;
  /** The invested total at the end of this month and each one after */
  path: number[];
};

/** Whether an account counts as invested when the user hasn't picked any */
export function isInvestedByDefault(account: AccountEntity) {
  return account.kind != null && INVESTED_KINDS.includes(account.kind);
}

/** What an account plans to put in each year, the way its Projected item reads it */
export function yearlyContributionOf(account: AccountEntity) {
  return account.planned_contribution ?? account.contribution_limit ?? 0;
}

/**
 * What a 401(k)'s employer puts in each year, the way its Projected item
 * reads it: its set match, or else what its match payee deposited in
 * `recentDeposits`, the last 12 months. Without a match payee the match
 * can't be told apart from other deposits, like market gains, so it's 0;
 * other kinds have none.
 */
export function yearlyMatchOf(
  account: AccountEntity,
  recentDeposits: readonly PayeeDeposits[],
): number {
  if (account.kind !== '401k') {
    return 0;
  }
  if (account.employer_match != null) {
    return account.employer_match;
  }
  const payee = account.match_payee;
  if (!payee) {
    return 0;
  }
  return recentDeposits
    .filter(row => row.account === account.id && row.payee === payee)
    .reduce((sum, row) => sum + row.amount, 0);
}

/**
 * An account as its Projected settings grow and draw it, with `yearlyMatch`
 * going in on top of its own contribution and `feeRate`, a percentage, taken
 * off its return
 */
export function fiAccountOf(
  account: AccountEntity,
  balance: number,
  yearlyMatch = 0,
  feeRate = 0,
): FiAccount {
  return {
    balance,
    monthlyDeposit: (yearlyContributionOf(account) + yearlyMatch) / 12,
    annualReturn: account.expected_return ?? DEFAULT_RETURN,
    feeRate,
    withdrawalRate: account.withdrawal_rate ?? DEFAULT_WITHDRAWAL_RATE,
    afterTax: afterTaxShare(account),
  };
}

/**
 * The accounts with a return, a withdrawal rate or a total monthly saving
 * typed over their own. A typed saving is split the way the accounts' own
 * deposits are, or evenly when none plan any.
 */
export function withOverrides(
  accounts: readonly FiAccount[],
  {
    annualReturn,
    withdrawalRate,
    monthlySaving,
  }: { annualReturn?: number; withdrawalRate?: number; monthlySaving?: number },
): FiAccount[] {
  const planned = accounts.reduce((sum, a) => sum + a.monthlyDeposit, 0);
  return accounts.map(account => ({
    ...account,
    annualReturn: annualReturn ?? account.annualReturn,
    withdrawalRate: withdrawalRate ?? account.withdrawalRate,
    monthlyDeposit:
      monthlySaving == null
        ? account.monthlyDeposit
        : planned > 0
          ? (monthlySaving * account.monthlyDeposit) / planned
          : monthlySaving / accounts.length,
  }));
}

/**
 * A value across the accounts weighted by balance, so a large account's
 * counts for more, rounded to a tenth. Evenly weighted without any balance;
 * null without accounts.
 */
export function weightedByBalance(
  accounts: readonly FiAccount[],
  valueOf: (account: FiAccount) => number,
): number | null {
  if (accounts.length === 0) {
    return null;
  }
  const weights = accounts.map(account => Math.max(0, account.balance));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const weighted = accounts.reduce(
    (sum, account, i) =>
      sum +
      valueOf(account) * (total > 0 ? weights[i] / total : 1 / accounts.length),
    0,
  );
  return Math.round(weighted * 10) / 10;
}

/**
 * When the accounts, each growing at its own return compounded monthly with
 * its own deposit added at each month's end, could pay out `yearlySpending`
 * a year after tax at their withdrawal rates. Returns are after inflation, so
 * everything reads in today's dollars. `path` runs at least `minMonths` past
 * now and a fifth past the month it's reached, for charting.
 */
export function projectFi({
  accounts,
  yearlySpending,
  currentMonth,
  minMonths = 0,
}: {
  accounts: readonly FiAccount[];
  /** In integer cents */
  yearlySpending: number;
  /** `yyyy-MM` */
  currentMonth: string;
  minMonths?: number;
}): FiProjection {
  // A typed return replaces each account's own, but its fees still come off
  const monthlyRates = accounts.map(
    account =>
      Math.pow(1 + (account.annualReturn - account.feeRate) / 100, 1 / 12) - 1,
  );
  const balances = accounts.map(account => account.balance);

  // What the balances pay out a year after tax, and what they add up to
  function measure() {
    let total = 0;
    let payout = 0;
    balances.forEach((balance, i) => {
      const { withdrawalRate, afterTax } = accounts[i];
      total += balance;
      payout += (balance * withdrawalRate * afterTax) / 100;
    });
    return { total, payout };
  }

  // The chart runs a fifth past the month it's reached, or 50 years when
  // it isn't reached by then
  const chartEnd = (reached: number | null) =>
    reached == null
      ? Math.max(minMonths, CHART_MONTHS)
      : Math.max(minMonths, Math.ceil(reached * 1.2), 12);

  const today = measure();
  const path = [today.total];
  let months: number | null = null;
  let mix = today;
  if (accounts.length > 0 && today.payout >= yearlySpending) {
    months = 0;
  }
  for (let i = 1; i <= MAX_MONTHS && accounts.length > 0; i++) {
    balances.forEach((balance, j) => {
      balances[j] =
        balance * (1 + monthlyRates[j]) + accounts[j].monthlyDeposit;
    });
    const now = measure();
    if (months == null && now.payout >= yearlySpending) {
      months = i;
      mix = now;
    }
    if (i > chartEnd(months)) {
      if (months != null) {
        break;
      }
    } else if (path.length === i) {
      path.push(Math.round(now.total));
    }
  }

  const effectiveRate =
    mix.total > 0 ? (mix.payout / mix.total) * 100 : weightedRate(accounts);
  return {
    fiNumber:
      effectiveRate > 0
        ? Math.round(yearlySpending / (effectiveRate / 100))
        : 0,
    effectiveRate,
    months,
    month: months == null ? null : monthUtils.addMonths(currentMonth, months),
    path,
  };
}

/** The after-tax withdrawal rate of accounts without a balance, evenly weighted */
function weightedRate(accounts: readonly FiAccount[]) {
  if (accounts.length === 0) {
    return 0;
  }
  const sum = accounts.reduce(
    (total, account) => total + account.withdrawalRate * account.afterTax,
    0,
  );
  return sum / accounts.length;
}

/** A span of months as years and months, like `12 yrs 4 mo` */
export function formatSpan(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'yr' : 'yrs'}`);
  }
  if (rest > 0 || years === 0) {
    parts.push(`${rest} mo`);
  }
  return parts.join(' ');
}
