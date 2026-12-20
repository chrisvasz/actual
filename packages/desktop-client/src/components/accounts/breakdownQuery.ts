import { Query } from '@actual-app/core/shared/query';
import type { RuleConditionEntity } from '@actual-app/core/types/models';

/** What the filtered transactions' total is broken down by */
export type BreakdownGrouping = 'payee' | 'category' | 'month';

/**
 * One group's share of the filtered total: a payee or category id (null for
 * transactions without one), or a month as `YYYY-MM`.
 */
export type BreakdownRow = {
  key: string | null;
  total: number;
  count: number;
};

const GROUP_EXPRESSIONS = {
  payee: 'payee',
  category: 'category',
  month: { $month: '$date' },
} as const;

/**
 * The register's rows query summed per payee, category or month. Each part
 * of a split counts on its own, so a split's parts land under their own
 * payee or category rather than all under the parent's. The register's
 * sort is dropped: the rows are ranked by `rankBreakdown` instead.
 */
export function makeBreakdownQuery(
  rowsQuery: Query,
  grouping: BreakdownGrouping,
): Query {
  const expression = GROUP_EXPRESSIONS[grouping];
  return new Query({ ...rowsQuery.serialize(), orderExpressions: [] })
    .options({ splits: 'inline' })
    .groupBy(expression)
    .select([
      { key: expression },
      { total: { $sum: '$amount' } },
      { count: { $count: '$id' } },
    ]);
}

/**
 * Months newest first; payees and categories by the size of their total,
 * spending and income alike, largest first.
 */
export function rankBreakdown(
  rows: readonly BreakdownRow[],
  grouping: BreakdownGrouping,
): BreakdownRow[] {
  if (grouping === 'month') {
    return [...rows].sort((a, b) => (b.key ?? '').localeCompare(a.key ?? ''));
  }
  return [...rows].sort(
    (a, b) =>
      Math.abs(b.total) - Math.abs(a.total) ||
      (a.key ?? '').localeCompare(b.key ?? ''),
  );
}

/**
 * The filter that narrows the register to one breakdown row, or null for
 * transactions without a payee or category, which no filter picks out.
 */
export function conditionForBreakdownRow(
  grouping: BreakdownGrouping,
  key: string | null,
): RuleConditionEntity | null {
  if (key == null) {
    return null;
  }
  switch (grouping) {
    case 'payee':
      return { field: 'payee', op: 'is', value: key, type: 'id' };
    case 'category':
      return { field: 'category', op: 'is', value: key, type: 'id' };
    default:
      return {
        field: 'date',
        op: 'is',
        value: key,
        options: { month: true },
        type: 'date',
      };
  }
}
