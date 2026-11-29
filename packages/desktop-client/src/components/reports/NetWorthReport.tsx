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
import { usePayees } from '#hooks/usePayees';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { ChartLegend } from './ChartLegend';
import {
  computeNetWorth,
  UNGROUPED_OFF_BUDGET_ID,
  UNGROUPED_ON_BUDGET_ID,
} from './netWorth';
import type { MonthlyAccountSum } from './netWorth';
import { NetWorthChart } from './NetWorthChart';
import { PercentChange } from './PercentChange';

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
  /** First and last month shown, `yyyy-MM` */
  start: string;
  end: string;
};

export function NetWorthReport({ start, end }: NetWorthReportProps) {
  const format = useFormat();
  const accounts = useAccounts();
  const accountGroups = useAccountGroups();
  const [focusedId, setFocusedId] = useState<string | null>(null);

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

  const { data: sums } = useLiveQuery<MonthlyAccountSum>(
    () => monthlySumsQuery(end),
    [end],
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

  // The legend and colors follow the sidebar, so neither trades places when
  // balances do
  const order = sidebarOrder(accounts, accountGroups);
  const colors = new Map<string, string>(
    order.map((id, i) => [id, GROUP_COLORS[i % GROUP_COLORS.length]]),
  );
  const legendGroups = [...data.groups].sort(
    (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
  );

  const baselineLabel = monthUtils.format(data.baselineMonth, 'MMM yyyy');

  return (
    <View
      data-testid="net-worth-report"
      style={{
        backgroundColor: theme.tableBackground,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 6,
        padding: '20px 24px 24px',
        flexShrink: 0,
        gap: 24,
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
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              columnGap: 16,
              rowGap: 2,
              fontSize: 13,
            }}
          >
            <Text style={{ fontWeight: 500, color: theme.tableHeaderText }}>
              Net worth
            </Text>
            <View
              style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}
            >
              <PercentChange
                change={data.total.change}
                isGood={data.total.changeAmount > 0}
                style={{ fontWeight: 600 }}
              />
              <Text style={{ color: theme.pageTextLight }}>
                {data.total.change == null
                  ? `No percentage: net worth was at or below zero in ${baselineLabel}`
                  : `since ${baselineLabel}`}
              </Text>
            </View>
          </View>
          <FinancialText
            data-testid="net-worth-total"
            style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}
          >
            {format(data.total.balance, 'financial')}
          </FinancialText>
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            gap: 24,
          }}
        >
          <View style={{ gap: 4 }}>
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
                inputProps={{ placeholder: 'Choose a payee' }}
                onSelect={id => {
                  setMarketPayeeId(id ?? '');
                  if (id) {
                    setExcludeMarketChanges('true');
                  }
                }}
              />
            </View>
          </View>
          {data.groups.length > 0 && (
            // Its items' hover padding would push their text below the label
            <View style={{ marginTop: -6 }}>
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
      </View>

      {data.groups.length === 0 ? (
        <Text style={{ color: theme.pageTextSubdued }}>
          Add accounts and transactions to see your net worth over time.
        </Text>
      ) : (
        <NetWorthChart data={data} colors={colors} focusedId={focusedId} />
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
