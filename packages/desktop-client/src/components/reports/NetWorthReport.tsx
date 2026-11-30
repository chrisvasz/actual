import { useState } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';

import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import { FinancialText } from '#components/FinancialText';
import { Checkbox } from '#components/forms';
import { buildAccountSide } from '#components/sidebar/useSidebarAccountTree';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';
import { usePayees } from '#hooks/usePayees';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { ChartLegend } from './ChartLegend';
import {
  computeNetWorth,
  UNGROUPED_OFF_BUDGET_ID,
  UNGROUPED_ON_BUDGET_ID,
} from './netWorth';
import type { MonthlyAccountSum } from './netWorth';
import {
  NET_WORTH_CHART_HEIGHT,
  NET_WORTH_PLOT_CENTER,
  NET_WORTH_PLOT_RIGHT_INSET,
  NetWorthChart,
} from './NetWorthChart';
import { NetWorthShareChart } from './NetWorthShareChart';
import { PercentChange } from './PercentChange';
import {
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';

const GROUP_COLORS = [
  theme.chartQual1,
  theme.chartQual2,
  theme.chartQual3,
  theme.chartQual4,
  theme.chartQual5,
  theme.chartQual6,
  theme.chartQual7,
  theme.chartQual8,
  theme.chartQual9,
];

type NetWorthReportProps = {
  /** The month of the budget's first transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * Net worth today and each account group's share of it, then its change
 * over a time range the report picks.
 */
export function NetWorthReport({ earliestMonth }: NetWorthReportProps) {
  const format = useFormat();
  const accounts = useAccounts();
  const accountGroups = useAccountGroups();
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const [storedRange, setStoredRange] = useLocalPref('reports.range');
  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  const { start, end } = resolveReportRange(range, currentMonth, earliestMonth);

  const payees = usePayees();
  const [storedMarketPayeeId, setMarketPayeeId] = useSyncedPref(
    'reports.market-payee',
  );
  const marketPayees = payees.filter(payee => !payee.transfer_acct);
  const marketPayeeId = marketPayees.some(
    payee => payee.id === storedMarketPayeeId,
  )
    ? storedMarketPayeeId
    : null;
  const [excludeMarketChanges, setExcludeMarketChanges] = useSyncedPref(
    'reports.exclude-market-changes',
  );
  const excludedPayeeId =
    marketPayeeId && excludeMarketChanges !== 'false' ? marketPayeeId : null;

  // Through the current month whatever the range, for today's balances
  const { data: sums } = useLiveQuery<MonthlyAccountSum>(
    () => monthlySumsQuery(currentMonth),
    [currentMonth],
  );
  // Split lines are summed on their own, so a split's market line counts
  // even when its other lines don't
  const { data: marketSums } = useLiveQuery<MonthlyAccountSum>(
    () =>
      excludedPayeeId
        ? monthlySumsQuery(end).filter({ payee: excludedPayeeId })
        : null,
    [end, excludedPayeeId],
  );

  const data = computeNetWorth({
    months: monthUtils.rangeInclusive(start, end),
    sums: sums ?? [],
    excludedSums: marketSums ?? [],
    accounts,
    groups: accountGroups,
  });
  // The headline and the shares are today's, whatever the range
  const today = computeNetWorth({
    months: [currentMonth],
    sums: sums ?? [],
    accounts,
    groups: accountGroups,
  });

  // The legend and colors follow the sidebar, so neither trades places when
  // balances do
  const order = sidebarOrder(accounts, accountGroups);
  const colors = new Map<string, string>(
    order.map((id, i) => [id, GROUP_COLORS[i % GROUP_COLORS.length]]),
  );
  const legendGroups = [
    ...new Map(
      [...data.groups, ...today.groups].map(group => [group.id, group]),
    ).values(),
  ].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  const baselineLabel = monthUtils.format(data.baselineMonth, 'MMM yyyy');
  const hasGroups = legendGroups.length > 0;

  return (
    <View
      data-testid="net-worth-report"
      style={{
        backgroundColor: theme.tableBackground,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 6,
        padding: '14px 16px 16px',
        flexShrink: 0,
        gap: 14,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 16,
        }}
      >
        <View style={{ gap: 2 }}>
          <Text
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: theme.tableHeaderText,
            }}
          >
            Net worth
          </Text>
          <FinancialText
            data-testid="net-worth-total"
            style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}
          >
            {format(today.total.balance, 'financial')}
          </FinancialText>
        </View>
        {hasGroups && (
          // Its items' hover padding would push their text below the label
          <View style={{ marginTop: -3 }}>
            <ChartLegend
              data-testid="net-worth-legend"
              groups={legendGroups}
              total={data.total}
              colors={colors}
              onFocusItem={setFocusedId}
            />
          </View>
        )}
      </View>

      {!hasGroups ? (
        <Text style={{ color: theme.pageTextLight }}>
          Add accounts and transactions to see your net worth over time.
        </Text>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            columnGap: 48,
            rowGap: 40,
          }}
        >
          <View style={{ flex: '1 1 420px', minWidth: 0, gap: 8 }}>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                gap: 12,
              }}
            >
              <View style={{ gap: 4, alignItems: 'flex-start' }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    color: theme.tableHeaderText,
                  }}
                >
                  Changes over time
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <ReportRangePicker
                    label={formatReportRange(range, start, end)}
                    ariaLabel="Time range"
                    range={range}
                    start={start}
                    end={end}
                    minMonth={earliestMonth ?? currentMonth}
                    maxMonth={currentMonth}
                    onChange={setStoredRange}
                  />
                  <View
                    title={
                      data.total.change == null
                        ? `No percentage: net worth was at or below zero in ${baselineLabel}`
                        : `Since ${baselineLabel}`
                    }
                  >
                    <PercentChange
                      change={data.total.change}
                      isGood={data.total.changeAmount > 0}
                      style={{ fontSize: 13, fontWeight: 600 }}
                    />
                  </View>
                </View>
              </View>
              <View style={{ gap: 4, marginRight: NET_WORTH_PLOT_RIGHT_INSET }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <label
                    htmlFor="net-worth-exclude-market"
                    style={{ fontSize: 12, color: theme.pageTextLight }}
                  >
                    Exclude market changes
                  </label>
                  <Checkbox
                    id="net-worth-exclude-market"
                    checked={excludedPayeeId != null}
                    disabled={!marketPayeeId}
                    onChange={e =>
                      setExcludeMarketChanges(String(e.target.checked))
                    }
                    style={{ marginRight: 0 }}
                  />
                </View>
                {/* As wide as the label row above, without widening it */}
                <View style={{ width: 0, minWidth: '100%' }}>
                  <PayeeAutocomplete
                    value={marketPayeeId ?? null}
                    payees={marketPayees}
                    showMakeTransfer={false}
                    showCreatePayee={false}
                    openOnFocus
                    inputProps={{
                      placeholder: 'Choose a payee',
                      'aria-label': 'Market changes payee',
                    }}
                    onSelect={id => {
                      setMarketPayeeId(id ?? '');
                      if (id) {
                        setExcludeMarketChanges('true');
                      }
                    }}
                  />
                </View>
              </View>
            </View>
            <NetWorthChart data={data} colors={colors} focusedId={focusedId} />
          </View>
          <View
            style={{
              flex: '0 0 auto',
              alignSelf: 'flex-end',
              margin: '0 auto',
            }}
          >
            <NetWorthShareChart
              groups={today.groups}
              colors={colors}
              focusedId={focusedId}
              height={NET_WORTH_CHART_HEIGHT}
              centerY={NET_WORTH_PLOT_CENTER}
            />
          </View>
        </View>
      )}
    </View>
  );
}

