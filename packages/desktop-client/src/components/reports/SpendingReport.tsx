import { useState } from 'react';

import { Button } from '@actual-app/components/button';
import { ModeButton } from '@actual-app/components/mode-button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { categoryPayeeSumsQuery } from '@actual-app/core/shared/reportQueries';

import { useCategories } from '#hooks/useCategories';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';
import { usePayees } from '#hooks/usePayees';
import { useSidebarOrderedAccounts } from '#hooks/useSidebarOrderedAccounts';

import { ChecklistPicker } from './ChecklistPicker';
import { countedMonths } from './expenses';
import { ReportField } from './ReportField';
import {
  formatMonthSpan,
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';
import { computeSpending } from './spending';
import type { CategoryPayeeSum } from './spending';
import { SpendingDonut } from './SpendingDonut';
import type { DonutSlice } from './SpendingDonut';
import { SpendingTable } from './SpendingTable';
import { useSplitGroups } from './useSplitGroups';

const SLICE_COLORS = [
  theme.chartQual1,
  theme.chartQual2,
  theme.chartQual3,
  theme.chartQual4,
  theme.chartQual5,
  theme.chartQual6,
  theme.chartQual7,
  theme.chartQual8,
];

const REST_ID = 'rest';

type SpendingReportProps = {
  /** The month of the first on-budget transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * What left on-budget accounts over a range of months, by category with
 * each category's payees, or by payee with each payee's categories: a ring
 * of the largest beside a table of all of them.
 */
export function SpendingReport({ earliestMonth }: SpendingReportProps) {
  const accounts = useSidebarOrderedAccounts();
  const payees = usePayees();
  const { grouped: categoryGroups } = useCategories();
  const { savingGroups } = useSplitGroups();

  const [storedGroupBy, setGroupBy] = useLocalPref('reports.spending.groupBy');
  const groupBy = storedGroupBy === 'payee' ? 'payee' : 'category';
  const [storedExcludedAccounts, setExcludedAccounts] = useLocalPref(
    'reports.spending.excludedAccounts',
  );
  const excludedAccounts = new Set(
    Array.isArray(storedExcludedAccounts) ? storedExcludedAccounts : [],
  );

  const [storedRange, setStoredRange] = useLocalPref('reports.spending.range');
  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const { start, end } = resolveReportRange(range, lastComplete, earliestMonth);
  // Complete months only, as on the other reports, so a month's average
  // isn't pulled down by one still running
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const firstMonth = months[0] ?? lastComplete;
  const lastMonth = months[months.length - 1] ?? lastComplete;

  const { data: sums } = useLiveQuery<CategoryPayeeSum>(
    () => categoryPayeeSumsQuery(firstMonth, lastMonth, [...excludedAccounts]),
    [firstMonth, lastMonth, [...excludedAccounts].sort().join()],
  );

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const spending = computeSpending({
    sums: months.length > 0 ? (sums ?? []) : [],
    categoryGroups,
    excludedGroups: savingGroups,
    payeeNames: new Map(payees.map(payee => [payee.id, payee.name])),
  });
  const { total, groups } =
    groupBy === 'payee' ? spending.byPayee : spending.byCategory;
  const monthly = months.length > 0 ? Math.round(total / months.length) : null;

  // The largest get a color each; past eight, the smallest share one gray
  // slice
  const sliceCount =
    groups.length <= SLICE_COLORS.length
      ? groups.length
      : SLICE_COLORS.length - 1;
  const rest = groups.slice(sliceCount);
  const slices: DonutSlice[] = groups.slice(0, sliceCount).map((group, i) => ({
    id: group.id,
    name: group.name,
    amount: group.amount,
    color: SLICE_COLORS[i],
  }));
  if (rest.length > 0) {
    slices.push({
      id: REST_ID,
      name: `${rest.length} other ${groupBy === 'payee' ? 'payees' : 'categories'}`,
      amount: rest.reduce((sum, group) => sum + group.amount, 0),
      color: theme.reportsGray,
    });
  }
  const sliceOf = new Map<string, DonutSlice>();
  for (const group of groups) {
    sliceOf.set(
      group.id,
      slices.find(slice => slice.id === group.id) ?? slices[slices.length - 1],
    );
  }
  const focusedGroup = hoveredId ?? openedId;
  const focusedSlice = focusedGroup
    ? (sliceOf.get(focusedGroup) ?? null)
    : null;

  function changeGroupBy(next: 'category' | 'payee') {
    setGroupBy(next);
    setExpanded(new Set());
    setOpenedId(null);
    setHoveredId(null);
  }

  function toggleGroup(id: string) {
    const next = new Set(expanded);
    if (next.delete(id)) {
      if (openedId === id) {
        setOpenedId(null);
      }
    } else {
      next.add(id);
      setOpenedId(id);
    }
    setExpanded(next);
  }

  const onBudgetAccounts = accounts.filter(
    account =>
      !account.offbudget &&
      (!account.closed || excludedAccounts.has(account.id)),
  );
  const countedAccounts = onBudgetAccounts.filter(
    account => !excludedAccounts.has(account.id),
  );
  const span = months.length > 0 ? formatMonthSpan(firstMonth, lastMonth) : '';

  return (
    <View
      data-testid="spending-report"
      style={{
        backgroundColor: theme.tableBackground,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 6,
        padding: '14px 16px 16px',
        flexShrink: 0,
        gap: 20,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: 16,
        }}
      >
        <View style={{ gap: 6 }}>
          <Text
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: theme.tableHeaderText,
            }}
          >
            Spending
          </Text>
          <View
            role="group"
            aria-label="Break down by"
            style={{
              flexDirection: 'row',
              alignSelf: 'flex-start',
              border: `1px solid ${theme.tableBorder}`,
              borderRadius: 4,
              overflow: 'hidden',
              fontSize: 13,
            }}
          >
            <ModeButton
              selected={groupBy === 'category'}
              style={{ borderRadius: 0 }}
              onSelect={() => changeGroupBy('category')}
            >
              By category
            </ModeButton>
            <ModeButton
              selected={groupBy === 'payee'}
              style={{ borderRadius: 0 }}
              onSelect={() => changeGroupBy('payee')}
            >
              By payee
            </ModeButton>
          </View>
        </View>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: 12,
          }}
        >
          <ReportField label="Accounts" htmlFor="spending-accounts">
            <ChecklistPicker
              id="spending-accounts"
              summary={
                excludedAccounts.size === 0 ||
                countedAccounts.length === onBudgetAccounts.length
                  ? 'All on-budget'
                  : countedAccounts.length === 1
                    ? countedAccounts[0].name
                    : `${countedAccounts.length} of ${onBudgetAccounts.length} accounts`
              }
              description="Spending from the checked on-budget accounts."
              items={onBudgetAccounts.map(account => ({
                id: account.id,
                name: account.name,
              }))}
              checked={new Set(countedAccounts.map(account => account.id))}
              onToggle={id => {
                const next = new Set(excludedAccounts);
                if (!next.delete(id)) {
                  next.add(id);
                }
                setExcludedAccounts([...next]);
              }}
            />
          </ReportField>
          <ReportField label="Range" htmlFor="spending-range">
            <ReportRangePicker
              label={formatReportRange(range, start, end)}
              ariaLabel="Months of spending"
              range={range}
              start={start}
              end={end}
              minMonth={
                earliestMonth && earliestMonth < lastComplete
                  ? earliestMonth
                  : lastComplete
              }
              maxMonth={lastComplete}
              onChange={setStoredRange}
              buttonStyle={{ fontSize: 13 }}
            />
          </ReportField>
        </View>
      </View>

      {groups.length === 0 ? (
        <Text
          style={{
            fontSize: 13,
            color: theme.pageTextLight,
            padding: '24px 0',
            textAlign: 'center',
          }}
        >
          {months.length > 0
            ? `No spending in ${span}`
            : 'Shows once a month of spending is complete'}
        </Text>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            gap: 32,
          }}
        >
          <View
            style={{
              flex: '0 0 240px',
              alignItems: 'center',
              margin: '0 auto',
            }}
          >
            <SpendingDonut
              slices={slices}
              total={total}
              monthly={monthly}
              focusedId={focusedSlice?.id ?? null}
              label={`Spending by ${groupBy}, ${span}`}
            />
          </View>
          <View style={{ flex: '999 1 480px', minWidth: 0, gap: 10 }}>
            <SpendingTable
              groupBy={groupBy}
              groups={groups}
              total={total}
              monthCount={months.length}
              colorOf={id => sliceOf.get(id)?.color ?? theme.reportsGray}
              expanded={expanded}
              onToggle={toggleGroup}
              onHover={setHoveredId}
            />
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 12,
                fontSize: 12,
                color: theme.pageTextLight,
              }}
            >
              <Button
                variant="bare"
                style={{ fontSize: 12, padding: '2px 6px', marginLeft: -6 }}
                onPress={() => setExpanded(new Set(groups.map(g => g.id)))}
              >
                Expand all
              </Button>
              <Button
                variant="bare"
                style={{ fontSize: 12, padding: '2px 6px' }}
                onPress={() => {
                  setExpanded(new Set());
                  setOpenedId(null);
                }}
              >
                Collapse all
              </Button>
              <Text>Opening a row picks out its slice.</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
