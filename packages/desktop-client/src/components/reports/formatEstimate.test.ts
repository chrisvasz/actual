import { describe, expect, it } from 'vitest';

import { formatEstimate } from './formatEstimate';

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
