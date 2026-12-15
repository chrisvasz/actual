import * as monthUtils from '@actual-app/core/shared/months';
import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { PAYCHECK_ID, UNCATEGORIZED_ID } from './spendingFlows';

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
  /** Spent so far in the current month; 0 when the range doesn't reach it */
  monthToDate: number;
  /**
   * Budgeted in each counted month, then the current month when the range
   * reaches it; null when nothing was budgeted
   */
  budgetHistory: number[] | null;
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

export { PAYCHECK_ID, UNCATEGORIZED_ID };

/** Cash paid to the tax payees from on-budget accounts */
export const TAXES_ID = 'taxes';
/** Cash paid from on-budget accounts to off-budget debts, like a mortgage */
export const DEBT_PAYMENTS_ID = 'debt-payments';

/** Money going out that isn't in any category, each a single row */
export const OUTSIDE_ROWS: readonly { id: string; name: string }[] = [
  { id: UNCATEGORIZED_ID, name: 'Uncategorized' },
  { id: PAYCHECK_ID, name: 'Paycheck deductions' },
  { id: TAXES_ID, name: 'Taxes' },
  { id: DEBT_PAYMENTS_ID, name: 'Debt payments' },
];
const OUTSIDE_IDS = new Set(OUTSIDE_ROWS.map(({ id }) => id));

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
 * Average monthly cash going out over `months`, by expense category group.
 * `sums` are by category and month, as `toMonthlyCategorySums` gives them;
 * income categories are left out, transactions in categories that no longer
 * exist count as uncategorized, and each of `OUTSIDE_ROWS` is a row of its
 * own.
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
  // The counted months, then the current month when it's reported
  const columns = partialMonth != null ? [...months, partialMonth] : months;
  const column = new Map(columns.map((month, i) => [month, i]));
  const expenseGroups = categoryGroups.filter(group => !group.is_income);
  const incomeCategories = new Set(
    categoryGroups
      .filter(group => group.is_income)
      .flatMap(group => (group.categories ?? []).map(c => c.id)),
  );
  const expenseCategories = new Set(
    expenseGroups.flatMap(group => (group.categories ?? []).map(c => c.id)),
  );

  function emptyColumns() {
    return columns.map(() => 0);
  }

  function sumColumns(rows: number[][]) {
    return columns.map((_, i) => sumOf(rows.map(row => row[i])));
  }

  const spentByCategory = new Map<string, number[]>();
  for (const { category, month, amount } of sums) {
    const i = column.get(month);
    if (
      i === undefined ||
      (category != null && incomeCategories.has(category))
    ) {
      continue;
    }
    const id =
      category != null &&
      (OUTSIDE_IDS.has(category) || expenseCategories.has(category))
        ? category
        : UNCATEGORIZED_ID;
    const spent = spentByCategory.get(id) ?? emptyColumns();
    // Spending is negative; a refund in the category counts against it
    spent[i] -= amount;
    spentByCategory.set(id, spent);
  }

  const budgetByCategory = new Map<string, number[]>();
  for (const { category, month, amount } of budgets) {
    const i = column.get(month);
    if (i !== undefined && expenseCategories.has(category)) {
      const budget = budgetByCategory.get(category) ?? emptyColumns();
      budget[i] += amount;
      budgetByCategory.set(category, budget);
    }
  }

  function budgetOf(categoryIds: string[]) {
    const budgets = categoryIds
      .map(id => budgetByCategory.get(id))
      .filter(budget => budget != null);
    return budgets.length > 0 ? sumColumns(budgets) : null;
  }

  function makeRow(
    id: string,
    name: string,
    spent: number[],
    budget: number[] | null,
  ): ExpenseRow {
    const history = spent.slice(0, months.length);
    const countedBudget = budget?.slice(0, months.length);
    return {
      id,
      name,
      history,
      monthToDate: partialMonth != null ? spent[months.length] : 0,
      budgetHistory: budget,
      average: averageOf(history),
      budgeted:
        countedBudget && countedBudget.length > 0
          ? averageOf(countedBudget)
          : null,
      share: null,
    };
  }

  const groupRows = expenseGroups.map(group => {
    const categoryIds = (group.categories ?? [])
      .filter(c => spentByCategory.has(c.id) || budgetByCategory.has(c.id))
      .map(c => c.id);
    const categories = (group.categories ?? [])
      .filter(c => categoryIds.includes(c.id))
      .map(c =>
        makeRow(
          c.id,
          c.name,
          spentByCategory.get(c.id) ?? emptyColumns(),
          budgetOf([c.id]),
        ),
      );
    return {
      ...makeRow(
        group.id,
        group.name,
        sumColumns(categories.map(c => [...c.history, c.monthToDate])),
        budgetOf(categoryIds),
      ),
      categories,
      isExcluded: excludedGroups.has(group.id),
    };
  });
  // Money outside any category is a single row rather than a group
  for (const { id, name } of OUTSIDE_ROWS) {
    const spent = spentByCategory.get(id);
    if (spent) {
      groupRows.push({
        ...makeRow(id, name, spent, null),
        categories: [],
        isExcluded: excludedGroups.has(id),
      });
    }
  }
  const activeGroups = groupRows.filter(
    group => group.categories.length > 0 || OUTSIDE_IDS.has(group.id),
  );

  const counted = activeGroups.filter(group => !group.isExcluded);
  const total = makeRow(
    'total',
    'Total',
    sumColumns(counted.map(group => [...group.history, group.monthToDate])),
    budgetOf(counted.flatMap(group => group.categories.map(c => c.id))),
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

  return {
    months,
    total: { ...withShare(total, true), median: median(total.history) },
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
        ? { month: partialMonth, amount: total.monthToDate }
        : null,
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
