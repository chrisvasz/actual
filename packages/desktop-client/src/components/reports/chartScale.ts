import * as monthUtils from '@actual-app/core/shared/months';

const MIN_X_LABEL_WIDTH = 54;

export const axisFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

export type XLabel = {
  /** The month the label sits under, the first one it covers */
  index: number;
  /** The last month it covers */
  endIndex: number;
  label: string;
};

/**
 * Evenly spaced month labels, as many as fit. The year shows on the first
 * label and on each January; ranges past two years label years only.
 */
export function pickMonthLabels(months: string[], slotWidth: number): XLabel[] {
  if (months.length > 24) {
    const every = Math.ceil(MIN_X_LABEL_WIDTH / (slotWidth * 12));
    return months
      .map((month, index) => ({ month, index }))
      .filter(({ month }) => month.endsWith('-01'))
      .filter((_, i) => i % every === 0)
      .map(({ month, index }) => ({
        index,
        endIndex: Math.min(index + 11, months.length - 1),
        label: monthUtils.getYear(month),
      }));
  }
  const every = Math.ceil(MIN_X_LABEL_WIDTH / slotWidth);
  return months
    .map((month, index) => ({ month, index }))
    .filter(({ index }) => index % every === 0)
    .map(({ month, index }) => ({
      index,
      endIndex: index,
      label: monthUtils.format(
        month,
        index === 0 || month.endsWith('-01') ? 'MMM yyyy' : 'MMM',
      ),
    }));
}

/** A domain covering `min`..`max` with round tick values. */
export function niceScale(
  min: number,
  max: number,
): [number, number, number[]] {
  if (min === max) {
    return [min - 100, max + 100, [min]];
  }
  const roughStep = (max - min) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  // Amounts are whole cents, so a step under one would repeat ticks
  const step = Math.max(
    [1, 2, 2.5, 5, 10].map(n => n * magnitude).find(n => n >= roughStep) ??
      10 * magnitude,
    1,
  );
  const niceMin = Math.floor(min / step) * step;
  const niceMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let tick = niceMin; tick <= niceMax + step / 2; tick += step) {
    ticks.push(Math.round(tick));
  }
  return [niceMin, niceMax, ticks];
}
