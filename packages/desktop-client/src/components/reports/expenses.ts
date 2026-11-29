import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

/**
 * One category's on-budget transactions in one `yyyy-MM` month, summed. A
 * null category is uncategorized.
 */
export type MonthlyCategorySum = {
  category: string | null;
  month: string;
  amount: number;
};

/** What was budgeted to one category in one `yyyy-MM` month */
export type MonthlyBudget = {
  category: string;
  month: string;
  amount: number;
};

export type ExpenseRow = {
  id: string;
  name: string;
  /** Spent in each counted month, net of refunds */
  history: number[];
  /** Spent per counted month on average */
  average: number;
  /** Budgeted per counted month on average; null when nothing was budgeted */
  budgeted: number | null;
  /** Part of the counted average; null when not counted or nothing was spent */
  share: number | null;
};

export type ExpenseGroup = ExpenseRow & {
  categories: ExpenseRow[];
  /** Left out of the total, at the user's choice */
  isExcluded: boolean;
};

export type ExpenseData = {
  /** The complete months the averages are over */
  months: string[];
  total: ExpenseRow & { median: number };
  /** Counted groups largest first, then excluded groups largest first */
  groups: ExpenseGroup[];
  /** Spent so far in the current month, when the range includes it */
  monthToDate: { month: string; amount: number } | null;
};

export const UNCATEGORIZED_ID = 'uncategorized';

/**
 * The complete months of `start`..`end` with transactions to average over:
 * the current month is still running, and months before the first
 * transaction would only pull the average down.
 */
export function countedMonths(
  start: string,
  end: string,
  currentMonth: string,
  earliestMonth: string | null,
): string[] {
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const first = earliestMonth && earliestMonth > start ? earliestMonth : start;
  const last = end < lastComplete ? end : lastComplete;
  return earliestMonth && first <= last
    ? monthUtils.rangeInclusive(first, last)
    : [];
}

/**
 * The months just before `months`, as many of them, when transactions cover
 * all of them; null otherwise.
 */
export function previousMonths(
  months: string[],
  earliestMonth: string | null,
): string[] | null {
  if (months.length === 0 || earliestMonth == null) {
    return null;
  }
  const last = monthUtils.prevMonth(months[0]);
  const first = monthUtils.subMonths(months[0], months.length);
  return first >= earliestMonth ? monthUtils.rangeInclusive(first, last) : null;
}

/**
 * Average monthly spending over `months`, by expense category group. `sums`
 * should cover on-budget accounts only; income categories are left out, and
 * transactions in categories that no longer exist count as uncategorized.
 */
