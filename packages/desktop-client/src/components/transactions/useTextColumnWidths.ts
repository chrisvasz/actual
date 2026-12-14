import { useMemo } from 'react';

import type {
  AccountEntity,
  CategoryGroupEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

export type TextColumnWidths = {
  account: number;
  category: number;
};

// Wide enough for the header and everything the category cell shows besides
// a name: "Needs Repair", "Off budget", or a schedule's status badge and
// split chevron.
export const MIN_TEXT_COLUMN_WIDTH = 130;
// Longer names truncate with an ellipsis.
export const MAX_TEXT_COLUMN_WIDTH = 240;
// Cells pad their text by 5px on each side.
const CELL_PADDING = 10;

let canvasContext: CanvasRenderingContext2D | null | undefined;

function measureTextWidth(text: string) {
  if (canvasContext === undefined) {
    canvasContext = document.createElement('canvas').getContext('2d');
    if (canvasContext) {
      canvasContext.font = `13px ${getComputedStyle(document.body).fontFamily}`;
    }
  }
  // jsdom has no canvas; estimate there.
  return canvasContext
    ? canvasContext.measureText(text).width
    : text.length * 7;
}

function fitColumnWidth(names: Iterable<string>) {
  let widest = 0;
  for (const name of names) {
    widest = Math.max(widest, measureTextWidth(name));
  }
  return Math.min(
    MAX_TEXT_COLUMN_WIDTH,
    Math.max(MIN_TEXT_COLUMN_WIDTH, Math.ceil(widest + CELL_PADDING)),
  );
}

// The account column fits the longest account name; the category column fits
// the longest category name among the loaded transactions.
export function useTextColumnWidths(
  accounts: AccountEntity[],
  categoryGroups: CategoryGroupEntity[],
  transactions: TransactionEntity[],
): TextColumnWidths {
  return useMemo(() => {
    const usedCategoryIds = new Set(transactions.map(t => t.category));
    const usedCategoryNames = categoryGroups
      .flatMap(group => group.categories ?? [])
      .filter(category => usedCategoryIds.has(category.id))
      .map(category => category.name);

    return {
      account: fitColumnWidth(accounts.map(account => account.name)),
      category: fitColumnWidth(usedCategoryNames),
    };
  }, [accounts, categoryGroups, transactions]);
}
