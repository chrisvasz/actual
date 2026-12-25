import { Fragment, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { integerToAmount } from '@actual-app/core/shared/util';
import { css } from '@emotion/css';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useResizeObserver } from '#hooks/useResizeObserver';

import { niceScale, pickMonthLabels } from './chartScale';
import { ColorSwatch } from './ColorSwatch';
import type { ExpenseData, ExpenseGroup, ExpenseRow } from './expenses';

const HEIGHT = 276;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 52 };
const MAX_BAR_WIDTH = 80;
const BAR_WIDTH_RATIO = 0.9;
const MIN_BAR_GAP = 20;
const BAR_RADIUS = 4;
const TOOLTIP_GAP = 14;
const PARTIAL_OPACITY = 0.4;

const axisFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

type ExpensesChartProps = {
  data: ExpenseData;
  /** The counted groups, in stacking order */
  groups: readonly ExpenseGroup[];
  colors: ReadonlyMap<string, string>;
  /** The legend item being pointed at, if any */
  focusedId: string | null;
  /** The month picked to break down, if any */
  selectedMonth: string | null;
  onSelectMonth: (month: string | null) => void;
};

/**
 * What each complete month's spending was, stacked by category group, with
 * the average across those months as a dashed line. The current month so far
 * shows faded at the end. Pointing at a group in the legend leaves only its
 * bars and draws its own average; hovering a month breaks it down by group,
 * or by category while a group is pointed at. Clicking a month picks it, and
 * clicking it again lets it go.
 */
