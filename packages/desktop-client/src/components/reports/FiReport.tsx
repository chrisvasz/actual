import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { Link } from '#components/common/Link';
import { FinancialText } from '#components/FinancialText';
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';
import { useSidebarOrderedAccounts } from '#hooks/useSidebarOrderedAccounts';

import { ChecklistPicker } from './ChecklistPicker';
import { computeExpenses, countedMonths } from './expenses';
import { feeRateOf, feeWindowStart, recentFeeRateOf } from './fees';
import { FiChart } from './FiChart';
import type { FiSeries } from './FiChart';
import {
  DEFAULT_RETURN,
  fiAccountOf,
  formatSpan,
  isInvestedByDefault,
  projectFi,
  weightedByBalance,
  withOverrides,
  yearlyMatchOf,
} from './financialIndependence';
import { ReportField } from './ReportField';
import { ReportStat } from './ReportStat';
import { useMonthlyExpenseSums } from './useMonthlyExpenseSums';
import { useSplitGroups } from './useSplitGroups';
import { useDepositsByPayee, useFeesByAccount } from './useYearContributions';
import { DEFAULT_WITHDRAWAL_RATE } from './withdrawal';

/** Spending defaults to the nearest this, in cents a year */
const SPENDING_STEP = 10_000;
/** Saving defaults to the nearest this, in cents a month */
const SAVING_STEP = 1_000;
const MAX_RETURN = 20;
const MAX_WITHDRAWAL_RATE = 20;

type Assumptions = {
  yearlySpending: number;
  monthlySaving: number;
  annualReturn: number;
  withdrawalRate: number;
};

