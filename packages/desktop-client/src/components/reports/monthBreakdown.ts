import type { ExpenseData, ExpenseRow } from './expenses';
import { NO_PAYEE_ID, UNCATEGORIZED_ID } from './spendingFlows';
import type { FlowLine } from './spendingFlows';

/** Which transactions a row sums; null for any */
export type BreakdownTarget = {
  group: string;
  /** A category id or `UNCATEGORIZED_ID` */
  category: string | null;
  /** A payee id or `NO_PAYEE_ID` */
  payee: string | null;
};

export type BreakdownRow = {
  /** Unique among all the rows */
  key: string;
  name: string;
  target: BreakdownTarget;
  /** Spent in the month, net of refunds */
  spent: number;
  /** Spent per counted month on average */
  average: number;
  /** A group's categories, or a category's payees */
  children: BreakdownRow[];
};

/**
 * Where one month's spending went: the counted groups, their categories and
 * those categories' payees, each largest first. Groups and categories come
 * from `data`, so they add up to the month's bar; `lines` are the
 * transactions `data` was made from, without any in income categories. Groups and categories with nothing
 * spent stay in when they usually have some, payees only when they were
 * paid that month.
 */
export function computeMonthBreakdown({
  data,
  lines,
  month,
  payeeNames,
}: {
  data: ExpenseData;
  lines: readonly FlowLine[];
  month: string;
  payeeNames: ReadonlyMap<string, string>;
}): BreakdownRow[] {
  const index = data.months.indexOf(month);
  const counted = new Set(data.months);
  const known = new Set(
    data.groups.flatMap(group => group.categories.map(c => c.id)),
  );

  const payeeTotals = new Map<
    string,
    Map<string, { spent: number; counted: number }>
  >();
  for (const line of lines) {
    // As in `computeExpenses`
    const category = known.has(line.category)
      ? line.category
      : UNCATEGORIZED_ID;
    const payees = payeeTotals.get(category) ?? new Map();
    const totals = payees.get(line.payee) ?? { spent: 0, counted: 0 };
    if (line.month === month) {
      totals.spent += line.amount;
    }
    if (counted.has(line.month)) {
      totals.counted += line.amount;
    }
    payees.set(line.payee, totals);
    payeeTotals.set(category, payees);
  }

  function spentIn(row: ExpenseRow) {
    return index >= 0 ? row.history[index] : row.monthToDate;
  }

  function payeeRows(group: string, category: string): BreakdownRow[] {
    return sortRows(
      [...(payeeTotals.get(category) ?? [])]
        .filter(([, totals]) => totals.spent !== 0)
        .map(([payee, totals]) => ({
          key: `${category}/${payee}`,
          name:
            payee === NO_PAYEE_ID
              ? 'No payee'
              : (payeeNames.get(payee) ?? 'Unknown payee'),
          target: { group, category, payee },
          spent: totals.spent,
          average:
            counted.size > 0 ? Math.round(totals.counted / counted.size) : 0,
          children: [],
        })),
    );
  }

  return sortRows(
    data.groups
      .filter(group => !group.isExcluded)
      .map(group => ({
        key: group.id,
        name: group.name,
        target: {
          group: group.id,
          category: group.id === UNCATEGORIZED_ID ? UNCATEGORIZED_ID : null,
          payee: null,
        },
        spent: spentIn(group),
        average: group.average,
        children:
          group.id === UNCATEGORIZED_ID
            ? payeeRows(group.id, UNCATEGORIZED_ID)
            : sortRows(
                group.categories.map(category => ({
                  key: category.id,
                  name: category.name,
                  target: {
                    group: group.id,
                    category: category.id,
                    payee: null,
                  },
                  spent: spentIn(category),
                  average: category.average,
                  children: payeeRows(group.id, category.id),
                })),
              ),
      })),
  );
}

/** Leaves out rows with nothing to show, then sorts largest first */
function sortRows(rows: BreakdownRow[]): BreakdownRow[] {
  return rows
    .filter(row => row.spent !== 0 || row.average !== 0)
    .sort(
      (a, b) =>
        b.spent - a.spent ||
        b.average - a.average ||
        a.name.localeCompare(b.name),
    );
}
