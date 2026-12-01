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

export function Reports() {
  const { isNarrowWidth } = useResponsive();
  const earliestMonth = useEarliestMonth(false);
  // Spending reports start with the budget: off-budget history, like an
  // imported 401(k), would only spread their averages over empty months
  const earliestBudgetMonth = useEarliestMonth(true);

  const reports = (
    <View data-testid="reports-page" style={{ gap: 20, flexShrink: 0 }}>
      <NetWorthReport earliestMonth={earliestMonth} />
      <ExpensesReport earliestMonth={earliestBudgetMonth} />
      <FiReport earliestMonth={earliestBudgetMonth} />
      <IncomeSplitReport earliestMonth={earliestBudgetMonth} />
    </View>
  );

  if (isNarrowWidth) {
    return (
      <Page header="Reports">
        <View style={{ paddingTop: 10, paddingBottom: 10 }}>{reports}</View>
      </Page>
    );
  }

  // The scroll area fills the page out to its edges, so the scrollbar sits
  // at the right edge and the wheel scrolls anywhere over the page
  return (
    <View
      role="main"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        backgroundColor: theme.pageBackground,
        padding: '0 20px 20px',
        paddingTop: 'var(--page-top-inset, 12px)',
      }}
    >
      {reports}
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
