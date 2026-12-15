import type { CategoryGroupEntity } from '@actual-app/core/types/models';

/**
 * On-budget transactions with one category and payee in one `yyyy-MM`
 * month, summed, as `flowSumsQuery` picks them. A null category is
 * uncategorized; a null payee is no payee.
 */
export type FlowSum = {
  category: string | null;
  payee: string | null;
  month: string;
  amount: number;
};

/** A month's total of some amounts, positive for money coming in */
export type MonthlyAmount = {
  /** `yyyy-MM` */
  month: string;
  amount: number;
};

/** A payee's total in a month, positive for money coming in */
export type PayeeMonthlyAmount = MonthlyAmount & { payee: string | null };

/**
 * How one month's income divided up. The four parts add up to income.
 */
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
   * What income left after taxes, giving and spending; negative when more
   * went out than came in
   */
  saving: number;
};

/**
 * Money spent or given in one month with one category and payee; positive
 * when spent, negative when refunds outweighed it.
 */
export type FlowLine = {
  /** A category id, `UNCATEGORIZED_ID` or `PAYCHECK_ID` */
  category: string;
  /** A payee id or `NO_PAYEE_ID` */
  payee: string;
  month: string;
  amount: number;
};

export type Flows = {
  /** Every month with money in or out, keyed `yyyy-MM` */
  byMonth: ReadonlyMap<string, SplitRow>;
  spending: readonly FlowLine[];
  giving: readonly FlowLine[];
};

/** Money going out without a category, or in one that no longer exists */
export const UNCATEGORIZED_ID = 'uncategorized';
/** Money going out of the paycheck accounts, like health premiums */
export const PAYCHECK_ID = 'paycheck';
export const NO_PAYEE_ID = 'no-payee';

/** The name of a category id from `FlowLine`, or of the ids standing in for one */
export function flowCategoryName(
  id: string,
  categoryNames: ReadonlyMap<string, string>,
): string {
  return id === UNCATEGORIZED_ID
    ? 'Uncategorized'
    : id === PAYCHECK_ID
      ? 'Paycheck deductions'
      : (categoryNames.get(id) ?? 'Uncategorized');
}

/**
 * Sorts every dollar into income, taxes, giving, spending and saving, the
 * one definition all the spending reports share:
 *
 * - Income categories are income, along with the gross pay coming into
 *   paycheck accounts.
 * - What went to the tax payees, in any account, is taxes.
 * - The giving groups' categories are giving.
 * - Every other expense category is spending, and so is uncategorized money
 *   going out, money in a category that no longer exists, and money going
 *   out of the paycheck accounts other than to taxes and transfers, like
 *   health premiums.
 * - Saving is what's left: money kept on budget, and money moved to
 *   off-budget accounts like investments or a loan's principal, which
 *   `sums` leaves out whatever its category.
 */
export function classifyFlows({
  sums,
  taxes = [],
  paycheckIn = [],
  paycheckOut = [],
  categoryGroups,
  givingGroups,
}: {
  sums: readonly FlowSum[];
  taxes?: readonly MonthlyAmount[];
  paycheckIn?: readonly MonthlyAmount[];
  paycheckOut?: readonly PayeeMonthlyAmount[];
  categoryGroups: readonly CategoryGroupEntity[];
  givingGroups: ReadonlySet<string>;
}): Flows {
  const partOf = new Map<string, 'income' | 'giving' | 'spending'>();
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

  const byMonth = new Map<string, SplitRow>();
  function rowOf(month: string) {
    let row = byMonth.get(month);
    if (!row) {
      row = emptyRow();
      byMonth.set(month, row);
    }
    return row;
  }
  const spending: FlowLine[] = [];
  const giving: FlowLine[] = [];

  for (const { category, payee, month, amount } of sums) {
    const known = category != null ? partOf.get(category) : undefined;
    const row = rowOf(month);
    if (known === 'income') {
      row.income += amount;
      continue;
    }
    // Money goes out negative; spending and giving count up positive
    const line = {
      category: category != null && known ? category : UNCATEGORIZED_ID,
      payee: payee ?? NO_PAYEE_ID,
      month,
      amount: -amount,
    };
    if (known === 'giving') {
      row.giving += line.amount;
      giving.push(line);
    } else {
      row.spending += line.amount;
      spending.push(line);
    }
  }
  for (const { month, amount } of taxes) {
    rowOf(month).taxes -= amount;
  }
  for (const { month, amount } of paycheckIn) {
    rowOf(month).income += amount;
  }
  for (const { payee, month, amount } of paycheckOut) {
    rowOf(month).spending -= amount;
    spending.push({
      category: PAYCHECK_ID,
      payee: payee ?? NO_PAYEE_ID,
      month,
      amount: -amount,
    });
  }
  for (const row of byMonth.values()) {
    row.saving = row.income - row.taxes - row.giving - row.spending;
  }

  return { byMonth, spending, giving };
}

/**
 * `lines` summed by category and month, as on-budget transactions are:
 * negative for money going out.
 */
export function toMonthlyCategorySums(lines: readonly FlowLine[]): {
  category: string;
  month: string;
  amount: number;
}[] {
  const sums = new Map<
    string,
    { category: string; month: string; amount: number }
  >();
  for (const { category, month, amount } of lines) {
    const key = `${category}:${month}`;
    const sum = sums.get(key) ?? { category, month, amount: 0 };
    sum.amount -= amount;
    sums.set(key, sum);
  }
  return [...sums.values()];
}

export function emptyRow(): SplitRow {
  return { income: 0, taxes: 0, giving: 0, spending: 0, saving: 0 };
}
