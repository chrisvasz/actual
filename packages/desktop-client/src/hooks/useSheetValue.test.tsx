import { Activity, useState } from 'react';

import { q } from '@actual-app/core/shared/query';
import type { Query } from '@actual-app/core/shared/query';
import { act, render, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { changeTables, initLiveReads } from '#mocks/live-reads';
import { getLiveCell } from '#queries/liveStore';

import { useSheetValue } from './useSheetValue';

// A fake backend's cells, by full name
let cells: Map<string, unknown>;
let readCell: ReturnType<
  typeof vi.fn<(sheetName: string, name: string, query?: Query) => unknown>
>;
let releaseCell: ReturnType<
  typeof vi.fn<(sheetName: string, name: string, query: Query) => void>
>;

function readsOf(full: string) {
  return readCell.mock.calls.filter(
    ([sheetName, name]) => `${sheetName}!${name}` === full,
  ).length;
}

// Query cells change with no table change, as the backend reports them
function changeCells(...changed: string[]) {
  changeTables([], {}, changed);
}

// Budget values may have changed; which ones isn't said
function changeBudget() {
  changeTables([], {}, [], true);
}

function flushNotifications() {
  return act(async () => {
    await Promise.resolve();
  });
}

// Typed loosely: the tests' cell names aren't in `Spreadsheets`
function useCell(binding: string | { name: string; query: Query }) {
  return useSheetValue(binding as never);
}

beforeEach(() => {
  cells = new Map<string, unknown>([
    ['budget202601!to-budget', 100],
    ['budget202601!leftover-cat1', 5],
    ['__global!balance', 42],
  ]);
  readCell = vi.fn(
    (sheetName: string, name: string) =>
      cells.get(`${sheetName}!${name}`) ?? null,
  );
  releaseCell = vi.fn();
  initLiveReads(null, null, { read: readCell, release: releaseCell });
});

describe('useSheetValue', () => {
  it('has the value on first render', () => {
    const { result } = renderHook(() => useCell('budget202601!to-budget'));

    expect(result.current).toBe(100);
    expect(readCell).toHaveBeenCalledWith(
      'budget202601',
      'to-budget',
      undefined,
    );
  });

  it('re-reads budget values for a budget change, re-rendering only changed ones', async () => {
    let toBudgetRenders = 0;
    let leftoverRenders = 0;
    const toBudget = renderHook(() => {
      toBudgetRenders++;
      return useCell('budget202601!to-budget');
    });
    const leftover = renderHook(() => {
      leftoverRenders++;
      return useCell('budget202601!leftover-cat1');
    });

    // Neither a table change nor another cell's change concerns them
    changeTables(['zero_budgets']);
    changeCells('__global!balance');
    await flushNotifications();
    expect(toBudgetRenders).toBe(1);
    expect(readsOf('budget202601!to-budget')).toBe(1);

    cells.set('budget202601!to-budget', 90);
    changeBudget();
    await flushNotifications();
    expect(toBudget.result.current).toBe(90);
    expect(toBudgetRenders).toBe(2);
    expect(readsOf('budget202601!to-budget')).toBe(2);
    // Read again, but the same value doesn't re-render
    expect(leftover.result.current).toBe(5);
    expect(leftoverRenders).toBe(1);
    expect(readsOf('budget202601!leftover-cat1')).toBe(2);
  });

  it('re-reads a query cell read by name when its cell changes', async () => {
    const { result } = renderHook(() => useCell('__global!balance'));

    cells.set('__global!balance', 50);
    changeCells('__global!balance');
    await flushNotifications();
    expect(result.current).toBe(50);
  });

  it("doesn't re-read a query cell for a budget change", async () => {
    renderHook(() =>
      useCell({
        name: 'balance',
        query: q('transactions').calculate({ $sum: '$amount' }),
      }),
    );

    changeBudget();
    await flushNotifications();
    expect(readsOf('__global!balance')).toBe(1);
  });

  it('reads and renders once for a burst of changes', async () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useCell('budget202601!to-budget');
    });

    for (let i = 1; i <= 100; i++) {
      cells.set('budget202601!to-budget', 100 - i);
      changeBudget();
    }
    await flushNotifications();

    expect(result.current).toBe(0);
    expect(renders).toBe(2);
    expect(readsOf('budget202601!to-budget')).toBe(2);
  });

  it('reads every cell again when a budget opens or closes', async () => {
    const { result } = renderHook(() => useCell('budget202601!to-budget'));

    cells.set('budget202601!to-budget', 7);
    changeTables('all');
    await flushNotifications();
    expect(result.current).toBe(7);
  });

  it('calls onChange for a new value, not the first', async () => {
    const onChange = vi.fn();
    renderHook(() =>
      useSheetValue('budget202601!to-budget' as never, onChange),
    );
    expect(onChange).not.toHaveBeenCalled();

    cells.set('budget202601!to-budget', 80);
    changeBudget();
    await flushNotifications();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      name: 'budget202601!to-budget',
      value: 80,
    });
  });

  it('binds a query cell, and releases it once nothing shows it', () => {
    vi.useFakeTimers();
    try {
      const query = q('transactions').calculate({ $sum: '$amount' });
      const { result, rerender, unmount } = renderHook(() =>
        // A new, equal query each render
        useCell({
          name: 'balance',
          query: q('transactions').calculate({ $sum: '$amount' }),
        }),
      );
      expect(result.current).toBe(42);
      expect(readCell.mock.calls[0][2]?.serialize()).toEqual(query.serialize());

      rerender();
      expect(readsOf('__global!balance')).toBe(1);

      // Kept for a screen that remounts
      unmount();
      expect(releaseCell).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(releaseCell).toHaveBeenCalledTimes(1);
      expect(releaseCell.mock.calls[0][2].serialize()).toEqual(
        query.serialize(),
      );

      // Bound again, and read afresh, by the next screen that shows it
      renderHook(() => useCell({ name: 'balance', query }));
      expect(readsOf('__global!balance')).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads a released query cell again when its handle comes back', () => {
    vi.useFakeTimers();
    try {
      const query = q('transactions').calculate({ $sum: '$amount' });
      // One handle hidden and shown again, like a kept page
      const handle = getLiveCell('__global', 'balance', query);
      const unsubscribe = handle.subscribe(vi.fn());
      expect(handle.getSnapshot().data).toBe(42);

      unsubscribe();
      vi.runAllTimers();
      expect(releaseCell).toHaveBeenCalledTimes(1);

      // Not told of changes once released, so it can't trust its value
      cells.set('__global!balance', 50);
      const stop = handle.subscribe(vi.fn());
      expect(handle.getSnapshot().data).toBe(50);
      expect(readsOf('__global!balance')).toBe(2);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('never releases a budget value', () => {
    vi.useFakeTimers();
    try {
      const { unmount } = renderHook(() => useCell('budget202601!to-budget'));
      unmount();
      vi.runAllTimers();
      expect(releaseCell).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a value that changed while hidden in an <Activity>', async () => {
    // The budget page is kept hidden this way (see KeptBudgetPage)
    const LEFTOVER = 'budget202601!leftover-cat1';
    let rerender: (() => void) | null = null;
    function Leftover() {
      const [, setCount] = useState(0);
      rerender = () => setCount(count => count + 1);
      return <span>{String(useCell(LEFTOVER))}</span>;
    }
    // The same element each time, so showing it again doesn't re-render
    // it (the budget's rows are memoized)
    const leftover = <Leftover />;
    function Page({ isVisible }: { isVisible: boolean }) {
      return (
        <Activity mode={isVisible ? 'visible' : 'hidden'}>{leftover}</Activity>
      );
    }

    const view = render(<Page isVisible />);
    // A render that doesn't change the value: React then no longer checks
    // the store for this hook when it resubscribes
    act(() => rerender?.());
    expect(view.container.textContent).toBe('5');

    view.rerender(<Page isVisible={false} />);
    cells.set(LEFTOVER, 7);
    changeBudget();
    await flushNotifications();

    view.rerender(<Page isVisible />);
    await flushNotifications();
    expect(view.container.textContent).toBe('7');
  });
});
