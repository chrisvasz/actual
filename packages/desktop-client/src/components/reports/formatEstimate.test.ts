import { describe, expect, it } from 'vitest';

import { formatEstimate } from './formatEstimate';

describe('formatEstimate', () => {
  it('rounds to a tenth of a thousand under ten thousand', () => {
    expect(formatEstimate(4_400_00)).toBe('4.4k');
    expect(formatEstimate(4_449_00)).toBe('4.4k');
    expect(formatEstimate(2_000_00)).toBe('2k');
    expect(formatEstimate(9_960_00)).toBe('10k');
  });

  it('rounds to whole thousands under a million', () => {
    expect(formatEstimate(12_345_67)).toBe('12k');
    expect(formatEstimate(117_499_00)).toBe('117k');
    expect(formatEstimate(999_000_00)).toBe('999k');
  });

  it('rounds to a hundredth of a million under ten million', () => {
    expect(formatEstimate(999_600_00)).toBe('1M');
    expect(formatEstimate(1_234_567_00)).toBe('1.23M');
    expect(formatEstimate(1_918_165_60)).toBe('1.92M');
    expect(formatEstimate(2_620_000_00)).toBe('2.62M');
    expect(formatEstimate(2_600_000_00)).toBe('2.6M');
  });

  it('rounds to a tenth of a million from ten million up', () => {
    expect(formatEstimate(9_996_000_00)).toBe('10M');
    expect(formatEstimate(10_812_345_00)).toBe('10.8M');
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
