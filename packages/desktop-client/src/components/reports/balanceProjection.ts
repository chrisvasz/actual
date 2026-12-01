import type { AccountEntity } from '@actual-app/core/types/models';

export type BalanceProjection = {
  /** Months from the end of this one to the end of the target year */
  months: number;
  /** The balance at the end of the target year */
  projected: number;
  /** What's deposited between now and then */
  deposits: number;
  /** What the balance earns between now and then */
  growth: number;
};

/**
 * Where a balance gets to by the end of `targetYear`, growing at
 * `annualReturn` percent a year, compounded monthly, with `yearlyDeposits`
 * spread evenly over each month's end. Today's balance stands for the end of
 * this month. Null when the target year is past.
 */
export function projectBalance({
  balance,
  yearlyDeposits,
  annualReturn,
  targetYear,
  today,
}: {
  /** In integer cents */
  balance: number;
  /** In integer cents */
  yearlyDeposits: number;
  /** A percentage, like 6.5 */
  annualReturn: number;
  targetYear: number;
  /** `yyyy-MM-dd` */
  today: string;
}): BalanceProjection | null {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (targetYear < year) {
    return null;
  }

  const months = (targetYear - year) * 12 + (12 - month);
  // The monthly rate that compounds to the yearly return over twelve months
  // Nothing can lose more than all of it; past that the power is NaN
  const monthlyRate =
    Math.pow(1 + Math.max(annualReturn, -100) / 100, 1 / 12) - 1;
  const monthlyDeposit = yearlyDeposits / 12;

  let projected = balance;
  for (let i = 0; i < months; i++) {
    projected = projected * (1 + monthlyRate) + monthlyDeposit;
  }

  const deposits = Math.round(monthlyDeposit * months);
  const rounded = Math.round(projected);
  return {
    months,
    projected: rounded,
    deposits,
    growth: rounded - balance - deposits,
  };
}

/** A typed target year, or null unless it's a four-digit year */
export function parseTargetYear(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{4}$/.test(trimmed) ? Number(trimmed) : null;
}

/** The highest yearly return a projection takes, as a percentage */
export const MAX_RETURN = 20;

/**
 * The planned yearly contribution to save for a typed amount: null, so it
 * follows the limit, when it's cleared or typed as the limit it already
 * follows; otherwise the amount, 0 included, for an account no longer paid
 * into.
 */
export function plannedContributionFrom(
  yearly: number | null,
  account: Pick<AccountEntity, 'planned_contribution' | 'contribution_limit'>,
): number | null {
  if (yearly == null) {
    return null;
  }
  const followsLimit =
    account.planned_contribution == null &&
    yearly === account.contribution_limit;
  return followsLimit ? null : yearly;
}

/**
 * The expected return to save for a typed percentage: null when cleared,
 * otherwise the percentage up to `MAX_RETURN`, 0 included.
 */
export function expectedReturnFrom(percent: number | null): number | null {
  return percent == null ? null : Math.min(percent, MAX_RETURN);
}
