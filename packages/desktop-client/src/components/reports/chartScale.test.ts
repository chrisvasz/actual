import { describe, expect, it } from 'vitest';

import { niceScale, pickMonthLabels } from './chartScale';

describe('niceScale', () => {
  it('rounds the domain out to whole steps', () => {
    expect(niceScale(130, 970)).toEqual([0, 1000, [0, 250, 500, 750, 1000]]);
  });

  it('covers negative values', () => {
    const [min, max, ticks] = niceScale(-1_500, 4_200);
    expect(min).toBeLessThanOrEqual(-1_500);
    expect(max).toBeGreaterThanOrEqual(4_200);
    expect(ticks).toContain(0);
  });

  it('pads a flat range around its one value', () => {
    expect(niceScale(500, 500)).toEqual([400, 600, [500]]);
  });

  it('never repeats a tick for a range of a cent or two', () => {
    const [, , ticks] = niceScale(0, 1);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(ticks).toEqual([0, 1]);
  });
});

describe('pickMonthLabels', () => {
  const months = (first: string, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const [year, month] = first.split('-').map(Number);
      const index = year * 12 + month - 1 + i;
      return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
    });

  it('labels every month when there is room, with the year on the first and January', () => {
    const labels = pickMonthLabels(months('2025-11', 4), 60);
    expect(labels.map(label => label.label)).toEqual([
      'Nov 2025',
      'Dec',
      'Jan 2026',
      'Feb',
    ]);
  });

  it('skips months when they are narrow', () => {
    const labels = pickMonthLabels(months('2026-01', 12), 20);
    expect(labels.map(label => label.index)).toEqual([0, 3, 6, 9]);
  });

  it('labels years from the first January past two years', () => {
    const labels = pickMonthLabels(months('2023-07', 36), 10);
    expect(labels.map(label => label.label)).toEqual(['2024', '2025', '2026']);
    expect(labels[0]).toEqual({ index: 6, endIndex: 17, label: '2024' });
    // The last year ends with the range
    expect(labels.at(-1)?.endIndex).toBe(35);
  });
});
