import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { FinancialText } from '#components/FinancialText';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useLocalPref } from '#hooks/useLocalPref';

import { ChecklistPicker } from './ChecklistPicker';
import { ColorSwatch } from './ColorSwatch';
import { countedMonths } from './expenses';
import type { MonthlyCategorySum } from './expenses';
import {
  computeIncomeSplit,
  guessSplitGroups,
  shareOf,
  SPLIT_PARTS,
} from './incomeSplit';
import type { SplitPart } from './incomeSplit';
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
  giving: theme.chartQual3,
  spending: theme.chartQual1,
  saving: theme.chartQual2,
};

type IncomeSplitReportProps = {
  /** The month of the budget's first transaction, or null without any */
  earliestMonth: string | null;
};

/**
 * Where income went: how much of it was given, spent and saved, over the
 * range and month by month (year by year past two years). Saving is what
 * income left after the other two, so the three always make up all of it.
 */
export function IncomeSplitReport({ earliestMonth }: IncomeSplitReportProps) {
  const format = useFormat();
  const { grouped: categoryGroups } = useCategories();
  const [storedGiving, setGiving] = useLocalPref('reports.split.givingGroups');
  const [storedSaving, setSaving] = useLocalPref('reports.split.savingGroups');
  const [storedRange, setStoredRange] = useLocalPref('reports.split.range');

  // Until groups are picked, go by their names
  const guess = guessSplitGroups(categoryGroups);
  const givingGroups = new Set(
    Array.isArray(storedGiving) ? storedGiving : guess.giving,
  );
  const savingGroups = new Set(
    (Array.isArray(storedSaving) ? storedSaving : guess.saving).filter(
      id => !givingGroups.has(id),
    ),
  );

  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const { start, end } = resolveReportRange(range, lastComplete, earliestMonth);
  // Complete months only: a month's income and bills land at different times
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const firstMonth = months[0] ?? lastComplete;
  const lastMonth = months[months.length - 1] ?? lastComplete;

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

  const split = computeIncomeSplit({
    months,
    sums: sums ?? [],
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

  function summary(picked: ReadonlySet<string>) {
    const names = expenseGroups.filter(group => picked.has(group.id));
    return names.length === 0
      ? 'None'
      : names.length === 1
        ? names[0].name
        : `${names.length} groups`;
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
          <ReportField label="Count as giving" htmlFor="split-giving">
            <ChecklistPicker
              id="split-giving"
              summary={summary(givingGroups)}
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
              summary={summary(savingGroups)}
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
