import { useState } from 'react';

import { styles } from '@actual-app/components/styles';
import type { CSSProperties } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { integerToAmount } from '@actual-app/core/shared/util';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useResizeObserver } from '#hooks/useResizeObserver';

import { niceScale, pickMonthLabels } from './chartScale';
import type { ExpenseData } from './expenses';
import { LineSwatch } from './LineSwatch';

const HEIGHT = 220;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 52 };
const MAX_BAR_WIDTH = 36;
const PARTIAL_OPACITY = 0.35;
const LEGEND_ITEM_STYLE = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 6,
} satisfies CSSProperties;

const axisFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

type ExpensesChartProps = {
  data: ExpenseData;
};

/**
 * What was spent each complete month as a bar, with the average across them
 * as a line. The current month so far shows faded after them.
 */
export function ExpensesChart({ data }: ExpensesChartProps) {
  const format = useFormat();
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const containerRef = useResizeObserver<HTMLDivElement>(
    rect => setWidth(rect.width),
    { measureOnAttach: true },
  );

  const { total, monthToDate } = data;
  const bars = [
    ...data.months.map((month, i) => ({
      month,
      amount: total.history[i],
      isPartial: false,
    })),
    ...(monthToDate ? [{ ...monthToDate, isPartial: true }] : []),
  ];
  const [yMin, yMax, ticks] = niceScale(
    Math.min(0, ...bars.map(bar => bar.amount)),
    Math.max(0, total.average, ...bars.map(bar => bar.amount)),
  );

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slot = plotWidth / (bars.length || 1);
  const barWidth = Math.min(MAX_BAR_WIDTH, slot * 0.7);
  const x = (i: number) => MARGIN.left + slot * (i + 0.5);
  const y = (value: number) =>
    MARGIN.top + ((yMax - value) / (yMax - yMin || 1)) * plotHeight;

  const hovered = hoverIndex == null ? null : bars[hoverIndex];
  const tooltipOnLeft = hoverIndex != null && x(hoverIndex) > width / 2;

  return (
    <View style={{ gap: 12 }}>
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
            aria-label={`Expenses by month, averaging ${format(total.average, 'financial')}`}
            style={{ display: 'block', overflow: 'visible' }}
            onPointerLeave={() => setHoverIndex(null)}
          >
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
                  fill={theme.pageTextSubdued}
                  style={styles.tnum}
                >
                  {axisFormat.format(integerToAmount(tick))}
                </text>
              </g>
            ))}

            {bars.map((bar, i) => {
              const top = y(Math.max(0, bar.amount));
              const bottom = y(Math.min(0, bar.amount));
              return (
                <g key={bar.month}>
                  {hoverIndex === i && (
                    <rect
                      x={x(i) - slot / 2}
                      y={MARGIN.top}
                      width={slot}
                      height={plotHeight}
                      fill={theme.tableRowBackgroundHover}
                      pointerEvents="none"
                    />
                  )}
                  <rect
                    x={x(i) - barWidth / 2}
                    y={top}
                    width={barWidth}
                    height={Math.max(1, bottom - top)}
                    rx={2}
                    fill={theme.chartQual1}
                    fillOpacity={bar.isPartial ? PARTIAL_OPACITY : 1}
                    pointerEvents="none"
                  />
                  {/* Each month's whole column takes the hover */}
                  <rect
                    x={x(i) - slot / 2}
                    y={MARGIN.top}
                    width={slot}
                    height={plotHeight}
                    fill="transparent"
                    onPointerEnter={() => setHoverIndex(i)}
                  />
                </g>
              );
            })}

            {data.months.length > 0 && (
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(total.average)}
                y2={y(total.average)}
                stroke={theme.pageText}
                strokeWidth={2}
                strokeDasharray="6 4"
                pointerEvents="none"
              />
            )}

            {pickMonthLabels(
              bars.map(bar => bar.month),
              slot,
            ).map(({ index, label }) => (
              <text
                key={bars[index].month}
                x={x(index)}
                y={HEIGHT - 8}
                textAnchor="middle"
                fontSize={11}
                fill={theme.pageTextSubdued}
              >
                {label}
              </text>
            ))}
          </svg>
        )}

        {hovered && hoverIndex != null && (
          <View
            role="tooltip"
            style={{
              position: 'absolute',
              top: MARGIN.top,
              ...(tooltipOnLeft
                ? { right: width - x(hoverIndex) + slot / 2 + 6 }
                : { left: x(hoverIndex) + slot / 2 + 6 }),
              pointerEvents: 'none',
              backgroundColor: theme.tooltipBackground,
              color: theme.tooltipText,
              border: `1px solid ${theme.tooltipBorder}`,
              borderRadius: 6,
              padding: '10px 12px',
              fontSize: 12,
              gap: 4,
              minWidth: 160,
              boxShadow:
                '0 15px 30px 0 rgba(0, 0, 0, 0.11), 0 5px 15px 0 rgba(0, 0, 0, 0.08)',
            }}
          >
            <Text style={{ fontWeight: 600, fontSize: 13 }}>
              {monthUtils.format(hovered.month, 'MMMM yyyy')}
              {hovered.isPartial && ' so far'}
            </Text>
            <FinancialText style={{ fontSize: 14, fontWeight: 600 }}>
              {format(hovered.amount, 'financial')}
            </FinancialText>
            {hovered.isPartial ? (
              <Text style={{ color: theme.pageTextSubdued }}>
                Not counted in the average yet
              </Text>
            ) : (
              data.months.length > 1 && (
                <FinancialText style={{ color: theme.pageTextSubdued }}>
                  {formatDifference(hovered.amount - total.average, value =>
                    format(value, 'financial'),
                  )}
                </FinancialText>
              )
            )}
          </View>
        )}
      </View>

      <View
        aria-hidden
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: '6px 16px',
          paddingLeft: MARGIN.left,
          fontSize: 12,
          color: theme.pageTextSubdued,
        }}
      >
        <View style={LEGEND_ITEM_STYLE}>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 2,
              backgroundColor: theme.chartQual1,
            }}
          />
          <Text>Spent</Text>
        </View>
        <View style={LEGEND_ITEM_STYLE}>
          <LineSwatch color={theme.pageText} isDashed />
          <Text>Average</Text>
        </View>
        {monthToDate && (
          <View style={LEGEND_ITEM_STYLE}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 2,
                backgroundColor: theme.chartQual1,
                opacity: PARTIAL_OPACITY,
              }}
            />
            <Text>This month so far</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function formatDifference(
  difference: number,
  formatAmount: (value: number) => string,
) {
  if (difference === 0) {
    return 'Exactly the average';
  }
  return `${formatAmount(Math.abs(difference))} ${difference > 0 ? 'above' : 'below'} average`;
}
