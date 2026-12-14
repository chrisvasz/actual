import type {
  AccountEntity,
  CategoryGroupEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { renderHook } from '@testing-library/react';

import {
  MAX_TEXT_COLUMN_WIDTH,
  MIN_TEXT_COLUMN_WIDTH,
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

function transaction(category: string) {
  return { id: category, category } as TransactionEntity;
}

const longName = 'Joint Checking Account Primary';

describe('useTextColumnWidths', () => {
  it('uses the minimum width for short names', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths(
        [account('Bank')],
        [categoryGroup(['Food'])],
        [transaction('Food')],
      ),
    );

    expect(result.current).toEqual({
      account: MIN_TEXT_COLUMN_WIDTH,
      category: MIN_TEXT_COLUMN_WIDTH,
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

    expect(result.current.account).toBeGreaterThan(MIN_TEXT_COLUMN_WIDTH);
    expect(result.current.category).toBe(result.current.account);
  });

  it('only sizes the category column for categories in use', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths(
        [],
        [categoryGroup(['Food', longName])],
        [transaction('Food')],
      ),
    );

    expect(result.current.category).toBe(MIN_TEXT_COLUMN_WIDTH);
  });

  it('caps the width for very long names', () => {
    const { result } = renderHook(() =>
      useTextColumnWidths([account(longName.repeat(5))], [], []),
    );

    expect(result.current.account).toBe(MAX_TEXT_COLUMN_WIDTH);
  });
});