export function computeExpenses({
  months,
  partialMonth = null,
  sums,
  budgets,
  categoryGroups,
  excludedGroups,
}: {
  months: string[];
  /** The current month, when its spending so far should be reported */
  partialMonth?: string | null;
  sums: readonly MonthlyCategorySum[];
  budgets: readonly MonthlyBudget[];
  categoryGroups: readonly CategoryGroupEntity[];
  excludedGroups: ReadonlySet<string>;
}): ExpenseData {
  const column = new Map(months.map((month, i) => [month, i]));
  const expenseGroups = categoryGroups.filter(group => !group.is_income);
  const incomeCategories = new Set(
    categoryGroups
      .filter(group => group.is_income)
      .flatMap(group => (group.categories ?? []).map(c => c.id)),
  );
  const expenseCategories = new Set(
    expenseGroups.flatMap(group => (group.categories ?? []).map(c => c.id)),
  );

  const spentByCategory = new Map<string, number[]>();
  const partialByCategory = new Map<string, number>();
  for (const { category, month, amount } of sums) {
    if (category != null && incomeCategories.has(category)) {
      continue;
    }
    const id =
      category != null && expenseCategories.has(category)
        ? category
        : UNCATEGORIZED_ID;
    // Spending is negative; a refund in the category counts against it
    const spent = -amount;
    const i = column.get(month);
    if (i !== undefined) {
      const history = spentByCategory.get(id) ?? months.map(() => 0);
      history[i] += spent;
      spentByCategory.set(id, history);
    } else if (month === partialMonth) {
      partialByCategory.set(id, (partialByCategory.get(id) ?? 0) + spent);
    }
  }

  function emptyHistory() {
    return months.map(() => 0);
  }

  function sumHistories(histories: number[][]) {
    return months.map((_, i) => sumOf(histories.map(h => h[i])));
  }

  const budgetedByCategory = new Map<string, number>();
  for (const { category, month, amount } of budgets) {
    if (column.has(month) && expenseCategories.has(category)) {
      budgetedByCategory.set(
        category,
        (budgetedByCategory.get(category) ?? 0) + amount,
      );
    }
  }

  function budgetedTotal(categoryIds: string[]) {
    const totals = categoryIds.flatMap(id => budgetedByCategory.get(id) ?? []);
    return totals.length > 0 ? sumOf(totals) : null;
  }

  const groupRows = expenseGroups.map(group => {
    const categories = (group.categories ?? [])
      .filter(c => spentByCategory.has(c.id) || budgetedByCategory.has(c.id))
      .map(c =>
        makeRow(
          c.id,
          c.name,
          spentByCategory.get(c.id) ?? emptyHistory(),
          budgetedTotal([c.id]),
        ),
      );
    return {
      ...makeRow(
        group.id,
        group.name,
        sumHistories(categories.map(c => c.history)),
        budgetedTotal(categories.map(c => c.id)),
      ),
      categories,
      isExcluded: excludedGroups.has(group.id),
    };
  });
  // Uncategorized is a single row rather than a group of them
  const uncategorized = spentByCategory.get(UNCATEGORIZED_ID);
  if (uncategorized) {
    groupRows.push({
      ...makeRow(UNCATEGORIZED_ID, 'Uncategorized', uncategorized, null),
      categories: [],
      isExcluded: excludedGroups.has(UNCATEGORIZED_ID),
    });
  }
  const activeGroups = groupRows.filter(
    group => group.categories.length > 0 || group.id === UNCATEGORIZED_ID,
  );

  const counted = activeGroups.filter(group => !group.isExcluded);
  const totalHistory = sumHistories(counted.map(group => group.history));
  const total = makeRow(
    'total',
    'Total',
    totalHistory,
    budgetedTotal(counted.flatMap(group => group.categories.map(c => c.id))),
  );

  function withShare<Row extends ExpenseRow>(row: Row, isCounted: boolean) {
    return {
      ...row,
      share:
        isCounted && total.average > 0 && row.average > 0
          ? row.average / total.average
          : null,
    };
  }

  const groupIdOfCategory = new Map(
    expenseGroups.flatMap(group =>
      (group.categories ?? []).map(c => [c.id, group.id] as const),
    ),
  );
  const countedPartial = sumOf(
    [...partialByCategory]
      .filter(([id]) => !excludedGroups.has(groupIdOfCategory.get(id) ?? id))
      .map(([, amount]) => amount),
  );

  return {
    months,
    total: { ...withShare(total, true), median: median(totalHistory) },
    groups: activeGroups
      .map(group => ({
        ...withShare(group, !group.isExcluded),
        categories: group.categories
          .map(c => withShare(c, !group.isExcluded))
          .sort(compareRows),
      }))
      .sort(
        (a, b) =>
          Number(a.isExcluded) - Number(b.isExcluded) || compareRows(a, b),
      ),
    monthToDate:
      partialMonth != null
        ? { month: partialMonth, amount: countedPartial }
        : null,
  };
}

function makeRow(
  id: string,
  name: string,
  history: number[],
  budgetedTotal: number | null,
): ExpenseRow {
  return {
    id,
    name,
    history,
    average: averageOf(history),
    budgeted:
      budgetedTotal == null || history.length === 0
        ? null
        : Math.round(budgetedTotal / history.length),
    share: null,
  };
}

/** Largest average spending first */
function compareRows(a: ExpenseRow, b: ExpenseRow) {
  return b.average - a.average;
}

function averageOf(values: number[]) {
  return values.length === 0 ? 0 : Math.round(sumOf(values) / values.length);
}

function median(values: number[]) {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function sumOf(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

export type Runway = {
  /** Months the cash covers at the average; null when nothing is spent */
  months: number | null;
  /** Months it covers at the median month; null when that's nothing */
  monthsAtMedian: number | null;
  /** The month the cash runs out in at the average */
  untilMonth: string | null;
};

/** How long `cash` lasts spending what an average and a median month did. */
export function computeRunway({
  cash,
  average,
  median,
  currentMonth,
}: {
  cash: number;
  average: number;
  median: number;
  currentMonth: string;
}): Runway {
  const months = average > 0 ? Math.max(0, cash / average) : null;
  return {
    months,
    monthsAtMedian: median > 0 ? Math.max(0, cash / median) : null,
    untilMonth:
      months == null
        ? null
        : monthUtils.addMonths(currentMonth, Math.floor(months)),
  };
}
