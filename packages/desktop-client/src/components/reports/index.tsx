import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { Page } from '#components/Page';
import { useLiveQuery } from '#hooks/useLiveQuery';

import { ExpensesReport } from './ExpensesReport';
import { FiReport } from './FiReport';
import { IncomeSplitReport } from './IncomeSplitReport';
import { NetWorthReport } from './NetWorthReport';

type ReportId = (typeof REPORT_SECTIONS)[number]['id'];

export function Reports() {
  const { isNarrowWidth } = useResponsive();
  const earliestMonth = useEarliestMonth(false);
  // Spending reports start with the budget: off-budget history, like an
  // imported 401(k), would only spread their averages over empty months
  const earliestBudgetMonth = useEarliestMonth(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Partial<Record<ReportId, HTMLDivElement | null>>>(
    {},
  );
  const [activeId, setActiveId] = useState<ReportId>(REPORT_SECTIONS[0].id);

  const reportsById: Record<ReportId, ReactNode> = {
    'net-worth': <NetWorthReport earliestMonth={earliestMonth} />,
    expenses: <ExpensesReport earliestMonth={earliestBudgetMonth} />,
    fi: <FiReport earliestMonth={earliestBudgetMonth} />,
    'income-split': <IncomeSplitReport earliestMonth={earliestBudgetMonth} />,
  };

  if (isNarrowWidth) {
    return (
      <Page header="Reports">
        <View
          data-testid="reports-page"
          style={{ gap: 20, flexShrink: 0, paddingTop: 10, paddingBottom: 10 }}
        >
          {REPORT_SECTIONS.map(({ id }) => (
            <View key={id} style={{ flexShrink: 0 }}>
              {reportsById[id]}
            </View>
          ))}
        </View>
      </Page>
    );
  }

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
      setActiveId(REPORT_SECTIONS[REPORT_SECTIONS.length - 1].id);
      return;
    }
    const line =
      container.getBoundingClientRect().top + container.clientHeight / 3;
    let next: ReportId = REPORT_SECTIONS[0].id;
    for (const { id } of REPORT_SECTIONS) {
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
            width: 170,
            flexShrink: 0,
            gap: 2,
          }}
        >
          {REPORT_SECTIONS.map(({ id, label }) => {
            const isActive = id === activeId;
            return (
              <Button
                key={id}
                variant="bare"
                aria-current={isActive ? 'location' : undefined}
                onPress={() => scrollToReport(id)}
                style={{
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  padding: '6px 10px',
                  fontSize: 13,
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? theme.pageText : theme.pageTextLight,
                  backgroundColor: isActive
                    ? theme.buttonBareBackgroundHover
                    : undefined,
                }}
              >
                {label}
              </Button>
            );
          })}
        </View>
        <View
          data-testid="reports-page"
          style={{ flex: 1, minWidth: 0, gap: 20, flexShrink: 0 }}
        >
          {REPORT_SECTIONS.map(({ id }) => (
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

const REPORT_SECTIONS = [
  { id: 'net-worth', label: 'Net worth' },
  { id: 'expenses', label: 'Runway' },
  { id: 'fi', label: 'Financial independence' },
  { id: 'income-split', label: 'Income split' },
] as const;
