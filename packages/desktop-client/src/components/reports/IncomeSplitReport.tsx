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
import { usePayees } from '#hooks/usePayees';

import { ChecklistPicker } from './ChecklistPicker';
import { ColorSwatch } from './ColorSwatch';
import { countedMonths } from './expenses';
import type { MonthlyCategorySum } from './expenses';
import { computeIncomeSplit, shareOf, SPLIT_PARTS } from './incomeSplit';
import type { MonthlyAmount, SplitPart } from './incomeSplit';
import {
  IncomeSplitChart,
  percentFormat,
  SPLIT_LABELS,
} from './IncomeSplitChart';
import { ReportField } from './ReportField';
import {
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';

const COLORS: Record<SplitPart, string> = {
  taxes: theme.chartQual4,
  giving: theme.chartQual3,
  spending: theme.chartQual1,
  saving: theme.chartQual2,
};

type IncomeSplitReportProps = {
  /** The month of the budget's first transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * Where income went: how much of it went to taxes, was given, spent and
 * saved, over the range and month by month (year by year past two years).
 * Saving is what income left after the others, so the four always make up
 * all of it.
 */
export function IncomeSplitReport({ earliestMonth }: IncomeSplitReportProps) {
  const format = useFormat();
  const { grouped: categoryGroups } = useCategories();
  const accounts = useAccounts();
  const payees = usePayees();
  const [storedGiving, setGiving] = useLocalPref('reports.split.givingGroups');
  const [storedSaving, setSaving] = useLocalPref('reports.split.savingGroups');
  const [storedTaxPayees, setTaxPayees] = useLocalPref(
    'reports.split.taxPayees',
  );
  const [storedPaychecks, setPaychecks] = useLocalPref(
    'reports.split.paycheckAccounts',
  );
  const [storedRange, setStoredRange] = useLocalPref('reports.split.range');

  const givingGroups = new Set(listOf(storedGiving));
  const savingGroups = new Set(
    listOf(storedSaving).filter(id => !givingGroups.has(id)),
  );
  // Payees merged away or deleted no longer match anything, so they're
  // dropped rather than left picked out of sight
  const payeeItems = payees
    .filter(payee => !payee.transfer_acct)
    .map(({ id, name }) => ({ id, name }));
  const taxPayees = new Set(
    listOf(storedTaxPayees).filter(id =>
      payeeItems.some(payee => payee.id === id),
    ),
  );
  const paycheckAccountItems = accounts
    .filter(account => account.offbudget)
    .filter(
      account =>
        !account.closed || listOf(storedPaychecks).includes(account.id),
    )
    .map(({ id, name, closed }) => ({
      id,
      name: closed ? `${name} (closed)` : name,
    }));
  const paycheckAccounts = new Set(
    listOf(storedPaychecks).filter(id =>
      paycheckAccountItems.some(account => account.id === id),
    ),
  );
  const taxPayeeIds = [...taxPayees].sort();
  const paycheckIds = [...paycheckAccounts].sort();

  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const { start, end } = resolveReportRange(range, lastComplete, earliestMonth);
  // Complete months only: a month's income and bills land at different times
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const firstMonth = months[0] ?? lastComplete;
  const lastMonth = months[months.length - 1] ?? lastComplete;
  const dates = {
    $gte: monthUtils.firstDayOfMonth(firstMonth),
    $lte: monthUtils.lastDayOfMonth(lastMonth),
  };
  // Tax payees count as taxes wherever they are, whatever their category
  const notTaxes = taxPayeeIds.map(id => ({ payee: { $ne: id } }));

  const { data: sums } = useLiveQuery<MonthlyCategorySum>(
    () =>
      q('transactions')
        .filter({
          'account.offbudget': false,
          date: dates,
          // Uncategorized transfers between on-budget accounts move money
          // around the budget without spending it
          $or: [
            { category: { $ne: null } },
            { 'payee.transfer_acct': null },
            { 'payee.transfer_acct.offbudget': true },
          ],
          // A paycheck account's take-home pay is counted from the whole
          // paycheck instead
          $and: [
            ...notTaxes,
            ...paycheckIds.map(id => ({ 'payee.transfer_acct': { $ne: id } })),
          ],
        })
        .groupBy(['category', { $month: '$date' }])
        .select([
          'category',
          { month: { $month: '$date' } },
          { amount: { $sum: '$amount' } },
        ]),
    [firstMonth, lastMonth, taxPayeeIds.join(), paycheckIds.join()],
  );

  const { data: taxes } = useLiveQuery<MonthlyAmount>(
    () =>
      taxPayeeIds.length === 0
        ? null
        : q('transactions')
            .filter({ date: dates, payee: { $oneof: taxPayeeIds } })
            .groupBy([{ $month: '$date' }])
            .select([
              { month: { $month: '$date' } },
              { amount: { $sum: '$amount' } },
            ]),
    [firstMonth, lastMonth, taxPayeeIds.join()],
  );

  // Money into and out of paycheck accounts, apart from taxes and transfers.
  // Summed apart by direction: a premium split off a paycheck often keeps
  // the employer as its payee, and mustn't net out against the gross pay.
  const { data: paycheckIn } = useLiveQuery<MonthlyAmount>(
    () => paycheckQuery(paycheckIds, dates, notTaxes, { $gt: 0 }),
    [firstMonth, lastMonth, taxPayeeIds.join(), paycheckIds.join()],
  );
  const { data: paycheckOut } = useLiveQuery<MonthlyAmount>(
    () => paycheckQuery(paycheckIds, dates, notTaxes, { $lt: 0 }),
    [firstMonth, lastMonth, taxPayeeIds.join(), paycheckIds.join()],
  );

  const split = computeIncomeSplit({
    months,
    sums: sums ?? [],
    taxes: taxes ?? [],
    paycheck: [...(paycheckIn ?? []), ...(paycheckOut ?? [])],
    categoryGroups,
    givingGroups,
    savingGroups,
  });

  const expenseGroups = categoryGroups
    .filter(group => !group.is_income)
    .map(({ id, name }) => ({ id, name }));

  function toggle(values: ReadonlySet<string>, id: string) {
    const next = new Set(values);
    if (!next.delete(id)) {
      next.add(id);
    }
    return [...next];
  }

  function summary(
    items: readonly { id: string; name: string }[],
    picked: ReadonlySet<string>,
    noun: string,
  ) {
    const names = items.filter(item => picked.has(item.id));
    return names.length === 0
      ? 'None'
      : names.length === 1
        ? names[0].name
        : `${names.length} ${noun}`;
  }

  const hasIncome = split.total.income > 0;

  return (
    <View
      data-testid="income-split-report"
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
            Income split
          </Text>
          <View
            style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}
          >
            <FinancialText style={{ fontSize: 13, color: theme.pageTextLight }}>
              {format(split.total.income, 'financial')}
            </FinancialText>
            <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
              income over
            </Text>
            <ReportRangePicker
              label={formatReportRange(range, start, end)}
              ariaLabel="Months split"
              range={range}
              start={start}
              end={end}
              minMonth={earliestMonth ?? currentMonth}
              maxMonth={lastComplete}
              onChange={setStoredRange}
              buttonStyle={{
                fontSize: 13,
                padding: '2px 6px',
                marginLeft: -2,
                color: theme.pageTextLight,
              }}
            />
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
          <ReportField label="Paychecks in" htmlFor="split-paychecks">
            <ChecklistPicker
              id="split-paychecks"
              summary={summary(
                paycheckAccountItems,
                paycheckAccounts,
                'accounts',
              )}
              description="Off-budget accounts that record whole paychecks: gross pay in, then taxes, deductions and take-home pay out. Income counts the gross pay instead of the take-home pay."
              items={paycheckAccountItems}
              checked={paycheckAccounts}
              onToggle={id => setPaychecks(toggle(paycheckAccounts, id))}
            />
          </ReportField>
          <ReportField label="Count as taxes" htmlFor="split-taxes">
            <ChecklistPicker
              id="split-taxes"
              summary={summary(payeeItems, taxPayees, 'payees')}
              description="Payees you pay taxes to, in any account. Refunds from them lower taxes."
              items={payeeItems}
              checked={taxPayees}
              onToggle={id => setTaxPayees(toggle(taxPayees, id))}
              searchLabel="Search payees"
            />
          </ReportField>
          <ReportField label="Count as giving" htmlFor="split-giving">
            <ChecklistPicker
              id="split-giving"
              summary={summary(expenseGroups, givingGroups, 'groups')}
              description="Groups you give through, like charities or church."
              items={expenseGroups}
              checked={givingGroups}
              onToggle={id => {
                setGiving(toggle(givingGroups, id));
                if (savingGroups.has(id)) {
                  setSaving(toggle(savingGroups, id));
                }
              }}
            />
          </ReportField>
          <ReportField label="Count as saving" htmlFor="split-saving">
            <ChecklistPicker
              id="split-saving"
              summary={summary(expenseGroups, savingGroups, 'groups')}
              description="Groups that move money into savings or investments. Income nobody spent or gave counts as saving too."
              items={expenseGroups.filter(group => !givingGroups.has(group.id))}
              checked={savingGroups}
              onToggle={id => setSaving(toggle(savingGroups, id))}
            />
          </ReportField>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 32 }}>
        {SPLIT_PARTS.map(part => {
          const share = shareOf(split.total, part);
          return (
            <View
              key={part}
              data-testid={`split-${part}`}
              style={{ gap: 2, minWidth: 120 }}
            >
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <ColorSwatch color={COLORS[part]} size={8} />
                <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
                  {SPLIT_LABELS[part]}
                </Text>
              </View>
              <FinancialText
                style={{
                  fontSize: 24,
                  fontWeight: 600,
                  color:
                    share != null && share < 0
                      ? theme.numberNegative
                      : undefined,
                }}
              >
                {share == null ? '—' : percentFormat.format(share)}
              </FinancialText>
              <FinancialText
                style={{ fontSize: 12, color: theme.pageTextLight }}
              >
                {format(split.total[part], 'financial')}
              </FinancialText>
            </View>
          );
        })}
      </View>

      {hasIncome ? (
        <IncomeSplitChart split={split} colors={COLORS} />
      ) : (
        <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
          {months.length === 0
            ? 'Shows once a month of transactions is complete'
            : 'No income in these months to split'}
        </Text>
      )}
    </View>
  );
}

/** A stored list of ids, or none when what's stored isn't one. */
function listOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];
}

/**
 * Each month's total going one way through `accounts`, the paycheck
 * accounts, leaving out taxes, transfers and opening balances; null without
 * any accounts.
 */
function paycheckQuery(
  accounts: string[],
  dates: { $gte: string; $lte: string },
  notTaxes: { payee: { $ne: string } }[],
  direction: { $gt: 0 } | { $lt: 0 },
) {
  if (accounts.length === 0) {
    return null;
  }
  return q('transactions')
    .filter({
      account: { $oneof: accounts },
      date: dates,
      amount: direction,
      starting_balance_flag: false,
      'payee.transfer_acct': null,
      $and: notTaxes,
    })
    .groupBy([{ $month: '$date' }])
    .select([{ month: { $month: '$date' } }, { amount: { $sum: '$amount' } }]);
}
