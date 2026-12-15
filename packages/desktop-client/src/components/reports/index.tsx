import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { DragItem } from 'react-aria';
import {
  DropIndicator,
  GridList,
  GridListItem,
  useDragAndDrop,
} from 'react-aria-components';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { css } from '@emotion/css';

import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { ExpensesReport } from './ExpensesReport';
import { IncomeSplitReport } from './IncomeSplitReport';
import { NetWorthReport } from './NetWorthReport';
import { SpendingReport } from './SpendingReport';

type ReportId = (typeof REPORT_SECTIONS)[number]['id'];

export function Reports() {
  const earliestMonth = useEarliestMonth(false);
  // Spending reports start with the budget: off-budget history, like an
  // imported 401(k), would only spread their averages over empty months
  const earliestBudgetMonth = useEarliestMonth(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Partial<Record<ReportId, HTMLDivElement | null>>>(
    {},
  );
  const [storedOrder, setStoredOrder] = useSyncedPref('reports.order');
  const [, setSpendingRange] = useLocalPref('reports.spending.range');
  const sections = orderSections(storedOrder);
  const [activeId, setActiveId] = useState<ReportId>(sections[0].id);

  const { dragAndDropHooks } = useDragAndDrop({
    getItems: keys =>
      [...keys].map(key => ({ 'text/plain': String(key) }) satisfies DragItem),
    renderDropIndicator: target => (
      <DropIndicator
        target={target}
        className={css({
          '&[data-drop-target]': {
            height: 2,
            margin: '-1px 0',
            backgroundColor: theme.pageTextLink,
            borderRadius: 2,
          },
        })}
      />
    ),
    onReorder: e => {
      const [key] = e.keys;
      const ids = sections.map(section => section.id);
      const moved = ids.find(id => id === key);
      if (!moved || key === e.target.key) {
        return;
      }
      const remaining = ids.filter(id => id !== moved);
      const targetIdx = remaining.findIndex(id => id === e.target.key);
      if (targetIdx === -1) {
        return;
      }
      const insertAt =
        e.target.dropPosition === 'after' ? targetIdx + 1 : targetIdx;
      remaining.splice(insertAt, 0, moved);
      setStoredOrder(JSON.stringify(remaining));
    },
  });

  const reportsById: Record<ReportId, ReactNode> = {
    'net-worth': <NetWorthReport earliestMonth={earliestMonth} />,
    expenses: (
      <ExpensesReport
        earliestMonth={earliestBudgetMonth}
        onOpenIncomeSplit={() => scrollToReport('income-split')}
      />
    ),
    spending: (
      <SpendingReport
        earliestMonth={earliestBudgetMonth}
        onOpenIncomeSplit={() => scrollToReport('income-split')}
      />
    ),
    'income-split': (
      <IncomeSplitReport
        earliestMonth={earliestBudgetMonth}
        onOpenSpending={range => {
          setSpendingRange(range);
          scrollToReport('spending');
        }}
      />
    ),
  };

  // The report a reader is on: the last one whose top has passed a line a
  // third of the way down the scroll area, or the last report at the bottom
  function updateActive() {
    const container = scrollRef.current;
    if (!container) {
      return;
    }
    const atBottom =
      container.scrollTop + container.clientHeight >=
      container.scrollHeight - 2;
    if (atBottom) {
      setActiveId(sections[sections.length - 1].id);
      return;
    }
    const line =
      container.getBoundingClientRect().top + container.clientHeight / 3;
    let next: ReportId = sections[0].id;
    for (const { id } of sections) {
      const el = sectionRefs.current[id];
      if (el && el.getBoundingClientRect().top <= line) {
        next = id;
      }
    }
    setActiveId(next);
  }

  function scrollToReport(id: ReportId) {
    setActiveId(id);
    sectionRefs.current[id]?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  // The scroll area fills the page out to its edges, so the scrollbar sits
  // at the right edge and the wheel scrolls anywhere over the page
  return (
    <View
      role="main"
      innerRef={scrollRef}
      onScroll={updateActive}
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        backgroundColor: theme.pageBackground,
        padding: '0 20px 20px',
        paddingTop: 'var(--page-top-inset, 12px)',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 20,
          flexShrink: 0,
        }}
      >
        <View
          role="navigation"
          aria-label="Reports"
          data-testid="reports-nav"
          style={{
            position: 'sticky',
            top: 'var(--page-top-inset, 12px)',
            width: 130,
            flexShrink: 0,
          }}
        >
          <GridList
            aria-label="Reports"
            items={sections}
            dependencies={[activeId]}
            dragAndDropHooks={dragAndDropHooks}
            onAction={key => {
              const section = sections.find(s => s.id === key);
              if (section) {
                scrollToReport(section.id);
              }
            }}
            className={css({
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
              outline: 'none',
            })}
          >
            {({ id, label }) => (
              <GridListItem
                id={id}
                textValue={label}
                data-active={id === activeId || undefined}
                className={css({
                  padding: '5px 8px',
                  borderRadius: 4,
                  fontSize: 13,
                  color: theme.pageTextLight,
                  cursor: 'pointer',
                  outline: 'none',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  '&[data-hovered]': {
                    backgroundColor: theme.buttonBareBackgroundHover,
                  },
                  '&[data-active]': {
                    fontWeight: 600,
                    color: theme.pageText,
                    backgroundColor: theme.buttonBareBackgroundHover,
                  },
                  '&[data-dragging]': { opacity: 0.5 },
                  '&[data-focus-visible]': {
                    boxShadow: '0 0 0 2px ' + theme.formInputBorderSelected,
                  },
                })}
              >
                {label}
              </GridListItem>
            )}
          </GridList>
        </View>
        <View
          data-testid="reports-page"
          style={{ flex: 1, minWidth: 0, gap: 20, flexShrink: 0 }}
        >
          {sections.map(({ id }) => (
            <View
              key={id}
              innerRef={el => {
                sectionRefs.current[id] = el;
              }}
              style={{
                flexShrink: 0,
                scrollMarginTop: 'var(--page-top-inset, 12px)',
              }}
            >
              {reportsById[id]}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * The month of the budget's first transaction, or of its first on-budget one
 * with `onBudgetOnly`; null without any.
 */
function useEarliestMonth(onBudgetOnly: boolean): string | null {
  const { data } = useLiveQuery<{ date: string }>(
    () =>
      q('transactions')
        .filter({
          date: { $ne: null },
          ...(onBudgetOnly && { 'account.offbudget': false }),
        })
        .orderBy({ date: 'asc' })
        .limit(1)
        .select('date'),
    [onBudgetOnly],
  );
  const date = data?.[0]?.date;
  return date ? monthUtils.monthFromDate(date) : null;
}

/**
 * The reports in the order the reader arranged them: ids saved in the pref
 * first, then any report the saved order predates.
 */
function orderSections(stored: string | undefined) {
  let ids: unknown = [];
  try {
    ids = stored ? JSON.parse(stored) : [];
  } catch {
    // An unreadable order falls back to the default one
  }
  const saved = Array.isArray(ids) ? ids : [];
  const ordered = saved.flatMap(id => {
    const section = REPORT_SECTIONS.find(s => s.id === id);
    return section ? [section] : [];
  });
  return [
    ...ordered,
    ...REPORT_SECTIONS.filter(section => !ordered.includes(section)),
  ];
}

const REPORT_SECTIONS = [
  { id: 'net-worth', label: 'Net worth' },
  { id: 'expenses', label: 'Runway' },
  { id: 'spending', label: 'Spending' },
  { id: 'income-split', label: 'Income split' },
] as const;
