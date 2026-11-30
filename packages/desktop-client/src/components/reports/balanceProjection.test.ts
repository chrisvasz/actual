import { describe, expect, it } from 'vitest';

import {
  formatEstimate,
  parseTargetYear,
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

describe('formatEstimate', () => {
  it('rounds to whole thousands under a million', () => {
    expect(formatEstimate(12_345_67)).toBe('12k');
    expect(formatEstimate(117_499_00)).toBe('117k');
    expect(formatEstimate(999_000_00)).toBe('999k');
  });

  it('rounds to a tenth of a million from a million up', () => {
    expect(formatEstimate(999_600_00)).toBe('1M');
    expect(formatEstimate(1_234_567_00)).toBe('1.2M');
    expect(formatEstimate(10_812_345_00)).toBe('10.8M');
    expect(formatEstimate(1_918_165_60)).toBe('1.9M');
  });

  it('keeps whole dollars under a thousand', () => {
    expect(formatEstimate(850_40)).toBe('850');
    expect(formatEstimate(999_70)).toBe('1k');
    expect(formatEstimate(0)).toBe('0');
  });

  it('keeps the sign', () => {
    expect(formatEstimate(-12_345_00)).toBe('-12k');
  });
});
