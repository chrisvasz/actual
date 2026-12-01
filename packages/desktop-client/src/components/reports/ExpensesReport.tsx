import { useState } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { FinancialText } from '#components/FinancialText';
import { buildAccountSide } from '#components/sidebar/useSidebarAccountTree';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';

import { ChartLegend } from './ChartLegend';
import { ChecklistPicker } from './ChecklistPicker';
import {
  computeExpenses,
  computeRunway,
  countedMonths,
  previousMonths,
  UNCATEGORIZED_ID,
} from './expenses';
import type { MonthlyBudget } from './expenses';
import { ExpensesChart } from './ExpensesChart';
import { PercentChange } from './PercentChange';
import { ReportField } from './ReportField';
import {
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';
import { ReportStat } from './ReportStat';
import { useMonthlyExpenseSums } from './useMonthlyExpenseSums';
import { useSplitGroups } from './useSplitGroups';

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

const monthsFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});

type ExpensesReportProps = {
  /** The month of the first on-budget transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * How many months your cash would last at your average spending, then that
 * spending by month and by category. Spending is what left on-budget
 * accounts; the cash is the on-budget balance plus any off-budget accounts
 * picked to count toward it, like an emergency fund.
 */
export function ExpensesReport({ earliestMonth }: ExpensesReportProps) {
  const format = useFormat();
  const accounts = useAccounts();
  const accountGroups = useAccountGroups();
  const { grouped: categoryGroups } = useCategories();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [storedExcluded, setExcluded] = useLocalPref(
    'reports.expenses.excludedGroups',
  );
  const [storedRunwayAccounts, setRunwayAccounts] = useLocalPref(
    'reports.expenses.runwayAccounts',
  );
  // Saving groups are never spending, as on Income split; the user's own
  // exclusions come on top
  const { savingGroups } = useSplitGroups();
  const excluded = new Set([
    ...(Array.isArray(storedExcluded) ? storedExcluded : []),
    ...savingGroups,
  ]);
  const runwayAccounts = new Set(
    Array.isArray(storedRunwayAccounts) ? storedRunwayAccounts : [],
  );

  const [storedRange, setStoredRange] = useLocalPref('reports.expenses.range');
  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  // Presets count back from the last complete month, so 1Y averages twelve
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const { start, end } = resolveReportRange(range, lastComplete, earliestMonth);
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const previous = previousMonths(months, earliestMonth);
  // A preset runs up to now, so the chart shows this month so far too
  const partialMonth =
    'preset' in range || end === currentMonth ? currentMonth : null;
  const firstMonth = previous?.[0] ?? months[0] ?? currentMonth;
  const lastMonth = partialMonth ?? months[months.length - 1] ?? currentMonth;

  const sums = useMonthlyExpenseSums(firstMonth, lastMonth);

  const { data: budgetRows } = useLiveQuery<{
    category: string;
    month: number;
    amount: number;
  }>(
    () =>
      q('zero_budgets')
        .filter({
          month: { $gte: dbMonth(firstMonth), $lte: dbMonth(lastMonth) },
        })
        .select(['category', 'month', 'amount']),
    [firstMonth, lastMonth],
  );
  const budgets: MonthlyBudget[] = (budgetRows ?? []).map(row => ({
    ...row,
    month: monthFromDbMonth(row.month),
  }));

  const { data: balanceRows } = useLiveQuery<{
    account: string;
    amount: number;
  }>(
    () =>
      // Through this month, as on Net Worth: a payment entered ahead isn't
      // gone yet
      q('transactions')
        .filter({
          date: { $lte: monthUtils.lastDayOfMonth(currentMonth) },
        })
        .groupBy('account')
        .select(['account', { amount: { $sum: '$amount' } }]),
    [currentMonth],
  );
  const balances = new Map(
    (balanceRows ?? []).map(row => [row.account, row.amount]),
  );

  const inputs = {
    sums: sums ?? [],
    budgets,
    categoryGroups,
    excludedGroups: excluded,
  };
  const data = computeExpenses({ ...inputs, months, partialMonth });
  const previousAverage = previous
    ? computeExpenses({ ...inputs, months: previous }).total.average
    : null;
  const change =
    previousAverage != null && previousAverage > 0
      ? (data.total.average - previousAverage) / previousAverage
      : null;

  const onBudgetCash = sumOf(
    accounts
      .filter(account => !account.offbudget)
      .map(account => balances.get(account.id) ?? 0),
  );
  // Closed accounts can't be picked, but stay counted until unpicked
  // In the sidebar's order: by group, ungrouped first
  const offBudgetChoices = buildAccountSide(
    accounts.filter(
      account =>
        account.offbudget &&
        (!account.closed || runwayAccounts.has(account.id)),
    ),
    [...accountGroups].sort((a, b) => a.sort_order - b.sort_order),
  ).buckets.flatMap(bucket => bucket.accounts);
  const pickedAccounts = offBudgetChoices.filter(account =>
    runwayAccounts.has(account.id),
  );
  const pickedCash = sumOf(
    pickedAccounts.map(account => balances.get(account.id) ?? 0),
  );
  const cash = onBudgetCash + pickedCash;
  const runway = computeRunway({
    cash,
    average: data.total.average,
    median: data.total.median,
    currentMonth,
  });

  const expenseGroups = [
    ...categoryGroups
      .filter(group => !group.is_income)
      .map(({ id, name }) => ({ id, name })),
    { id: UNCATEGORIZED_ID, name: 'Uncategorized' },
  ];
  // Colors follow the budget's group order, so they don't trade places when
  // spending does
  const colors = new Map<string, string>(
    expenseGroups.map((group, i) => [
      group.id,
      GROUP_COLORS[i % GROUP_COLORS.length],
    ]),
  );
  const countedGroups = data.groups.filter(group => !group.isExcluded);
  const order = expenseGroups.map(group => group.id);
  const legendGroups = [...countedGroups].sort(
    (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
  );
  const countedGroupCount = expenseGroups.filter(
    group => !excluded.has(group.id),
  ).length;
  const hasMonths = months.length > 0;

  function toggle(values: ReadonlySet<string>, id: string) {
    const next = new Set(values);
    if (!next.delete(id)) {
      next.add(id);
    }
    return [...next];
  }

  return (
    <View
      data-testid="expenses-report"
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
            Runway
          </Text>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              columnGap: 12,
            }}
          >
            <FinancialText
              data-testid="runway-months"
              style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}
            >
              {runway.months == null
                ? '—'
                : `${monthsFormat.format(runway.months)} ${runway.months === 1 ? 'month' : 'months'}`}
            </FinancialText>
            {runway.untilMonth && (
              <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
                {runway.months === 0
                  ? 'Your cash is used up'
                  : `till ${monthUtils.format(runway.untilMonth, 'MMM yyyy')}`}
              </Text>
            )}
          </View>
          {runway.months == null && (
            <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
              {hasMonths
                ? 'No spending to measure it against'
                : 'Shows once a month of spending is complete'}
            </Text>
          )}
        </View>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: 12,
          }}
        >
          <ReportField label="Also count as cash" htmlFor="runway-accounts">
            <ChecklistPicker
              id="runway-accounts"
              summary={
                pickedAccounts.length === 0
                  ? 'None'
                  : pickedAccounts.length === 1
                    ? pickedAccounts[0].name
                    : `${pickedAccounts.length} off-budget accounts`
              }
              description="On-budget accounts always count. Add off-budget savings you'd live on, like an emergency fund."
              items={offBudgetChoices.map(account => ({
                id: account.id,
                name: account.name,
                note: (
                  <FinancialText style={{ color: theme.pageTextLight }}>
                    {format(balances.get(account.id) ?? 0, 'financial')}
                  </FinancialText>
                ),
              }))}
              checked={runwayAccounts}
              onToggle={id => setRunwayAccounts(toggle(runwayAccounts, id))}
            />
          </ReportField>
          <ReportField label="Count as expenses" htmlFor="expense-groups">
            <ChecklistPicker
              id="expense-groups"
              summary={
                countedGroupCount === expenseGroups.length
                  ? 'All groups'
                  : `${countedGroupCount} of ${expenseGroups.length} groups`
              }
              description="Uncheck groups that aren't spending. Groups counted as saving on Income split are never spending."
              items={expenseGroups.map(group =>
                savingGroups.has(group.id)
                  ? {
                      ...group,
                      disabled: true,
                      note: (
                        <Text style={{ color: theme.pageTextLight }}>
                          Saving
                        </Text>
                      ),
                    }
                  : group,
              )}
              checked={
                new Set(
                  expenseGroups
                    .filter(group => !excluded.has(group.id))
                    .map(group => group.id),
                )
              }
              onToggle={id =>
                setExcluded(
                  toggle(
                    new Set(
                      Array.isArray(storedExcluded) ? storedExcluded : [],
                    ),
                    id,
                  ),
                )
              }
            />
          </ReportField>
        </View>
      </View>

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 16,
        }}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 32 }}>
          <ReportStat label="Cash">
            <FinancialText data-testid="runway-cash">
              {format(cash, 'financial')}
            </FinancialText>
          </ReportStat>
          <ReportStat
            label="Average monthly expenses"
            note={
              <ReportRangePicker
                label={`Average over ${formatReportRange(range, start, end)}`}
                ariaLabel="Months averaged"
                range={range}
                start={start}
                end={end}
                minMonth={
                  earliestMonth && earliestMonth < lastComplete
                    ? earliestMonth
                    : lastComplete
                }
                maxMonth={currentMonth}
                onChange={setStoredRange}
                buttonStyle={{
                  fontSize: 12,
                  padding: '2px 6px',
                  marginLeft: -6,
                  color: theme.pageTextLight,
                }}
              />
            }
          >
            <View
              style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}
            >
              <FinancialText data-testid="expenses-average">
                {hasMonths ? format(data.total.average, 'financial') : '—'}
              </FinancialText>
              {change != null && previous && (
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: 400,
                    color: theme.pageTextLight,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <PercentChange change={change} isGood={change < 0} /> vs. prev{' '}
                  {previous.length} months
                </Text>
              )}
            </View>
          </ReportStat>
        </View>
        {legendGroups.length > 0 && (
          // Its items' hover padding would push their text below the stats'
          <View style={{ marginTop: -3 }}>
            <ChartLegend
              data-testid="expenses-legend"
              groups={legendGroups}
              total={{ id: 'total', name: 'Average' }}
              colors={colors}
              isTotalDashed
              onFocusItem={setFocusedId}
            />
          </View>
        )}
      </View>

      {(data.groups.length > 0 || Boolean(data.monthToDate?.amount)) && (
        <ExpensesChart
          data={data}
          groups={countedGroups}
          colors={colors}
          focusedId={focusedId}
        />
      )}
    </View>
  );
}

function dbMonth(month: string) {
  return parseInt(month.replace('-', ''));
}

function monthFromDbMonth(value: number) {
  const digits = String(value);
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

function sumOf(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
