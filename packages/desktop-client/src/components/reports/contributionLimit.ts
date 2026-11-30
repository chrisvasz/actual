import * as monthUtils from '@actual-app/core/shared/months';

export type ContributionProgress = {
  contributed: number;
  limit: number;
  /** What's left to contribute, never below zero */
  remaining: number;
  /** Over the limit, or zero */
  over: number;
  /** Share of the limit contributed, 0 to 1 */
  fraction: number;
  /**
   * Share of the year's months already finished, 0 to 1, in steps of 1/12.
   * The current month doesn't count until it ends, except December, which
   * counts from its first day so a missed contribution shows before the year
   * is over.
   */
  paceFraction: number;
  /**
   * Contributed beyond (positive) or short of (negative) an even monthly
   * pace: a twelfth of the limit for each finished month
   */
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
  const monthsDone = monthUtils.getMonthIndex(today);
  // December counts in full from Dec 1: it's the last chance to reach the
  // limit, so the pace is the whole limit for all of it
  const paceFraction = monthsDone === 11 ? 1 : monthsDone / 12;

  const remaining = Math.max(limit - contributed, 0);
  const monthsLeft = 12 - monthsDone;

  return {
    contributed,
    limit,
    remaining,
    over: Math.max(contributed - limit, 0),
    fraction: limit > 0 ? Math.min(Math.max(contributed / limit, 0), 1) : 0,
    paceFraction,
    aheadOfPace: contributed - Math.round(limit * paceFraction),
    monthsLeft,
    perMonthToLimit: Math.ceil(remaining / monthsLeft),
  };
}
