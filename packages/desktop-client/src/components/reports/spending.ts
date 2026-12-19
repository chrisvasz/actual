import type { CategoryGroupEntity } from '@actual-app/core/types/models';

import { flowCategoryName, NO_PAYEE_ID } from './spendingFlows';
import type { FlowLine } from './spendingFlows';

export type SpendingItem = {
  id: string;
  name: string;
  /** Spent, net of refunds; negative when refunds outweighed it */
  amount: number;
  /**
   * Part of what the parent's rows spent, or all rows at the top level; 0
   * for a row that refunds outweighed
   */
  share: number;
  /** Spent in each of the months, net of refunds */
  history: number[];
};

export type SpendingGroup = SpendingItem & {
  /** The payees of a category, or the categories of a payee, largest first */
  children: SpendingItem[];
};

export type SpendingBreakdown = {
  /** All spending, net of refunds: Income split's spending */
  total: number;
  /** All spending in each of the months, net of refunds */
  history: number[];
  /** Largest first, so any that refunds outweighed come last */
  groups: SpendingGroup[];
};

export type SpendingData = {
  byCategory: SpendingBreakdown;
  byPayee: SpendingBreakdown;
};

/**
 * Spending over `months` by category with each category's payees, and by
 * payee with each payee's categories. `lines` are the shared flows'
 * spending, so the total is the same on every report.
 */
export function computeSpending({
  months,
  lines,
  categoryGroups,
  payeeNames,
}: {
  months: readonly string[];
  lines: readonly FlowLine[];
  categoryGroups: readonly CategoryGroupEntity[];
  payeeNames: ReadonlyMap<string, string>;
}): SpendingData {
  const categoryNames = new Map<string, string>();
  for (const group of categoryGroups) {
    for (const category of group.categories ?? []) {
      categoryNames.set(category.id, category.name);
    }
  }
  const categoryName = (id: string) => flowCategoryName(id, categoryNames);
  const payeeName = (id: string) =>
    id === NO_PAYEE_ID ? 'No payee' : (payeeNames.get(id) ?? 'Unknown payee');

  const monthIndex = new Map(months.map((month, i) => [month, i]));
  const byCategory: Totals = new Map();
  const byPayee: Totals = new Map();
  for (const { category, payee, month, amount } of lines) {
    const i = monthIndex.get(month);
    if (i == null) {
      continue;
    }
    add(byCategory, category, payee, i, amount, months.length);
    add(byPayee, payee, category, i, amount, months.length);
  }

  return {
    byCategory: breakdown(byCategory, categoryName, payeeName, months.length),
    byPayee: breakdown(byPayee, payeeName, categoryName, months.length),
  };
}

/** Each month's spending by an outer id, then an inner one */
type Totals = Map<string, Map<string, number[]>>;

function add(
  totals: Totals,
  outer: string,
  inner: string,
  month: number,
  amount: number,
  monthCount: number,
) {
  let children = totals.get(outer);
  if (!children) {
    children = new Map();
    totals.set(outer, children);
  }
  const history = children.get(inner) ?? new Array<number>(monthCount).fill(0);
  history[month] += amount;
  children.set(inner, history);
}

function breakdown(
  totals: Totals,
  outerName: (id: string) => string,
  innerName: (id: string) => string,
  monthCount: number,
): SpendingBreakdown {
  const groups = [...totals]
    .map(([id, children]) => {
      const childItems = [...children]
        .map(([childId, history]) => ({
          id: childId,
          name: innerName(childId),
          amount: sumOf(history),
          share: 0,
          history,
        }))
        .filter(child => child.amount !== 0);
      setShares(childItems);
      const history = sumHistories([...children.values()], monthCount);
      return {
        id,
        name: outerName(id),
        amount: sumOf(history),
        share: 0,
        history,
        children: sortItems(childItems),
      };
    })
    .filter(group => group.amount !== 0);
  setShares(groups);
  // From every row, even those that netted to nothing in the range
  const history = sumHistories(
    [...totals.values()].flatMap(children => [...children.values()]),
    monthCount,
  );
  return { total: sumOf(history), history, groups: sortItems(groups) };
}

/**
 * Each item's part of what the items spent, so the shares of those that
 * spent add up to 100%; those that refunds outweighed have none.
 */
function setShares(items: SpendingItem[]) {
  const spent = sumOf(items.map(item => Math.max(0, item.amount)));
  for (const item of items) {
    item.share = spent > 0 && item.amount > 0 ? item.amount / spent : 0;
  }
}

function sumHistories(histories: number[][], monthCount: number): number[] {
  return histories.reduce(
    (sum, history) => sum.map((amount, i) => amount + history[i]),
    new Array<number>(monthCount).fill(0),
  );
}

function sortItems<T extends SpendingItem>(items: T[]): T[] {
  return items.sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
  );
}

function sumOf(values: readonly number[]) {
  return values.reduce((total, value) => total + value, 0);
}

/**
 * The categories `excluded` leaves out: those picked one by one, and every
 * category of a picked group.
 */
export function excludedCategories(
  categoryGroups: readonly CategoryGroupEntity[],
  excluded: ReadonlySet<string>,
): Set<string> {
  const categories = new Set<string>();
  for (const group of categoryGroups) {
    for (const category of group.categories ?? []) {
      if (excluded.has(group.id) || excluded.has(category.id)) {
        categories.add(category.id);
      }
    }
  }
  return categories;
}

/**
 * `excluded` with a group or category id toggled. Picking a group takes the
 * place of picking its categories; unpicking one category of a picked group
 * leaves out the group's other categories one by one instead.
 */
export function toggleExcluded(
  categoryGroups: readonly CategoryGroupEntity[],
  excluded: ReadonlySet<string>,
  id: string,
): string[] {
  const next = new Set(excluded);
  const group = categoryGroups.find(g => g.id === id);
  if (group) {
    const ids = (group.categories ?? []).map(category => category.id);
    if (!next.delete(id)) {
      next.add(id);
    }
    for (const categoryId of ids) {
      next.delete(categoryId);
    }
    return [...next];
  }
  const parent = categoryGroups.find(g =>
    (g.categories ?? []).some(category => category.id === id),
  );
  if (parent && next.has(parent.id)) {
    next.delete(parent.id);
    for (const category of parent.categories ?? []) {
      if (category.id !== id) {
        next.add(category.id);
      }
    }
  } else if (!next.delete(id)) {
    next.add(id);
  }
  return [...next];
}
