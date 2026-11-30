import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import type { MonthlyCategorySum } from './expenses';

/** Ranges longer than this split by year rather than by month */
const MAX_MONTHLY_PERIODS = 24;

export type SplitPart = 'giving' | 'spending' | 'saving';

export const SPLIT_PARTS: readonly SplitPart[] = [
  'giving',
  'spending',
  'saving',
];

export type SplitRow = {
  /** Received in income categories */
  income: number;
  /** Spent in the giving groups' categories, net of refunds */
  giving: number;
  /** Spent everywhere else, saving groups aside, net of refunds */
  spending: number;
  /**
   * What income left after giving and spending, so the three add up to
   * income; negative when more went out than came in
   */
  saving: number;
};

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
 * How income divided into giving, spending and saving over `months`. Saving
 * is what's left, so money moved to savings through an expense category
 * counts as saving only when its group is in `savingGroups`; otherwise it's
 * spending. Uncategorized money going out counts as spending, as on the
 * runway report. `sums` should cover on-budget accounts only.
 */
export function computeIncomeSplit({
  months,
  sums,
  categoryGroups,
  givingGroups,
  savingGroups,
}: {
  months: string[];
  sums: readonly MonthlyCategorySum[];
  categoryGroups: readonly CategoryGroupEntity[];
  givingGroups: ReadonlySet<string>;
  savingGroups: ReadonlySet<string>;
}): IncomeSplit {
  const partOf = new Map<string, keyof SplitRow | null>();
  for (const group of categoryGroups) {
    const part = group.is_income
      ? 'income'
      : givingGroups.has(group.id)
        ? 'giving'
        : savingGroups.has(group.id)
          ? null
          : 'spending';
    for (const category of group.categories ?? []) {
      partOf.set(category.id, part);
    }
  }

  const byMonth = new Map<string, SplitRow>(
    months.map(month => [month, emptyRow()]),
  );
  for (const { category, month, amount } of sums) {
    const row = byMonth.get(month);
    // Categories that no longer exist count as uncategorized: spending
    const part =
      category != null && partOf.has(category)
        ? partOf.get(category)
        : 'spending';
    if (row && part) {
      // Income is positive and outgoings negative, so both add up positive
      row[part] += part === 'income' ? amount : -amount;
    }
  }
  for (const row of byMonth.values()) {
    row.saving = row.income - row.giving - row.spending;
  }

  const isYearly = months.length > MAX_MONTHLY_PERIODS;
  const buckets = new Map<string, string[]>();
  for (const month of months) {
    const key = isYearly ? monthUtils.getYear(month) : month;
    buckets.set(key, [...(buckets.get(key) ?? []), month]);
  }

  return {
    periods: [...buckets].map(([key, bucket]) => ({
      ...sumRows(bucket.map(month => byMonth.get(month) ?? emptyRow())),
      start: bucket[0],
      months: bucket,
      label: isYearly ? key : monthUtils.format(key, 'MMM'),
      isYear: isYearly,
    })),
    total: sumRows([...byMonth.values()]),
  };
}

/** A part's share of a row's income; null without income to share. */
export function shareOf(row: SplitRow, part: SplitPart): number | null {
  return row.income > 0 ? row[part] / row.income : null;
}

const GIVING_NAME = /giv|charit|donat|tith|offering/i;
const SAVING_NAME = /sav|invest|retire/i;

/** Expense groups whose names sound like giving or saving. */
export function guessSplitGroups(
  categoryGroups: readonly CategoryGroupEntity[],
): { giving: string[]; saving: string[] } {
  const expenseGroups = categoryGroups.filter(group => !group.is_income);
  const giving = expenseGroups
    .filter(group => GIVING_NAME.test(group.name))
    .map(group => group.id);
  return {
    giving,
    saving: expenseGroups
      .filter(
        group => !giving.includes(group.id) && SAVING_NAME.test(group.name),
      )
      .map(group => group.id),
  };
}

function emptyRow(): SplitRow {
  return { income: 0, giving: 0, spending: 0, saving: 0 };
}

function sumRows(rows: SplitRow[]): SplitRow {
  const total = emptyRow();
  for (const row of rows) {
    total.income += row.income;
    total.giving += row.giving;
    total.spending += row.spending;
    total.saving += row.saving;
  }
  return total;
}
