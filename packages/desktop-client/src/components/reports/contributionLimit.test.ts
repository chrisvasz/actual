import { describe, expect, it } from 'vitest';

import { computeContributionProgress } from './contributionLimit';

describe('computeContributionProgress', () => {
  it('measures contributions against the limit and an even pace', () => {
    const progress = computeContributionProgress({
      contributed: 1_000_000,
      limit: 2_400_000,
      // 182 of 365 days gone
      today: '2026-07-01',
    });

    expect(progress.remaining).toBe(1_400_000);
    expect(progress.over).toBe(0);
    expect(progress.fraction).toBeCloseTo(10 / 24);
    expect(progress.yearFraction).toBeCloseTo(182 / 365);
    expect(progress.aheadOfPace).toBe(
      1_000_000 - Math.round((2_400_000 * 182) / 365),
    );
    expect(progress.monthsLeft).toBe(6);
    expect(progress.perMonthToLimit).toBe(233_334);
  });

  it('counts the current month among those left', () => {
    const january = computeContributionProgress({
      contributed: 0,
      limit: 1_200_000,
      today: '2026-01-15',
    });
    expect(january.monthsLeft).toBe(12);
    expect(january.perMonthToLimit).toBe(100_000);

    const december = computeContributionProgress({
      contributed: 1_100_000,
      limit: 1_200_000,
      today: '2026-12-31',
    });
    expect(december.monthsLeft).toBe(1);
    expect(december.perMonthToLimit).toBe(100_000);
    expect(december.yearFraction).toBe(1);
  });

  it('stops at the limit and reports what went over', () => {
    const progress = computeContributionProgress({
      contributed: 2_500_000,
      limit: 2_450_000,
      today: '2026-11-29',
    });

    expect(progress.remaining).toBe(0);
    expect(progress.over).toBe(50_000);
    expect(progress.fraction).toBe(1);
    expect(progress.perMonthToLimit).toBe(0);
  });

  it('handles a leap year', () => {
    const progress = computeContributionProgress({
      contributed: 0,
      limit: 1_000,
      today: '2028-12-31',
    });
    expect(progress.yearFraction).toBe(1);
  });
});