export function ExpensesChart({
  data,
  groups,
  colors,
  focusedId,
  selectedMonth,
  onSelectMonth,
}: ExpensesChartProps) {
  const format = useFormat();
  const formatAmount = (value: number) => format(value, 'financial');
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const containerRef = useResizeObserver<HTMLDivElement>(
    rect => setWidth(rect.width),
    { measureOnAttach: true },
  );

  const { months, total, monthToDate } = data;
  const columns = monthToDate ? [...months, monthToDate.month] : months;
  const partialIndex = monthToDate ? months.length : null;
  // The scale covers every group even while one is focused, so the axis
  // holds still and the bars stay comparable
  const allStacks = stackSpending(columns, groups);
  const [yMin, yMax, ticks] = niceScale(
    Math.min(0, ...allStacks.lowest),
    Math.max(0, total.average, ...allStacks.highest),
  );
  const focusedGroup = groups.find(group => group.id === focusedId) ?? null;
  const stacks = focusedGroup
    ? stackSpending(columns, [focusedGroup])
    : allStacks;
  const averageRow: ExpenseRow = focusedGroup ?? total;

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slotWidth = plotWidth / (columns.length || 1);
  const barWidth = Math.max(
    1,
    Math.min(
      MAX_BAR_WIDTH,
      slotWidth * BAR_WIDTH_RATIO,
      slotWidth - MIN_BAR_GAP,
    ),
  );
  const x = (i: number) => MARGIN.left + (i + 0.5) * slotWidth;
  const y = (value: number) =>
    MARGIN.top + ((yMax - value) / (yMax - yMin || 1)) * plotHeight;
  const lastIndex = columns.length - 1;

  const selectedIndex = selectedMonth ? columns.indexOf(selectedMonth) : -1;
  // One month at a time is in the tab order; the arrow keys reach the rest
  const tabIndex = selectedIndex >= 0 ? selectedIndex : lastIndex;

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Escape') {
      onSelectMonth(null);
      return;
    }
    const step =
      event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const next = event.currentTarget.parentElement?.children[index + step];
    if (step !== 0 && next instanceof HTMLElement) {
      event.preventDefault();
      next.focus();
    }
  }

  /** A row's spending and budget in the hovered month, and its average */
  function figureCells(row: ExpenseRow, index: number, isBold = false) {
    const spent = spentIn(row, index);
    const budget = budgetIn(row, index);
    const cell = {
      textAlign: 'right',
      paddingLeft: 8,
      fontWeight: isBold ? 600 : undefined,
    } as const;
    return [
      <FinancialText
        key="spent"
        style={{
          ...cell,
          paddingLeft: 0,
          // Over budget
          color:
            budget != null && spent > budget ? theme.numberNegative : undefined,
        }}
      >
        {formatAmount(spent)}
      </FinancialText>,
      <FinancialText key="budget" style={cell}>
        {budget == null ? '—' : formatAmount(budget)}
      </FinancialText>,
      <FinancialText key="average" style={cell}>
        {formatAmount(row.average)}
      </FinancialText>,
    ];
  }

  const tooltipOnLeft = hoverIndex != null && x(hoverIndex) > width / 2;
  // A group without categories, like Uncategorized, breaks down into itself
  const tooltipRows: readonly ExpenseRow[] = focusedGroup
    ? focusedGroup.categories.length > 0
      ? focusedGroup.categories
      : [focusedGroup]
    : groups;

  return (
    <View
      ref={containerRef}
      style={{ position: 'relative', height: HEIGHT }}
      data-testid="expenses-chart"
    >
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Spending by month and category group, averaging ${formatAmount(total.average)} a month`}
          style={{ display: 'block', overflow: 'visible' }}
        >
          {/* Under the grid lines, so they stay visible across them */}
          {[...new Set([selectedIndex, hoverIndex ?? -1])]
            .filter(index => index >= 0)
            .map(index => (
              <rect
                key={index}
                x={x(index) - slotWidth / 2}
                y={MARGIN.top}
                width={slotWidth}
                height={plotHeight}
                fill={theme.tableHeaderText}
                fillOpacity={index === selectedIndex ? 0.2 : 0.12}
                pointerEvents="none"
              />
            ))}

          {ticks.map(tick => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                stroke={theme.tableBorder}
                shapeRendering="crispEdges"
              />
              <text
                x={MARGIN.left - 10}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                fontSize={11}
                fill={theme.pageTextLight}
                style={styles.tnum}
              >
                {axisFormat.format(integerToAmount(tick))}
              </text>
            </g>
          ))}

          {stacks.bands.map(band => (
            <g
              key={band.key}
              fill={colors.get(band.groupId)}
              pointerEvents="none"
            >
              {columns.map(
                (month, i) =>
                  band.edge[i] !== band.base[i] && (
                    <path
                      key={month}
                      opacity={i === partialIndex ? PARTIAL_OPACITY : 1}
                      d={segmentPath({
                        left: x(i) - barWidth / 2,
                        width: barWidth,
                        baseY: y(band.base[i]),
                        edgeY: y(band.edge[i]),
                        isOutermost:
                          band.edge[i] === stacks.highest[i] ||
                          band.edge[i] === stacks.lowest[i],
                      })}
                    />
                  ),
              )}
            </g>
          ))}

          {months.length > 0 && (
            <g pointerEvents="none">
              {/* A halo sets the line apart from bars of a similar color */}
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(averageRow.average)}
                y2={y(averageRow.average)}
                stroke={theme.tableBackground}
                strokeWidth={5}
              />
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(averageRow.average)}
                y2={y(averageRow.average)}
                stroke={theme.pageText}
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            </g>
          )}

          {pickMonthLabels(columns, slotWidth).map(({ index, label }) => (
            <text
              key={columns[index]}
              x={x(index)}
              y={HEIGHT - 8}
              textAnchor="middle"
              fontSize={11}
              fontWeight={index === selectedIndex ? 600 : undefined}
              fill={
                index === selectedIndex ? theme.pageText : theme.pageTextLight
              }
            >
              {label}
            </text>
          ))}
        </svg>
      )}

      {width > 0 && (
        <div
          role="group"
          aria-label="Months"
          onPointerLeave={() => setHoverIndex(null)}
          style={{
            position: 'absolute',
            top: MARGIN.top,
            left: MARGIN.left,
            width: plotWidth,
            // Down over the month's label
            height: HEIGHT - MARGIN.top,
            display: 'flex',
          }}
        >
          {columns.map((month, i) => (
            <button
              key={month}
              type="button"
              aria-pressed={i === selectedIndex}
              aria-label={`${monthUtils.format(month, 'MMMM yyyy')}, ${formatAmount(spentIn(total, i))} spent`}
              tabIndex={i === tabIndex ? 0 : -1}
              className={monthButtonClass}
              onPointerEnter={() => setHoverIndex(i)}
              onClick={event => {
                // Safari doesn't focus a clicked button, and Escape needs it
                event.currentTarget.focus();
                onSelectMonth(i === selectedIndex ? null : month);
              }}
              onKeyDown={event => onKeyDown(event, i)}
            />
          ))}
        </div>
      )}

      {hoverIndex != null && (
        <View
          role="tooltip"
          style={{
            position: 'absolute',
            top: MARGIN.top,
            // Slides back inside the chart when there's too little room
            // beside the bar; percentages are of the tooltip's own width
            ...(tooltipOnLeft
              ? {
                  right: width - x(hoverIndex) + TOOLTIP_GAP,
                  transform: `translateX(max(0px, 100% - ${x(hoverIndex) - TOOLTIP_GAP}px))`,
                }
              : {
                  left: x(hoverIndex) + TOOLTIP_GAP,
                  transform: `translateX(min(0px, ${width - x(hoverIndex) - TOOLTIP_GAP}px - 100%))`,
                }),
            width: 'max-content',
            pointerEvents: 'none',
            backgroundColor: theme.tooltipBackground,
            color: theme.tooltipText,
            border: `1px solid ${theme.tooltipBorder}`,
            borderRadius: 6,
            padding: '10px 12px',
            fontSize: 12,
            gap: 6,
            minWidth: 200,
            zIndex: 1,
            boxShadow:
              '0 15px 30px 0 rgba(0, 0, 0, 0.11), 0 5px 15px 0 rgba(0, 0, 0, 0.08)',
          }}
        >
          <Text style={{ fontWeight: 600, fontSize: 13 }}>
            {monthUtils.format(columns[hoverIndex], 'MMMM yyyy')}
            {hoverIndex === partialIndex && ' so far'}
            {focusedGroup && ` · ${focusedGroup.name}`}
          </Text>
          <View
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto 1fr auto auto auto',
              alignItems: 'center',
              columnGap: 8,
              rowGap: 6,
            }}
          >
            {['Spent', 'Budgeted', 'Avg / month'].map((heading, i) => (
              <Text
                key={heading}
                style={{
                  gridColumn: i + 3,
                  textAlign: 'right',
                  paddingLeft: i > 0 ? 8 : 0,
                  color: theme.pageTextLight,
                }}
              >
                {heading}
              </Text>
            ))}
            {tooltipRows
              .filter(
                row =>
                  !focusedGroup ||
                  spentIn(row, hoverIndex) !== 0 ||
                  budgetIn(row, hoverIndex) != null,
              )
              .map(row => (
                <Fragment key={row.id}>
                  {focusedGroup ? (
                    <View />
                  ) : (
                    <ColorSwatch color={colors.get(row.id)} size={8} />
                  )}
                  <Text style={{ color: theme.pageTextLight }}>{row.name}</Text>
                  {figureCells(row, hoverIndex)}
                </Fragment>
              ))}
            <View
              style={{
                gridColumn: '1 / -1',
                borderTop: `1px solid ${theme.tooltipBorder}`,
              }}
            />
            <Text style={{ gridColumn: '1 / 3', fontWeight: 600 }}>
              {focusedGroup ? focusedGroup.name : 'Total'}
            </Text>
            {figureCells(focusedGroup ?? total, hoverIndex, true)}
          </View>
          {hoverIndex === partialIndex && (
            <Text style={{ color: theme.pageTextLight }}>
              Not in the average until the month is over
            </Text>
          )}
          {hoverIndex !== selectedIndex && (
            <Text style={{ color: theme.pageTextLight }}>
              Click to see where it went
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const monthButtonClass = css({
  flex: 1,
  minWidth: 0,
  padding: 0,
  border: 0,
  borderRadius: 4,
  background: 'none',
  cursor: 'pointer',
  outline: 'none',
  '&:focus-visible': {
    boxShadow: `inset 0 0 0 2px ${theme.formInputBorderSelected}`,
  },
});

type Band = {
  key: string;
  groupId: string;
  /** The side nearest zero */
  base: number[];
  /** The side away from zero */
  edge: number[];
};

/** A row's spending in a column: a counted month, or the month so far */
function spentIn(row: ExpenseRow, index: number) {
  return index < row.history.length ? row.history[index] : row.monthToDate;
}

function budgetIn(row: ExpenseRow, index: number) {
  return row.budgetHistory?.[index] ?? null;
}

/**
 * Stacks each group's spending up from zero, in the order given. Refunds
 * that outweigh a month's spending stack down from zero instead, so segments
 * never cross it.
 */
function stackSpending(
  columns: readonly string[],
  groups: readonly ExpenseGroup[],
) {
  const top = columns.map(() => 0);
  const bottom = columns.map(() => 0);
  const bands: Band[] = [];
  for (const group of groups) {
    const spent = columns.map((_, i) => spentIn(group, i));
    for (const stack of [top, bottom]) {
      const isRefund = stack === bottom;
      const base = [...stack];
      spent.forEach((value, i) => {
        stack[i] += isRefund ? Math.min(0, value) : Math.max(0, value);
      });
      if (stack.some((value, i) => value !== base[i])) {
        bands.push({
          key: `${group.id}-${isRefund ? 'refunds' : 'spending'}`,
          groupId: group.id,
          base,
          edge: [...stack],
        });
      }
    }
  }
  return { bands, highest: top, lowest: bottom };
}

/**
 * A bar segment's outline. Only the end of a stack is rounded, so segments
 * butt up against each other; a sliver keeps a visible height.
 */
function segmentPath({
  left,
  width,
  baseY,
  edgeY,
  isOutermost,
}: {
  left: number;
  width: number;
  baseY: number;
  edgeY: number;
  isOutermost: boolean;
}) {
  const direction = edgeY < baseY ? -1 : 1;
  const height = Math.max(1, Math.abs(edgeY - baseY));
  const end = baseY + direction * height;
  const right = left + width;
  const radius = isOutermost ? Math.min(BAR_RADIUS, width / 2, height) : 0;
  const shoulder = end - direction * radius;
  return [
    `M${left},${baseY}`,
    `V${shoulder}`,
    `Q${left},${end} ${left + radius},${end}`,
    `H${right - radius}`,
    `Q${right},${end} ${right},${shoulder}`,
    `V${baseY}Z`,
  ].join('');
}
