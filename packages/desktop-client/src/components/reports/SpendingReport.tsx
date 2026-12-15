import { useState } from 'react';

import { Button } from '@actual-app/components/button';
import { ModeButton } from '@actual-app/components/mode-button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { useCategories } from '#hooks/useCategories';
import { useLocalPref } from '#hooks/useLocalPref';
import { usePayees } from '#hooks/usePayees';

import { countedMonths, previousMonths } from './expenses';
import { PercentChange } from './PercentChange';
import { ReportField } from './ReportField';
import { ReportLink } from './ReportLink';
import {
  formatMonthSpan,
  formatReportRange,
  parseReportRange,
  resolveReportRange,
} from './reportRange';
import { ReportRangePicker } from './ReportRangePicker';
import { computeSpending } from './spending';
import { SpendingDonut } from './SpendingDonut';
import type { DonutSlice } from './SpendingDonut';
import { SpendingTable } from './SpendingTable';
import { useSpendingFlows } from './useSpendingFlows';

const HUES = [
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
/** How strong each round through the hues is, so no two rows match */
const ROUND_STRENGTHS = [100, 58, 32];

/** Rows shown at first, then how many each "show more" adds */
const FIRST_PAGE = 15;
const NEXT_PAGE = 10;

const REST_ID = 'rest';

type SpendingReportProps = {
  /** The month of the first on-budget transaction, or null without any */
  earliestMonth: string | null;
  /** Shows the Income split report, whose settings shape spending */
  onOpenIncomeSplit: () => void;
};

/**
 * What the spending was made of over a range of months, by category with
 * each category's payees, or by payee with each payee's categories: a ring
 * of the largest beside a table of all of them. Spending is counted as on
 * every report, so its total is Income split's spending.
 */
export function SpendingReport({
  earliestMonth,
  onOpenIncomeSplit,
}: SpendingReportProps) {
  const payees = usePayees();
  const { grouped: categoryGroups } = useCategories();

  const [storedGroupBy, setGroupBy] = useLocalPref('reports.spending.groupBy');
  const groupBy = storedGroupBy === 'payee' ? 'payee' : 'category';

  const [storedRange, setStoredRange] = useLocalPref('reports.spending.range');
  const range = parseReportRange(storedRange);
  const currentMonth = monthUtils.currentMonth();
  const lastComplete = monthUtils.prevMonth(currentMonth);
  const { start, end } = resolveReportRange(range, lastComplete, earliestMonth);
  // Complete months only, as on the other reports
  const months = countedMonths(start, end, currentMonth, earliestMonth);
  const previous = previousMonths(months, earliestMonth);
  const firstMonth = months[0] ?? lastComplete;
  const lastMonth = months[months.length - 1] ?? lastComplete;

  const flows = useSpendingFlows(previous?.[0] ?? firstMonth, lastMonth);

  const [shownCount, setShownCount] = useState(FIRST_PAGE);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const spending = computeSpending({
    months,
    lines: flows.spending,
    categoryGroups,
    payeeNames: new Map(payees.map(payee => [payee.id, payee.name])),
  });
  const {
    total,
    history: totalHistory,
    groups,
  } = groupBy === 'payee' ? spending.byPayee : spending.byCategory;
  const previousMonthSet = new Set(previous ?? []);
  const previousTotal = previous
    ? flows.spending
        .filter(line => previousMonthSet.has(line.month))
        .reduce((sum, line) => sum + line.amount, 0)
    : null;
  const change =
    previousTotal != null && previousTotal > 0 && total > 0
      ? (total - previousTotal) / previousTotal
      : null;
  const shownGroups = groups.slice(0, shownCount);
  const hiddenGroups = groups.slice(shownCount);
  const noun = groupBy === 'payee' ? 'payees' : 'categories';
  const more =
    hiddenGroups.length > 0
      ? {
          id: REST_ID,
          name: `${hiddenGroups.length} more ${noun}`,
          amount: sumOf(hiddenGroups.map(group => group.amount)),
          share: sumOf(hiddenGroups.map(group => group.share)),
          history: totalHistory.map((_, i) =>
            sumOf(hiddenGroups.map(group => group.history[i])),
          ),
        }
      : null;

  // Every row shown gets a slice and a color of its own; the rest share one
  // gray slice. Refunds can outweigh spending, and what's left has no place
  // in the ring.
  const slices: DonutSlice[] = shownGroups
    .filter(group => group.amount > 0)
    .map((group, i) => ({
      id: group.id,
      name: group.name,
      amount: group.amount,
      color: sliceColor(i),
    }));
  if (more && more.amount > 0) {
    slices.push({
      id: REST_ID,
      name: more.name,
      amount: sumOf(
        hiddenGroups.map(group => group.amount).filter(amount => amount > 0),
      ),
      color: theme.reportsGray,
    });
  }
  const sliceOf = new Map(slices.map(slice => [slice.id, slice]));
  const focusedGroup = hoveredId ?? openedId;
  const focusedSlice = focusedGroup
    ? (sliceOf.get(focusedGroup) ?? null)
    : null;

  function changeGroupBy(next: 'category' | 'payee') {
    setGroupBy(next);
    setShownCount(FIRST_PAGE);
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
        <View style={{ gap: 4 }}>
          <Text
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: theme.tableHeaderText,
            }}
          >
            Spending
          </Text>
          <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
            {change != null && previous && (
              <>
                <PercentChange change={change} isGood={change < 0} /> vs. prev{' '}
                {previous.length === 1 ? 'month' : `${previous.length} months`}{' '}
                ·{' '}
              </>
            )}
            Leaves out taxes, giving and saving, as set on{' '}
            <ReportLink onPress={onOpenIncomeSplit}>Income split</ReportLink>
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
              focusedId={focusedSlice?.id ?? null}
              label={`Spending by ${groupBy}, ${span}`}
              onHover={setHoveredId}
            />
          </View>
          <View style={{ flex: '999 1 480px', minWidth: 0, gap: 10 }}>
            <SpendingTable
              groupBy={groupBy}
              groups={shownGroups}
              total={total}
              totalHistory={totalHistory}
              colorOf={id => sliceOf.get(id)?.color ?? theme.reportsGray}
              expanded={expanded}
              focusedId={focusedGroup}
              onToggle={toggleGroup}
              onHover={setHoveredId}
              more={more}
              nextCount={Math.min(NEXT_PAGE, hiddenGroups.length)}
              onShowMore={() => setShownCount(shownCount + NEXT_PAGE)}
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
              {shownCount > FIRST_PAGE && groups.length > FIRST_PAGE && (
                <Button
                  variant="bare"
                  style={{ fontSize: 12, padding: '2px 6px' }}
                  onPress={() => setShownCount(FIRST_PAGE)}
                >
                  Show top {FIRST_PAGE}
                </Button>
              )}
              <Text>Opening a row picks out its slice.</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * The color of the `i`th slice: each hue in turn, then each again paler,
 * so the first few dozen rows all differ.
 */
function sliceColor(i: number): string {
  const hue = HUES[i % HUES.length];
  const strength =
    ROUND_STRENGTHS[Math.floor(i / HUES.length) % ROUND_STRENGTHS.length];
  return strength === 100
    ? hue
    : `color-mix(in srgb, ${hue} ${strength}%, ${theme.tableBackground})`;
}

function sumOf(values: readonly number[]) {
  return values.reduce((sum, value) => sum + value, 0);
}
