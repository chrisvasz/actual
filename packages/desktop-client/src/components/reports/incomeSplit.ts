import * as monthUtils from '@actual-app/core/shared/months';

import { emptyRow } from './spendingFlows';
import type { Flows, SplitRow } from './spendingFlows';

export type { SplitRow } from './spendingFlows';

/** Ranges longer than this split by year rather than by month */
const MAX_MONTHLY_PERIODS = 24;

export type SplitPart = 'taxes' | 'giving' | 'spending' | 'saving';

export const SPLIT_PARTS: readonly SplitPart[] = [
  'giving',
  'saving',
  'spending',
  'taxes',
];

export type SplitPeriod = SplitRow & {
  /** The first month, `yyyy-MM`, which keys the period */
  start: string;
  /** The months it covers */
  months: string[];
  /** A month like `Mar`, or a year like `2025` */
  label: string;
  isYear: boolean;
};

export type IncomeSplit = {
  periods: SplitPeriod[];
  total: SplitRow;
};

/**
 * How income divided into taxes, giving, spending and saving over `months`,
 * month by month or, past two years, year by year. `flows` sorts the money,
 * as every spending report does.
 */
export function computeIncomeSplit({
  months,
  flows,
}: {
  months: string[];
  flows: Flows;
}): IncomeSplit {
  const rowOf = (month: string) => flows.byMonth.get(month) ?? emptyRow();

  const isYearly = months.length > MAX_MONTHLY_PERIODS;
  const buckets = new Map<string, string[]>();
  for (const month of months) {
    const key = isYearly ? monthUtils.getYear(month) : month;
    buckets.set(key, [...(buckets.get(key) ?? []), month]);
  }

  return {
    periods: [...buckets].map(([key, bucket]) => ({
      ...sumRows(bucket.map(rowOf)),
      start: bucket[0],
      months: bucket,
      label: isYearly ? key : monthUtils.format(key, 'MMM'),
      isYear: isYearly,
    })),
    total: sumRows(months.map(rowOf)),
  };
}

/** A part's share of a row's income; null without income to share. */
export function shareOf(row: SplitRow, part: SplitPart): number | null {
  return row.income > 0 ? row[part] / row.income : null;
}

function sumRows(rows: SplitRow[]): SplitRow {
  const total = emptyRow();
  for (const row of rows) {
    total.income += row.income;
    total.taxes += row.taxes;
    total.giving += row.giving;
    total.spending += row.spending;
    total.saving += row.saving;
  }
  return total;
}
