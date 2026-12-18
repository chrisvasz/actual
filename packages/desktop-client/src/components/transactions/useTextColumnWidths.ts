import { useMemo } from 'react';

import { isPreviewId } from '@actual-app/core/shared/transactions';
import { titleFirst } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  CategoryGroupEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

import { getStatusLabel } from '#util/schedule';

export type TextColumnWidths = {
  account: number;
  category: number;
};

// Longer names truncate with an ellipsis.
export const MAX_TEXT_COLUMN_WIDTH = 240;
// Cells pad their text by 5px on each side.
const CELL_PADDING = 10;
// The header button's padding and the sort arrow shown on the sorted column.
const HEADER_EXTRA = 30;
// The padding and border of the split button, which parents and schedule
// previews always render, even when empty.
const SPLIT_BUTTON_EXTRA = 10;
const SPLIT_CHEVRON = 14;
// A schedule status badge's horizontal padding and margin.
const STATUS_BADGE_EXTRA = 24;

type Font = '' | 'italic' | 'italic 300';

let canvasContext: CanvasRenderingContext2D | null | undefined;
let fontFamily = '';

function measureTextWidth(text: string, font: Font = '') {
  if (canvasContext === undefined) {
    canvasContext = document.createElement('canvas').getContext('2d');
    fontFamily = getComputedStyle(document.body).fontFamily;
  }
  if (!canvasContext) {
    // jsdom has no canvas; estimate there.
    return text.length * 7;
  }
  canvasContext.font = `${font} 13px ${fontFamily}`;
  return canvasContext.measureText(text).width;
}

function fitColumnWidth(header: string, contentWidths: number[]) {
  const widest = Math.max(
    measureTextWidth(header) + HEADER_EXTRA,
    ...contentWidths,
  );
  return Math.min(MAX_TEXT_COLUMN_WIDTH, Math.ceil(widest));
}

function textWidth(text: string, font: Font = '') {
  return measureTextWidth(text, font) + CELL_PADDING;
}

// What the category cell shows for a transaction, besides its category name.
function categoryLabelWidth(
  transaction: TransactionEntity,
  offBudgetAccountIds: Set<string>,
) {
  const isChild = transaction.parent_id != null;
  if (isPreviewId(transaction.id) && !isChild) {
    const badge =
      measureTextWidth(
        titleFirst(getStatusLabel(String(transaction.category ?? ''))),
      ) + STATUS_BADGE_EXTRA;
    return (
      badge + SPLIT_BUTTON_EXTRA + (transaction.is_parent ? SPLIT_CHEVRON : 0)
    );
  }
  if (transaction.is_parent) {
    return (
      SPLIT_BUTTON_EXTRA + SPLIT_CHEVRON + measureTextWidth('Split', 'italic')
    );
  }
  if (offBudgetAccountIds.has(transaction.account)) {
    return textWidth('Off budget', 'italic 300');
  }
  if (transaction.transfer_id) {
    // A transfer that has a category shows "Needs Repair" when both accounts
    // are on budget, or its category name otherwise.
    return textWidth(
      transaction.category ? 'Needs Repair' : 'Transfer',
      'italic 300',
    );
  }
  return 0;
}

// Each column fits its header and the widest thing it shows: account names
// for the account column, and, among the loaded transactions, category names,
// split buttons, schedule badges, and transfer and off-budget labels for the
// category column.
export function useTextColumnWidths(
  accounts: AccountEntity[],
  categoryGroups: CategoryGroupEntity[],
  transactions: TransactionEntity[],
): TextColumnWidths {
  return useMemo(() => {
    const offBudgetAccountIds = new Set(
      accounts.filter(account => account.offbudget).map(account => account.id),
    );
    const usedCategoryIds = new Set(transactions.map(t => t.category));
    const categoryNameWidths = categoryGroups
      .flatMap(group => group.categories ?? [])
      .filter(category => usedCategoryIds.has(category.id))
      .map(category => textWidth(category.name));
    const categoryLabelWidths = transactions.map(t =>
      categoryLabelWidth(t, offBudgetAccountIds),
    );

    return {
      account: fitColumnWidth(
        'Account',
        accounts.map(account => textWidth(account.name)),
      ),
      category: fitColumnWidth('Category', [
        ...categoryNameWidths,
        ...categoryLabelWidths,
      ]),
    };
  }, [accounts, categoryGroups, transactions]);
}
