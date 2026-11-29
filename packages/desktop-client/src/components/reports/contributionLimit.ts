import * as monthUtils from '@actual-app/core/shared/months';

/** Notes the reconcile flow puts on the transaction that fixes the balance */
export const RECONCILIATION_NOTES = 'Reconciliation balance adjustment';

export type ContributionProgress = {
  contributed: number;
  limit: number;
  /** What's left to contribute, never below zero */
  remaining: number;
  /** Over the limit, or zero */
  over: number;
  /** Share of the limit contributed, 0 to 1 */
  fraction: number;
  /** Share of the year gone by the end of today, 0 to 1 */
  yearFraction: number;
  /** Contributed beyond (positive) or short of (negative) an even pace */
  aheadOfPace: number;
  /** Months left in the year, counting the current one */
  monthsLeft: number;
  /** An even amount each remaining month that reaches the limit */
  perMonthToLimit: number;
};

/**
 * How far this year's contributions have come toward the yearly limit, and
 * what it takes each month to reach it by December.
 */
export function computeContributionProgress({
  contributed,
  limit,
  today,
}: {
  contributed: number;
  limit: number;
  /** `yyyy-MM-dd` */
  today: string;
}): ContributionProgress {
  const year = monthUtils.getYear(today);
  const daysInYear = monthUtils.differenceInCalendarDays(
    `${Number(year) + 1}-01-01`,
    `${year}-01-01`,
  );
  const daysGone =
    monthUtils.differenceInCalendarDays(today, `${year}-01-01`) + 1;
  const yearFraction = Math.min(Math.max(daysGone / daysInYear, 0), 1);

  const remaining = Math.max(limit - contributed, 0);
  const monthsLeft = 12 - monthUtils.getMonthIndex(today);

  return {
    contributed,
    limit,
    remaining,
    over: Math.max(contributed - limit, 0),
    fraction: limit > 0 ? Math.min(Math.max(contributed / limit, 0), 1) : 0,
    yearFraction,
    aheadOfPace: contributed - Math.round(limit * yearFraction),
    monthsLeft,
    perMonthToLimit: Math.ceil(remaining / monthsLeft),
  };
}
