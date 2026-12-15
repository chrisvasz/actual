import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';

import { ChecklistPicker } from './ChecklistPicker';
import { ColorSwatch } from './ColorSwatch';
import { countedMonths } from './expenses';
import { computeIncomeSplit, shareOf, SPLIT_PARTS } from './incomeSplit';
import type { SplitPart } from './incomeSplit';
import {
  IncomeSplitChart,
  percentFormat,
  SPLIT_LABELS,
} from './IncomeSplitChart';
import { ReportField } from './ReportField';
import { ReportLink } from './ReportLink';
import {
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import type { ReportRange } from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';
import { useSpendingFlows, useSpendingSettings } from './useSpendingFlows';

const COLORS: Record<SplitPart, string> = {
  taxes: theme.chartQual4,
  giving: theme.chartQual3,
  spending: theme.chartQual1,
  saving: theme.chartQual2,
};

type IncomeSplitReportProps = {
  /** The month of the budget's first transaction, or null without any */
  earliestMonth: string | null;
  /** Shows what the spending was made of over `range` */
  onOpenSpending: (range: ReportRange) => void;
};

/**
 * Where income went: how much of it went to taxes, was given, spent and
 * saved, over the range and month by month (year by year past two years).
 * Saving is what income left after the others, so the four always make up
 * all of it. Its settings decide what every spending report counts.
 */
export function IncomeSplitReport({
  earliestMonth,
  onOpenSpending,
}: IncomeSplitReportProps) {
  const format = useFormat();
  const { grouped: categoryGroups } = useCategories();
  const {
    givingGroups,
    taxPayees,
    paycheckAccounts,
    payeeItems,
    paycheckAccountItems,
    setGiving,
    setTaxPayees,
    setPaychecks,
  } = useSpendingSettings();
  const [storedRange, setStoredRange] = useLocalPref('reports.split.range');

  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const { start, end } = resolveReportRange(range, lastComplete, earliestMonth);
  // Complete months only: a month's income and bills land at different times
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const firstMonth = months[0] ?? lastComplete;
  const lastMonth = months[months.length - 1] ?? lastComplete;

  const flows = useSpendingFlows(firstMonth, lastMonth);
  const split = computeIncomeSplit({ months, flows });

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
              minMonth={
                earliestMonth && earliestMonth < lastComplete
                  ? earliestMonth
                  : lastComplete
              }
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
              description="Off-budget accounts that record whole paychecks: gross pay in, then taxes, deductions and take-home pay out. Income counts the gross pay instead of the take-home pay, and deductions like health premiums count as spending."
              items={paycheckAccountItems}
              checked={paycheckAccounts}
              onToggle={id => setPaychecks(toggle(paycheckAccounts, id))}
            />
          </ReportField>
          <ReportField label="Count as taxes" htmlFor="split-taxes">
            <ChecklistPicker
              id="split-taxes"
              summary={summary(payeeItems, taxPayees, 'payees')}
              description="Payees you pay taxes to, in any account. Refunds from them lower taxes. Taxes aren't spending on any report."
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
              description="Groups you give through, like charities or church. Giving isn't spending on any report."
              items={expenseGroups}
              checked={givingGroups}
              onToggle={id => setGiving(toggle(givingGroups, id))}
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
                data-testid={`split-${part}-amount`}
                style={{ fontSize: 12, color: theme.pageTextLight }}
              >
                {format(split.total[part], 'financial')}
              </FinancialText>
              {part === 'spending' && months.length > 0 && (
                <ReportLink onPress={() => onOpenSpending(range)}>
                  See what it was spent on
                </ReportLink>
              )}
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
