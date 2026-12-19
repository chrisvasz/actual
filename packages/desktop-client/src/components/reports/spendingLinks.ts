import * as monthUtils from '@actual-app/core/shared/months';
import type { RuleConditionEntity } from '@actual-app/core/types/models';

import { NO_PAYEE_ID, UNCATEGORIZED_ID } from './spendingFlows';

export type SpendingLink = {
  /** The account view to open */
  path: string;
  filterConditions: RuleConditionEntity[];
};

/**
 * Where one row of the spending report's transactions are: the on-budget
 * accounts, or the uncategorized ones, filtered to what `flowSumsQuery`
 * counts for the row, so the register adds up to the row's amount. A row
 * is a category, a payee, or both for a child row. Null for rows without a
 * payee, which no filter can pick out.
 *
 * - The months are the report's, first to last.
 * - Spending never counts a transfer, nor money paid to `taxPayees`.
 * - Uncategorized spending is money going out only.
 * - A payee's spending leaves out `notCounted`, the categories that aren't
 *   spending here: income, giving, and those left out of the report.
 */
export function spendingLink({
  category,
  payee,
  firstMonth,
  lastMonth,
  notCounted,
  taxPayees,
}: {
  /** A category id or `UNCATEGORIZED_ID`; null for all of a payee's */
  category: string | null;
  /** A payee id or `NO_PAYEE_ID`; null for all of a category's */
  payee: string | null;
  firstMonth: string;
  lastMonth: string;
  notCounted: readonly string[];
  taxPayees: readonly string[];
}): SpendingLink | null {
  if (payee === NO_PAYEE_ID) {
    return null;
  }
  const isUncategorized = category === UNCATEGORIZED_ID;
  const conditions: RuleConditionEntity[] = [
    {
      field: 'date',
      op: 'isbetween',
      value: {
        num1: monthUtils.firstDayOfMonth(firstMonth),
        num2: monthUtils.lastDayOfMonth(lastMonth),
      },
      type: 'date',
    },
  ];
  if (category != null && !isUncategorized) {
    conditions.push({
      field: 'category',
      op: 'is',
      value: category,
      type: 'id',
    });
  }
  if (payee != null) {
    conditions.push({ field: 'payee', op: 'is', value: payee, type: 'id' });
  } else if (taxPayees.length > 0) {
    conditions.push({
      field: 'payee',
      op: 'notOneOf',
      value: [...taxPayees],
      type: 'id',
    });
  }
  if (category == null && notCounted.length > 0) {
    conditions.push({
      field: 'category',
      op: 'notOneOf',
      value: [...notCounted],
      type: 'id',
    });
  }
  if (isUncategorized) {
    conditions.push({
      field: 'amount',
      op: 'gt',
      value: 0,
      options: { outflow: true },
      type: 'number',
    });
  }
  // The report counts no transfers. A payee picked out is never a
  // transfer's, as the report leaves those out.
  if (payee == null || isUncategorized) {
    conditions.push({
      field: 'transfer',
      op: 'is',
      value: false,
      type: 'boolean',
    });
  }

  return {
    path: isUncategorized ? '/accounts/uncategorized' : '/accounts/onbudget',
    filterConditions: conditions,
  };
}
