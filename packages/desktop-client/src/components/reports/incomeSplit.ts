import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import type { MonthlyCategorySum } from './expenses';

/** Ranges longer than this split by year rather than by month */
const MAX_MONTHLY_PERIODS = 24;

export type SplitPart = 'taxes' | 'giving' | 'spending' | 'saving';

export const SPLIT_PARTS: readonly SplitPart[] = [
  'taxes',
  'giving',
  'spending',
  'saving',
];

export type SplitRow = {
  /**
   * Received in income categories, with a paycheck account's take-home pay
   * replaced by the gross pay it came from
   */
  income: number;
  /** Paid to the tax payees in any account, net of refunds */
  taxes: number;
  /** Spent in the giving groups' categories, net of refunds */
  giving: number;
  /** Spent everywhere else, saving groups aside, net of refunds */
  spending: number;
  /**
   * What income left after taxes, giving and spending, so the four add up
   * to income; negative when more went out than came in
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

/** A month's total of some amounts, positive for money coming in */
export type MonthlyAmount = {
  /** `yyyy-MM` */
  month: string;
  amount: number;
};

export type IncomeSplit = {
  periods: SplitPeriod[];
  total: SplitRow;
};

/**
 * How income divided into taxes, giving, spending and saving over `months`.
 * Saving is what's left, so money moved to savings through an expense
 * category counts as saving only when its group is in `savingGroups`;
 * otherwise it's spending. Uncategorized money going out counts as
 * spending, as on the runway report.
 *
 * `sums` should cover on-budget accounts, leaving out the tax payees and
 * transfers with paycheck accounts. `taxes` is what went to the tax payees
 * in any account. `paycheck` is what came into and went out of paycheck
 * accounts other than to tax payees and through transfers, like gross pay
 * and health premiums: money in counts as income, money out as spending.
 * Pay moved on to a 401(k) is left over, so it's saving.
 */
export function computeIncomeSplit({
  months,
  sums,
  taxes = [],
  paycheck = [],
  categoryGroups,
  givingGroups,
  savingGroups,
}: {
  months: string[];
  sums: readonly MonthlyCategorySum[];
  taxes?: readonly MonthlyAmount[];
  paycheck?: readonly MonthlyAmount[];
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
  for (const { month, amount } of taxes) {
    const row = byMonth.get(month);
    if (row) {
      row.taxes -= amount;
    }
  }
  for (const { month, amount } of paycheck) {
    const row = byMonth.get(month);
    if (row && amount > 0) {
      row.income += amount;
    } else if (row) {
      row.spending -= amount;
    }
  }
  for (const row of byMonth.values()) {
    row.saving = row.income - row.taxes - row.giving - row.spending;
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

function emptyRow(): SplitRow {
  return { income: 0, taxes: 0, giving: 0, spending: 0, saving: 0 };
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