type FiReportProps = {
  /** The month of the first on-budget transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * When your invested accounts could cover your spending for good: each
 * account grows on its own Projected settings, and FI is the first month
 * their withdrawals after tax pay for the spending of the last twelve
 * complete months. The spending, and the saving, return and withdrawal rate
 * for all the accounts together, can be typed over to try other numbers, and
 * are kept until they're reset.
 */
export function FiReport({ earliestMonth }: FiReportProps) {
  const format = useFormat();
  const accounts = useSidebarOrderedAccounts();
  const { grouped: categoryGroups } = useCategories();
  const [storedExcluded] = useLocalPref('reports.expenses.excludedGroups');
  const { savingGroups } = useSplitGroups();
  const [storedInvested, setStoredInvested] = useLocalPref(
    'reports.fi.accounts',
  );
  const [storedOverrides, setStoredOverrides] = useLocalPref(
    'reports.fi.overrides',
  );
  const overrides: Partial<Assumptions> = storedOverrides ?? {};

  const currentMonth = monthUtils.currentMonth();
  const months = countedMonths(
    monthUtils.subMonths(currentMonth, 12),
    monthUtils.prevMonth(currentMonth),
    currentMonth,
    earliestMonth,
  );
  const sums = useMonthlyExpenseSums(
    months[0] ?? currentMonth,
    months.at(-1) ?? currentMonth,
  );
  const expenses = computeExpenses({
    months,
    sums: sums ?? [],
    budgets: [],
    categoryGroups,
    // As on Runway: saving groups are never spending, or money sent to an
    // invested account would count as spending and as its deposit
    excludedGroups: new Set([
      ...(Array.isArray(storedExcluded) ? storedExcluded : []),
      ...savingGroups,
    ]),
  });

  const { data: balanceRows } = useLiveQuery<{
    account: string;
    amount: number;
  }>(
    () =>
      // Through this month, as on Net Worth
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

  const pickedIds = Array.isArray(storedInvested)
    ? new Set(storedInvested)
    : new Set(
        accounts
          .filter(account => !account.closed && isInvestedByDefault(account))
          .map(account => account.id),
      );
  // Closed accounts can't be picked, but stay counted until unpicked
  const choices = accounts.filter(
    account => !account.closed || pickedIds.has(account.id),
  );
  const invested = choices.filter(account => pickedIds.has(account.id));
  // A 401(k)'s match follows the last 12 months when it isn't set, as on
  // its Projected item
  const feeStart = feeWindowStart(monthUtils.currentDay());
  const recentDeposits = useDepositsByPayee(feeStart, monthUtils.currentDay());
  const matches = invested.map(account =>
    yearlyMatchOf(account, recentDeposits),
  );
  // Fees come off each account's return, the last year's rate when it isn't
  // set, as on its Projected item
  const recentFees = useFeesByAccount(
    invested,
    feeStart,
    monthUtils.currentDay(),
  );
  const { data: yearAgoRows } = useLiveQuery<{
    account: string;
    amount: number;
  }>(
    () =>
      q('transactions')
        .filter({ date: { $lt: feeStart } })
        .groupBy('account')
        .select(['account', { amount: { $sum: '$amount' } }]),
    [feeStart],
  );
  const yearAgoBalances = new Map(
    (yearAgoRows ?? []).map(row => [row.account, row.amount]),
  );
  const own = invested.map((account, i) => {
    const balance = balances.get(account.id) ?? 0;
    const feeRate = feeRateOf(
      account,
      recentFeeRateOf(
        account,
        recentFees,
        yearAgoBalances.get(account.id) ?? 0,
        balance,
      ),
    );
    return fiAccountOf(account, balance, matches[i], feeRate);
  });
  const hasMatch = matches.some(match => match > 0);

  const defaults: Assumptions = {
    yearlySpending: roundTo(expenses.total.average * 12, SPENDING_STEP),
    monthlySaving: roundTo(sumOf(own.map(a => a.monthlyDeposit)), SAVING_STEP),
    annualReturn: weightedByBalance(own, a => a.annualReturn) ?? DEFAULT_RETURN,
    withdrawalRate:
      weightedByBalance(own, a => a.withdrawalRate) ?? DEFAULT_WITHDRAWAL_RATE,
  };
  const plan: Assumptions = { ...defaults, ...overrides };
  const investedTotal = sumOf(own.map(a => a.balance));
  const hasSpending = plan.yearlySpending > 0;
  const isTaxed = own.some(a => a.afterTax < 1);

  const fi = projectFi({
    accounts: withOverrides(own, overrides),
    yearlySpending: plan.yearlySpending,
    currentMonth,
  });
  const series: FiSeries[] = [
    {
      id: 'invested',
      name: 'Invested',
      color: theme.chartQual1,
      path: fi.path,
      fiNumber: fi.fiNumber,
      months: fi.months,
    },
  ];

  function setAssumption(key: keyof Assumptions, value: number) {
    // Back at the default, it follows the default again
    const { [key]: _, ...rest } = overrides;
    setStoredOverrides(
      value === defaults[key] ? rest : { ...rest, [key]: value },
    );
  }

  function assumptionNote(
    key: keyof Assumptions,
    source: string,
    shown: string,
  ) {
    return key in overrides && overrides[key] !== defaults[key] ? (
      <Link
        variant="text"
        onClick={() => setAssumption(key, defaults[key])}
        style={{ fontSize: 12, color: theme.pageTextLink }}
      >
        Reset to {shown}
      </Link>
    ) : (
      source
    );
  }

  function toggleAccount(id: string) {
    const next = new Set(pickedIds);
    if (!next.delete(id)) {
      next.add(id);
    }
    setStoredInvested([...next]);
  }

  const money = (amount: number) => format(amount, 'financial-no-decimals');

  return (
    <View
      data-testid="fi-report"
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
            Financial independence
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
              data-testid="fi-date"
              style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}
            >
              {!hasSpending || fi.month == null
                ? '—'
                : monthUtils.format(fi.month, 'MMM yyyy')}
            </FinancialText>
            {hasSpending && fi.months != null && (
              <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
                {fi.months === 0
                  ? "You're there: your investments cover your spending"
                  : `in ${formatSpan(fi.months)}`}
              </Text>
            )}
          </View>
          <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
            {!hasSpending
              ? 'Shows once a month of spending is complete, or type your yearly spending'
              : invested.length === 0
                ? 'Pick the accounts you invest in to project it'
                : fi.months == null
                  ? 'Not within 100 years at this pace'
                  : `${money(investedTotal)} invested of ${money(fi.fiNumber)} needed (${Math.floor((investedTotal / fi.fiNumber) * 100)}%)`}
          </Text>
        </View>

        <ReportField label="Count as invested" htmlFor="fi-accounts">
          <ChecklistPicker
            id="fi-accounts"
            summary={
              invested.length === 0
                ? 'No accounts'
                : invested.length === 1
                  ? invested[0].name
                  : `${invested.length} accounts`
            }
            description="Accounts you'd live off. Each grows and pays out on its own Projected settings, with a 401(k)'s employer match going in."
            items={choices.map(account => ({
              id: account.id,
              name: account.name,
              note: (
                <FinancialText style={{ color: theme.pageTextLight }}>
                  {money(balances.get(account.id) ?? 0)}
                </FinancialText>
              ),
            }))}
            checked={pickedIds}
            onToggle={toggleAccount}
          />
        </ReportField>
      </View>

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          columnGap: 32,
          rowGap: 12,
        }}
      >
        <View style={{ gap: 2 }}>
          <ReportField label="Yearly spending" htmlFor="fi-spending">
            <AmountInput
              key={`fi-spending-${plan.yearlySpending}`}
              id="fi-spending"
              value={plan.yearlySpending}
              sign="+"
              hideSign
              onUpdate={amount =>
                setAssumption('yearlySpending', Math.abs(amount))
              }
              style={{ width: 110 }}
            />
          </ReportField>
          <Text style={NOTE}>
            {assumptionNote(
              'yearlySpending',
              months.length > 0 && months.length < 12
                ? `Last ${months.length} ${months.length === 1 ? 'month' : 'months'}`
                : 'Last 12 months',
              money(defaults.yearlySpending),
            )}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <ReportField label="Saving a month" htmlFor="fi-saving">
            <AmountInput
              key={`fi-saving-${plan.monthlySaving}`}
              id="fi-saving"
              value={plan.monthlySaving}
              sign="+"
              hideSign
              onUpdate={amount =>
                setAssumption('monthlySaving', Math.abs(amount))
              }
              style={{ width: 110 }}
            />
          </ReportField>
          <Text style={NOTE}>
            {assumptionNote(
              'monthlySaving',
              hasMatch
                ? 'Planned contributions and match'
                : 'Planned contributions',
              money(defaults.monthlySaving),
            )}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <ReportField label="Return after inflation" htmlFor="fi-return">
            <PercentInput
              key={`fi-return-${plan.annualReturn}`}
              id="fi-return"
              value={plan.annualReturn}
              max={MAX_RETURN}
              onUpdatePercent={percent =>
                setAssumption('annualReturn', percent)
              }
              style={{ width: 64 }}
            />
          </ReportField>
          <Text style={NOTE}>
            {assumptionNote(
              'annualReturn',
              "Each account's own",
              `${defaults.annualReturn}%`,
            )}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <ReportField label="Withdrawal rate" htmlFor="fi-withdrawal">
            <PercentInput
              key={`fi-withdrawal-${plan.withdrawalRate}`}
              id="fi-withdrawal"
              value={plan.withdrawalRate}
              max={MAX_WITHDRAWAL_RATE}
              onUpdatePercent={percent =>
                setAssumption(
                  'withdrawalRate',
                  percent > 0 ? percent : defaults.withdrawalRate,
                )
              }
              style={{ width: 64 }}
            />
          </ReportField>
          <Text style={NOTE}>
            {assumptionNote(
              'withdrawalRate',
              "Each account's own",
              `${defaults.withdrawalRate}%`,
            )}
          </Text>
        </View>
        <ReportStat
          label="FI number"
          note={`Spending ÷ ${rateFormat.format(fi.effectiveRate)}%${isTaxed ? ' after tax' : ''}`}
        >
          <FinancialText data-testid="fi-number">
            {hasSpending ? money(fi.fiNumber) : '—'}
          </FinancialText>
        </ReportStat>
      </View>

      {hasSpending && invested.length > 0 && (
        <FiChart series={series} currentMonth={currentMonth} />
      )}
    </View>
  );
}

const rateFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

const NOTE = { fontSize: 12, color: theme.pageTextLight } as const;

function roundTo(value: number, step: number) {
  return Math.round(value / step) * step;
}

function sumOf(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}
