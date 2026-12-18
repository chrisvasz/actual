import type {
  AccountEntity,
  CategoryGroupEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { renderHook } from '@testing-library/react';

import {
  MAX_TEXT_COLUMN_WIDTH,
  useTextColumnWidths,
} from './useTextColumnWidths';

function account(name: string) {
  return { id: name, name } as AccountEntity;
}

function categoryGroup(names: string[]) {
  return {
    id: 'group',
    name: 'Group',
    categories: names.map(name => ({ id: name, name, group: 'group' })),
  } as CategoryGroupEntity;
}

function transaction(
  category: string,
  fields: Partial<TransactionEntity> = {},
) {
  return { id: category, category, ...fields } as TransactionEntity;
}

// jsdom has no canvas, so text measures 7px per character.
const ACCOUNT_HEADER_WIDTH = 'Account'.length * 7 + 30;
const CATEGORY_HEADER_WIDTH = 'Category'.length * 7 + 30;

const longName = 'Joint Checking Account Primary';

describe('useTextColumnWidths', () => {
  it('fits the header when names are short', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths(
        [account('Bank')],
        [categoryGroup(['Food'])],
        [transaction('Food')],
      ),
    );

    expect(result.current).toEqual({
      account: ACCOUNT_HEADER_WIDTH,
      category: CATEGORY_HEADER_WIDTH,
    });
  });

  it('widens to fit the longest name', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths(
        [account('Bank'), account(longName)],
        [categoryGroup(['Food', longName])],
        [transaction(longName)],
      ),
    );

    const nameWidth = longName.length * 7 + 10;
    expect(result.current).toEqual({ account: nameWidth, category: nameWidth });
  });

  it('only sizes the category column for categories in use', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths(
        [],
        [categoryGroup(['Food', longName])],
        [transaction('Food')],
      ),
    );

    expect(result.current.category).toBe(CATEGORY_HEADER_WIDTH);
  });

  it('fits the labels shown in place of a category', () => {
    const offBudget = { id: 'off', name: 'Car', offbudget: 1 } as AccountEntity;
    const { result } = renderHook(() =>
      useTextColumnWidths(
        [offBudget],
        [],
        [
          transaction('', { id: 'a', account: 'off' }),
          transaction('', { id: 'b', transfer_id: 'x', category: 'cat' }),
        ],
      ),
    );

    expect(result.current.category).toBe('Needs Repair'.length * 7 + 10);
  });

  it('caps the width for very long names', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths([account(longName.repeat(5))], [], []),
    );

    expect(result.current.account).toBe(MAX_TEXT_COLUMN_WIDTH);
  });
});
