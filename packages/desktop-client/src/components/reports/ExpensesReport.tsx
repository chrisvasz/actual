import { useState } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import { debtPaymentSumsQuery } from '@actual-app/core/shared/reportQueries';

import { FinancialText } from '#components/FinancialText';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';
import { usePayees } from '#hooks/usePayees';
import { useSidebarOrderedAccounts } from '#hooks/useSidebarOrderedAccounts';

import { ChartLegend } from './ChartLegend';
import { ChecklistPicker } from './ChecklistPicker';
import {
  computeExpenses,
  computeRunway,
  countedMonths,
  previousMonths,
} from './expenses';
import type { MonthlyBudget } from './expenses';
import { ExpensesChart } from './ExpensesChart';
import { computeMonthBreakdown } from './monthBreakdown';
import { MonthBreakdownPanel } from './MonthBreakdownPanel';
import { PercentChange } from './PercentChange';
import { ReportField } from './ReportField';
import { ReportLink } from './ReportLink';
import {
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';
import { ReportStat } from './ReportStat';
import {
  NO_PAYEE_ID,
  PAYCHECK_ID,
  toMonthlyCategorySums,
  UNCATEGORIZED_ID,
} from './spendingFlows';
import type { FlowLine, FlowSum } from './spendingFlows';
import { runwayLink } from './spendingLinks';
import { useSpendingFlows, useSpendingSettings } from './useSpendingFlows';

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
  /** Shows the Income split report, whose settings shape spending */
  onOpenIncomeSplit: () => void;
};

/**
 * How many months your cash would last at your average spending, then that
 * spending by month and by category. It counts money going out through the
 * budget's categories, giving and payments to off-budget debts included,
 * but not taxes or saving. The cash is the on-budget balance plus
 * any off-budget accounts picked to count toward it, like an emergency fund.
 * Picking a month in the chart breaks its spending down below it.
 */
export function ExpensesReport({
  earliestMonth,
  onOpenIncomeSplit,
}: ExpensesReportProps) {
  const format = useFormat();
  const accounts = useSidebarOrderedAccounts();
  const { grouped: categoryGroups } = useCategories();
  const payees = usePayees();
  const { taxPayees } = useSpendingSettings();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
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

  const flows = useSpendingFlows(firstMonth, lastMonth);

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

  // Off-budget debts, as on Net Worth: loans and anything owed on, like a
  // credit card
  const debtAccounts = accounts
    .filter(
      account =>
        account.offbudget &&
        (account.kind === 'loan' ||
          account.kind === 'mortgage' ||
          (balances.get(account.id) ?? 0) < 0),
    )
    .map(account => account.id)
    .sort();
  const { data: debtPayments } = useLiveQuery<FlowSum>(
    () => debtPaymentSumsQuery(firstMonth, lastMonth, debtAccounts),
    [firstMonth, lastMonth, debtAccounts.join()],
  );
  // Money going out through the budget's categories: spending and giving,
  // and payments to off-budget debts in their categories. Taxes, paycheck
  // deductions and saving aren't cash the budget would keep paying out.
  const incomeCategories = new Set(
    categoryGroups
      .filter(group => group.is_income)
      .flatMap(group => (group.categories ?? []).map(c => c.id)),
  );
  const lines: FlowLine[] = [
    ...flows.spending.filter(line => line.category !== PAYCHECK_ID),
    ...flows.giving,
    ...(debtPayments ?? [])
      .filter(sum => !sum.category || !incomeCategories.has(sum.category))
      .map(({ category, payee, month, amount }) => ({
        category: category ?? UNCATEGORIZED_ID,
        payee: payee ?? NO_PAYEE_ID,
        month,
        amount: -amount,
      })),
  ];
  const sums = toMonthlyCategorySums(lines);

  const inputs = {
    sums,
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

  // The picked month, while the chart still shows it
  const columns = partialMonth ? [...months, partialMonth] : months;
  const selectedIndex = pickedMonth ? columns.indexOf(pickedMonth) : -1;
  const selectedMonth = columns[selectedIndex] ?? null;
  const debtIds = new Set(debtAccounts);
  const offBudgetIds = new Set(
    accounts.filter(account => account.offbudget).map(account => account.id),
  );
  const debtPayees = new Set(
    payees
      .filter(payee => payee.transfer_acct && debtIds.has(payee.transfer_acct))
      .map(payee => payee.id),
  );
  const notCountedPayees = [
    ...taxPayees,
    ...payees
      .filter(
        payee =>
          payee.transfer_acct &&
          offBudgetIds.has(payee.transfer_acct) &&
          !debtIds.has(payee.transfer_acct),
      )
      .map(payee => payee.id),
  ];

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
          <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
            Money going out through your budget categories, debt payments
            included. Leaves out savings and taxes, as set on{' '}
            <ReportLink onPress={onOpenIncomeSplit}>Income split</ReportLink>
          </Text>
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
              description="Uncheck groups that aren't spending, like money set aside for savings."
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
                  {previous.length === 1
                    ? 'month'
                    : `${previous.length} months`}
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
          selectedMonth={selectedMonth}
          onSelectMonth={setPickedMonth}
        />
      )}

      {selectedMonth && (
        <MonthBreakdownPanel
          month={selectedMonth}
          isPartial={selectedMonth === partialMonth}
          hasAverage={hasMonths}
          rows={computeMonthBreakdown({
            data,
            lines,
            month: selectedMonth,
            payeeNames: new Map(payees.map(payee => [payee.id, payee.name])),
          })}
          total={{
            spent: data.total.history[selectedIndex] ?? data.total.monthToDate,
            average: data.total.average,
          }}
          colors={colors}
          onClose={() => setPickedMonth(null)}
          linkOf={target =>
            runwayLink({
              target,
              month: selectedMonth,
              notCountedPayees,
              debtPayees,
            })
          }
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
