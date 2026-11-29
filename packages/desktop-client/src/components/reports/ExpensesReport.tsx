import { useState } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { FinancialText } from '#components/FinancialText';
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
import type { MonthlyBudget, MonthlyCategorySum } from './expenses';
import { ExpensesChart } from './ExpensesChart';
import { PercentChange } from './PercentChange';
import { ReportField } from './ReportField';
import { ReportStat } from './ReportStat';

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
  /** First and last month shown, `yyyy-MM` */
  start: string;
  end: string;
  /** The month of the budget's first transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * How many months your cash would last at your average spending, then that
 * spending by month and by category. Spending is what left on-budget
 * accounts; the cash is the on-budget balance plus any off-budget accounts
 * picked to count toward it, like an emergency fund.
 */
export function ExpensesReport({
  start,
  end,
  earliestMonth,
}: ExpensesReportProps) {
  const format = useFormat();
  const accounts = useAccounts();
  const { grouped: categoryGroups } = useCategories();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [storedExcluded, setExcluded] = useLocalPref(
    'reports.expenses.excludedGroups',
  );
  const [storedRunwayAccounts, setRunwayAccounts] = useLocalPref(
    'reports.expenses.runwayAccounts',
  );
  const excluded = new Set(Array.isArray(storedExcluded) ? storedExcluded : []);
  const runwayAccounts = new Set(
    Array.isArray(storedRunwayAccounts) ? storedRunwayAccounts : [],
  );

  const currentMonth = monthUtils.currentMonth();
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const previous = previousMonths(months, earliestMonth);
  const partialMonth =
    start <= currentMonth && currentMonth <= end ? currentMonth : null;
  const firstMonth = previous?.[0] ?? months[0] ?? currentMonth;
  const lastMonth = partialMonth ?? months[months.length - 1] ?? currentMonth;

  const { data: sums } = useLiveQuery<MonthlyCategorySum>(
    () =>
      q('transactions')
        .filter({
          'account.offbudget': false,
          date: {
            $gte: monthUtils.firstDayOfMonth(firstMonth),
            $lte: monthUtils.lastDayOfMonth(lastMonth),
          },
          // Uncategorized transfers between on-budget accounts move money
          // around the budget without spending it
          $or: [
            { category: { $ne: null } },
            { 'payee.transfer_acct': null },
            { 'payee.transfer_acct.offbudget': true },
          ],
        })
        .groupBy(['category', { $month: '$date' }])
        .select([
          'category',
          { month: { $month: '$date' } },
          { amount: { $sum: '$amount' } },
        ]),
    [firstMonth, lastMonth],
  );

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
      q('transactions')
        .groupBy('account')
        .select(['account', { amount: { $sum: '$amount' } }]),
    [],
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
  const offBudgetChoices = accounts.filter(
    account =>
      account.offbudget && (!account.closed || runwayAccounts.has(account.id)),
  );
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
                  : `Lasts until about ${monthUtils.format(runway.untilMonth, 'MMMM yyyy')}`}
              </Text>
            )}
          </View>
          <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
            {runway.months == null
              ? hasMonths
                ? 'No spending to measure it against'
                : 'Shows once a month of spending is complete'
              : `${format(cash, 'financial')} in cash at ${format(data.total.average, 'financial')} a month`}
          </Text>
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
                  ? 'No off-budget accounts'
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
              description="Uncheck groups that aren't spending, like transfers to savings."
              items={expenseGroups}
              checked={
                new Set(
                  expenseGroups
                    .filter(group => !excluded.has(group.id))
                    .map(group => group.id),
                )
              }
              onToggle={id => setExcluded(toggle(excluded, id))}
            />
          </ReportField>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 32 }}>
        <ReportStat
          label="Cash"
          note={
            pickedAccounts.length > 0
              ? `${format(onBudgetCash, 'financial')} on budget + ${format(pickedCash, 'financial')} off budget`
              : 'On-budget accounts'
          }
        >
          <FinancialText data-testid="runway-cash">
            {format(cash, 'financial')}
          </FinancialText>
        </ReportStat>
        <ReportStat
          label="Average monthly expenses"
          note={
            hasMonths ? (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 4,
                }}
              >
                {change != null && previous && (
                  <>
                    <PercentChange change={change} isGood={change < 0} />
                    <Text>vs. the {previous.length} months before,</Text>
                  </>
                )}
                <Text>{formatMonthSpan(months)}</Text>
              </View>
            ) : (
              'No complete months in this range'
            )
          }
        >
          <FinancialText data-testid="expenses-average">
            {hasMonths ? format(data.total.average, 'financial') : '—'}
          </FinancialText>
        </ReportStat>
        <ReportStat
          label="Median month"
          note={
            runway.monthsAtMedian != null
              ? `${monthsFormat.format(runway.monthsAtMedian)} months of runway at this pace`
              : undefined
          }
        >
          <FinancialText>
            {hasMonths ? format(data.total.median, 'financial') : '—'}
          </FinancialText>
        </ReportStat>
        {data.monthToDate && (
          <ReportStat
            label={`${monthUtils.format(data.monthToDate.month, 'MMMM')} so far`}
            note="Not in the average yet"
          >
            <FinancialText>
              {format(data.monthToDate.amount, 'financial')}
            </FinancialText>
          </ReportStat>
        )}
      </View>

      {(data.groups.length > 0 || Boolean(data.monthToDate?.amount)) && (
        <>
          {legendGroups.length > 0 && (
            <ChartLegend
              data-testid="expenses-legend"
              groups={legendGroups}
              total={{ id: 'total', name: 'Average' }}
              colors={colors}
              isTotalDashed
              onFocusItem={setFocusedId}
            />
          )}
          <ExpensesChart
            data={data}
            groups={countedGroups}
            colors={colors}
            focusedId={focusedId}
          />
        </>
      )}
    </View>
  );
}

function formatMonthSpan(months: string[]) {
  const first = monthUtils.format(months[0], 'MMM yyyy');
  const last = monthUtils.format(months[months.length - 1], 'MMM yyyy');
  return first === last ? first : `${first} – ${last}`;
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
