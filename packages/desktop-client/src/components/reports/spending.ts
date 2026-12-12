import type { CategoryGroupEntity } from '@actual-app/core/types/models';

/**
 * On-budget transactions with one category and payee, summed. A null
 * category is uncategorized; a null payee is no payee.
 */
export type CategoryPayeeSum = {
  category: string | null;
  payee: string | null;
  amount: number;
};

export type SpendingItem = {
  id: string;
  name: string;
  /** Spent, net of refunds; positive */
  amount: number;
  /** Part of the parent's spending, or of all spending at the top level */
  share: number;
};

export type SpendingGroup = SpendingItem & {
  /** The payees of a category, or the categories of a payee, largest first */
  children: SpendingItem[];
};

export type SpendingBreakdown = {
  total: number;
  /** Largest first; only what was spent on, net of refunds */
  groups: SpendingGroup[];
};

export type SpendingData = {
  byCategory: SpendingBreakdown;
  byPayee: SpendingBreakdown;
};

export const UNCATEGORIZED_ID = 'uncategorized';
export const NO_PAYEE_ID = 'no-payee';

/**
 * Spending by category with each category's payees, and by payee with each
 * payee's categories. Income categories aren't spending, and neither are
 * those in `excludedGroups`, like the groups counted as saving.
 */
export function computeSpending({
  sums,
  categoryGroups,
  excludedGroups,
  payeeNames,
}: {
  sums: readonly CategoryPayeeSum[];
  categoryGroups: readonly CategoryGroupEntity[];
  excludedGroups: ReadonlySet<string>;
  payeeNames: ReadonlyMap<string, string>;
}): SpendingData {
  const categoryNames = new Map<string, string>();
  for (const group of categoryGroups) {
    if (group.is_income || excludedGroups.has(group.id)) {
      continue;
    }
    for (const category of group.categories ?? []) {
      categoryNames.set(category.id, category.name);
    }
  }

  const byCategory = new Map<string, Map<string, number>>();
  const byPayee = new Map<string, Map<string, number>>();
  for (const sum of sums) {
    if (sum.category != null && !categoryNames.has(sum.category)) {
      continue;
    }
    const categoryId = sum.category ?? UNCATEGORIZED_ID;
    const payeeId = sum.payee ?? NO_PAYEE_ID;
    // Transactions are negative when money goes out
    const spent = -sum.amount;
    add(byCategory, categoryId, payeeId, spent);
    add(byPayee, payeeId, categoryId, spent);
  }

  const categoryName = (id: string) =>
    id === UNCATEGORIZED_ID
      ? 'Uncategorized'
      : (categoryNames.get(id) ?? 'Unknown category');
  const payeeName = (id: string) =>
    id === NO_PAYEE_ID ? 'No payee' : (payeeNames.get(id) ?? 'Unknown payee');

  return {
    byCategory: breakdown(byCategory, categoryName, payeeName),
    byPayee: breakdown(byPayee, payeeName, categoryName),
  };
}

function add(
  totals: Map<string, Map<string, number>>,
  outer: string,
  inner: string,
  amount: number,
) {
  let children = totals.get(outer);
  if (!children) {
    children = new Map();
    totals.set(outer, children);
  }
  children.set(inner, (children.get(inner) ?? 0) + amount);
}

function breakdown(
  totals: Map<string, Map<string, number>>,
  outerName: (id: string) => string,
  innerName: (id: string) => string,
): SpendingBreakdown {
  const groups = [...totals]
    .map(([id, children]) => {
      const amount = sumOf([...children.values()]);
      return {
        id,
        name: outerName(id),
        amount,
        share: 0,
        children: sortItems(
          [...children]
            .filter(([, childAmount]) => childAmount > 0)
            .map(([childId, childAmount]) => ({
              id: childId,
              name: innerName(childId),
              amount: childAmount,
              share: amount > 0 ? childAmount / amount : 0,
            })),
        ),
      };
    })
    // Refunds can outweigh spending; what's left isn't spending
    .filter(group => group.amount > 0);
  const total = sumOf(groups.map(group => group.amount));
  for (const group of groups) {
    group.share = group.amount / total;
  }
  return { total, groups: sortItems(groups) };
}

function sortItems<T extends SpendingItem>(items: T[]): T[] {
  return items.sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
  );
}

function sumOf(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
