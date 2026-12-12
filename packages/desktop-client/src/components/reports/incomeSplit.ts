import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import type { MonthlyCategorySum } from './expenses';

/** Ranges longer than this split by year rather than by month */
const MAX_MONTHLY_PERIODS = 24;

export type SplitPart = 'taxes' | 'giving' | 'spending' | 'saving';

export const SPLIT_PARTS: readonly SplitPart[] = [
  'giving',
  'saving',
  'spending',
  'taxes',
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
  /** Spent everywhere else, net of refunds */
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

/** Where some of the range's spending went, net of refunds */
export type SpendingItem = {
  id: string;
  name: string;
  amount: number;
  /** Spent in each of the months, net of refunds */
  history: number[];
};

/**
 * A category group's spending over the range, or spending outside any
 * group: uncategorized money going out, or out of the paycheck accounts.
 */
export type SpendingSource = SpendingItem & {
  /** The group's categories that spent anything, largest first */
  categories: SpendingItem[];
};

export const UNCATEGORIZED_SOURCE = 'uncategorized';
export const PAYCHECK_SOURCE = 'paycheck';

export type IncomeSplit = {
  periods: SplitPeriod[];
  total: SplitRow;
  /** What made up the range's spending, largest first; adds up to it */
  spendingSources: SpendingSource[];
};

/**
 * How income divided into taxes, giving, spending and saving over `months`.
 * Saving is what's left: money kept on budget, and money moved to
 * off-budget accounts, like investments or a loan's principal, which `sums`
 * leaves out whatever its category. Every other expense category counts as
 * spending, and so does uncategorized money going out, as on the runway
 * report.
 *
 * `sums` should cover on-budget accounts, leaving out the tax payees and
 * transfers with off-budget accounts. `taxes` is what went to the tax payees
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
}: {
  months: string[];
  sums: readonly MonthlyCategorySum[];
  taxes?: readonly MonthlyAmount[];
  paycheck?: readonly MonthlyAmount[];
  categoryGroups: readonly CategoryGroupEntity[];
  givingGroups: ReadonlySet<string>;
}): IncomeSplit {
  const partOf = new Map<string, keyof SplitRow>();
  for (const group of categoryGroups) {
    const part = group.is_income
      ? 'income'
      : givingGroups.has(group.id)
        ? 'giving'
        : 'spending';
    for (const category of group.categories ?? []) {
      partOf.set(category.id, part);
    }
  }
  // Each month's spending by category, or by a source outside any group
  const monthIndex = new Map(months.map((month, i) => [month, i]));
  const spentBy = new Map<string, number[]>();
  function addSpent(key: string, month: string, amount: number) {
    const i = monthIndex.get(month);
    if (i == null) {
      return;
    }
    const history = spentBy.get(key) ?? months.map(() => 0);
    history[i] += amount;
    spentBy.set(key, history);
  }

  const byMonth = new Map<string, SplitRow>(
    months.map(month => [month, emptyRow()]),
  );
  for (const { category, month, amount } of sums) {
    const row = byMonth.get(month);
    // Categories that no longer exist count as uncategorized: spending
    const part = (category != null && partOf.get(category)) || 'spending';
    if (row) {
      // Income is positive and outgoings negative, so both add up positive
      row[part] += part === 'income' ? amount : -amount;
    }
    if (part === 'spending') {
      addSpent(
        category != null && partOf.has(category)
          ? category
          : UNCATEGORIZED_SOURCE,
        month,
        -amount,
      );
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
      addSpent(PAYCHECK_SOURCE, month, -amount);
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
    spendingSources: spendingSources(
      months,
      spentBy,
      categoryGroups,
      givingGroups,
    ),
  };
}

/**
 * `spentBy`, each month's spending keyed by category or by a source outside
 * any group, gathered into groups. Categories and groups that netted to
 * nothing are left out.
 */
function spendingSources(
  months: readonly string[],
  spentBy: ReadonlyMap<string, number[]>,
  categoryGroups: readonly CategoryGroupEntity[],
  givingGroups: ReadonlySet<string>,
): SpendingSource[] {
  function itemOf(id: string, name: string): SpendingItem {
    const history = spentBy.get(id) ?? months.map(() => 0);
    return { id, name, amount: sum(history), history };
  }

  const sources: SpendingSource[] = [];
  for (const group of categoryGroups) {
    if (group.is_income || givingGroups.has(group.id)) {
      continue;
    }
    const categories = (group.categories ?? [])
      .map(({ id, name }) => itemOf(id, name))
      .filter(category => category.amount !== 0)
      .sort(byAmount);
    if (categories.length > 0) {
      const history = months.map((_, i) =>
        sum(categories.map(category => category.history[i])),
      );
      sources.push({
        id: group.id,
        name: group.name,
        amount: sum(history),
        history,
        categories,
      });
    }
  }
  const outside = [
    itemOf(UNCATEGORIZED_SOURCE, 'Uncategorized'),
    itemOf(PAYCHECK_SOURCE, 'Paycheck deductions'),
  ];
  for (const item of outside) {
    if (item.amount !== 0) {
      sources.push({ ...item, categories: [] });
    }
  }
  return sources.sort(byAmount);
}

function sum(amounts: readonly number[]) {
  return amounts.reduce((total, amount) => total + amount, 0);
}

function byAmount(a: SpendingItem, b: SpendingItem) {
  return b.amount - a.amount;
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