/** Each account's transactions summed by month, through `end`'s last day */
function monthlySumsQuery(end: string) {
  return q('transactions')
    .filter({ date: { $lte: monthUtils.lastDayOfMonth(end) } })
    .groupBy(['account', { $month: '$date' }])
    .select([
      'account',
      { month: { $month: '$date' } },
      { amount: { $sum: '$amount' } },
    ]);
}

/**
 * Group ids in the order the sidebar lists them: the on-budget section, then
 * the off-budget one, each with its ungrouped accounts first. Groups holding
 * only closed accounts come last.
 */
function sidebarOrder(
  accounts: readonly AccountEntity[],
  groups: readonly AccountGroupEntity[],
): string[] {
  const open = accounts.filter(account => !account.closed);
  const sorted = [...groups].sort((a, b) => a.sort_order - b.sort_order);
  const order = new Set<string>();
  for (const [isOffBudget, ungroupedId] of [
    [false, UNGROUPED_ON_BUDGET_ID],
    [true, UNGROUPED_OFF_BUDGET_ID],
  ] as const) {
    const { buckets } = buildAccountSide(
      open.filter(account => Boolean(account.offbudget) === isOffBudget),
      sorted,
    );
    for (const { group } of buckets) {
      order.add(group?.id ?? ungroupedId);
    }
  }
  return [
    ...new Set([
      ...order,
      ...sorted.map(group => group.id),
      UNGROUPED_ON_BUDGET_ID,
      UNGROUPED_OFF_BUDGET_ID,
    ]),
  ];
}
