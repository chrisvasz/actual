import { describe, expect, it } from 'vitest';

import {
  expectedReturnFrom,
  MAX_RETURN,
  parseTargetYear,
  plannedContributionFrom,
  projectBalance,
} from './balanceProjection';

describe('projectBalance', () => {
  it('grows the balance by the yearly return over a whole year', () => {
    const projection = projectBalance({
      balance: 100_000_00,
      yearlyDeposits: 0,
      annualReturn: 6,
      targetYear: 2027,
      today: '2026-12-15',
    });
    expect(projection).toEqual({
      months: 12,
      projected: 106_000_00,
      deposits: 0,
      growth: 6_000_00,
    });
  });

  it('counts the months from the end of this one to the end of the target year', () => {
    const projection = projectBalance({
      balance: 0,
      yearlyDeposits: 12_000_00,
      annualReturn: 0,
      targetYear: 2028,
      today: '2026-03-01',
    });
    // April 2026 through December 2028
    expect(projection?.months).toBe(33);
    expect(projection?.projected).toBe(33_000_00);
    expect(projection?.deposits).toBe(33_000_00);
    expect(projection?.growth).toBe(0);
  });

  it('adds deposits at each month end and splits out the growth', () => {
    const projection = projectBalance({
      balance: 50_000_00,
      yearlyDeposits: 24_000_00,
      annualReturn: 5,
      targetYear: 2027,
      today: '2026-12-01',
    });
    expect(projection?.deposits).toBe(24_000_00);
    // 50k grows to 52.5k; 2k a month earns a little under half a year's worth
    expect(projection?.projected).toBeGreaterThan(77_000_00);
    expect(projection?.projected).toBeLessThan(77_100_00);
    expect(projection?.growth).toBe(
      (projection?.projected ?? 0) - 50_000_00 - 24_000_00,
    );
  });

  it('keeps the balance when the target year ends this month', () => {
    expect(
      projectBalance({
        balance: 1_234_56,
        yearlyDeposits: 25_000_00,
        annualReturn: 6,
        targetYear: 2026,
        today: '2026-12-31',
      }),
    ).toEqual({ months: 0, projected: 1_234_56, deposits: 0, growth: 0 });
  });

  it('is null once the target year is past', () => {
    expect(
      projectBalance({
        balance: 1_00,
        yearlyDeposits: 0,
        annualReturn: 6,
        targetYear: 2025,
        today: '2026-01-01',
      }),
    ).toBeNull();
  });
});

describe('parseTargetYear', () => {
  it('reads a four-digit year', () => {
    expect(parseTargetYear(' 2055 ')).toBe(2055);
  });

  it('is null for anything else', () => {
    expect(parseTargetYear('')).toBeNull();
    expect(parseTargetYear('55')).toBeNull();
    expect(parseTargetYear('2055.5')).toBeNull();
    expect(parseTargetYear('next year')).toBeNull();
  });
});

describe('projectBalance at a loss', () => {
  it('shrinks the balance when fees outweigh the return', () => {
    const projection = projectBalance({
      balance: 100_000_00,
      yearlyDeposits: 0,
      annualReturn: -2,
      targetYear: 2027,
      today: '2026-12-15',
    });
    expect(projection?.projected).toBe(98_000_00);
    expect(projection?.growth).toBe(-2_000_00);
  });

  it('bottoms out at nothing instead of NaN past a 100% loss', () => {
    const projection = projectBalance({
      balance: 100_000_00,
      yearlyDeposits: 0,
      annualReturn: -150,
      targetYear: 2027,
      today: '2026-12-15',
    });
    expect(projection?.projected).toBe(0);
  });
});

describe('plannedContributionFrom', () => {
  const followingLimit = {
    planned_contribution: null,
    contribution_limit: 2_450_000,
  };

  it('saves 0 for an account no longer paid into', () => {
    expect(plannedContributionFrom(0, followingLimit)).toBe(0);
  });

  it('keeps following the limit when the limit is typed', () => {
    expect(plannedContributionFrom(2_450_000, followingLimit)).toBe(null);
  });

  it('saves the limit once a contribution was planned', () => {
    expect(
      plannedContributionFrom(2_450_000, {
        ...followingLimit,
        planned_contribution: 1_000_000,
      }),
    ).toBe(2_450_000);
  });

  it('follows the limit again when cleared', () => {
    expect(plannedContributionFrom(null, followingLimit)).toBe(null);
  });
});

describe('expectedReturnFrom', () => {
  it('saves a 0% return', () => {
    expect(expectedReturnFrom(0)).toBe(0);
  });

  it('caps the return', () => {
    expect(expectedReturnFrom(50)).toBe(MAX_RETURN);
  });

  it('clears the return when cleared', () => {
    expect(expectedReturnFrom(null)).toBe(null);
  });
});
