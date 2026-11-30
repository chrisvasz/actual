import { useId, useState } from 'react';
import type { PointerEvent } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { integerToAmount } from '@actual-app/core/shared/util';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useResizeObserver } from '#hooks/useResizeObserver';

import { axisFormat, niceScale, pickMonthLabels } from './chartScale';
import { LineSwatch } from './LineSwatch';

const HEIGHT = 240;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 52 };
const TOOLTIP_GAP = 14;

export type FiSeries = {
  id: string;
  name: string;
  color: string;
  /** The invested balance at the end of this month and each one after */
  path: readonly number[];
  /** What's needed invested; drawn as a dashed line */
  fiNumber: number;
  /** Months from now until `fiNumber` is reached, null when it isn't */
  months: number | null;
};

type FiChartProps = {
  series: readonly FiSeries[];
  /** `yyyy-MM` */
  currentMonth: string;
};

/**
 * The invested balance projected month by month, with each FI number as a
 * dashed line and a dot where the balance reaches it.
 */
export function FiChart({ series, currentMonth }: FiChartProps) {
  const format = useFormat();
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const containerRef = useResizeObserver<HTMLDivElement>(
    rect => setWidth(rect.width),
    { measureOnAttach: true },
  );

  const length = Math.max(...series.map(s => s.path.length));
  const lastIndex = Math.max(1, length - 1);
  const months = monthUtils.rangeInclusive(
    currentMonth,
    monthUtils.addMonths(currentMonth, lastIndex),
  );
  // Fits the FI lines and the balances up to a little past them, so a path
  // that runs on for decades doesn't flatten everything else
  const fiMax = Math.max(...series.map(s => s.fiNumber));
  const pathMax = Math.max(...series.flatMap(s => s.path));
  const [yMin, yMax, ticks] = niceScale(0, Math.min(pathMax, fiMax * 1.5));

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const step = plotWidth / lastIndex;
  const x = (i: number) => MARGIN.left + i * step;
  const y = (value: number) =>
    MARGIN.top + ((yMax - value) / (yMax - yMin || 1)) * plotHeight;
  const xLabels = pickMonthLabels(months, step);
  const clipId = useId();

  function onPointerMove(event: PointerEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / (rect.width || 1);
    setHoverIndex(
      Math.min(lastIndex, Math.max(0, Math.round(ratio * lastIndex))),
    );
  }

  const hoverRows =
    hoverIndex == null ? [] : series.filter(s => s.path[hoverIndex] != null);
  const tooltipOnLeft = hoverIndex != null && x(hoverIndex) > width / 2;

  return (
    <View style={{ gap: 12 }}>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}
        data-testid="fi-legend"
      >
        {series.map(s => (
          <View
            key={s.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <LineSwatch color={s.color} />
            <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
              {s.name}
            </Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <LineSwatch color={theme.pageTextLight} isDashed />
          <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
            FI number
          </Text>
        </View>
      </View>
      <View
        ref={containerRef}
        style={{ position: 'relative', height: HEIGHT }}
        data-testid="fi-chart"
      >
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Projected invested balance from ${formatMonth(months[0])} to ${formatMonth(months[lastIndex])}`}
            style={{ display: 'block', overflow: 'visible' }}
          >
            <defs>
              <clipPath id={clipId}>
                <rect
                  x={0}
                  y={MARGIN.top - 6}
                  width={width}
                  height={plotHeight + 12}
                />
              </clipPath>
            </defs>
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

            {series.map(s => (
              <line
                key={`fi-${s.id}`}
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(s.fiNumber)}
                y2={y(s.fiNumber)}
                stroke={s.color}
                strokeWidth={1.5}
                strokeDasharray="6 5"
                opacity={0.7}
              />
            ))}

            {hoverIndex != null && (
              <line
                x1={x(hoverIndex)}
                x2={x(hoverIndex)}
                y1={MARGIN.top}
                y2={MARGIN.top + plotHeight}
                stroke={theme.pageTextLight}
                strokeDasharray="2 3"
                pointerEvents="none"
              />
            )}

            {series.map(s => (
              <path
                key={s.id}
                d={`M${s.path.map((value, i) => `${x(i)},${y(value)}`).join('L')}`}
                fill="none"
                stroke={s.color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                pointerEvents="none"
                clipPath={`url(#${clipId})`}
              />
            ))}

            {series.map(
              s =>
                s.months != null &&
                s.months < s.path.length && (
                  <circle
                    key={`dot-${s.id}`}
                    cx={x(s.months)}
                    cy={y(s.fiNumber)}
                    r={5}
                    fill={s.color}
                    stroke={theme.tableBackground}
                    strokeWidth={2}
                    pointerEvents="none"
                  />
                ),
            )}

            {hoverIndex != null &&
              hoverRows
                .filter(s => s.path[hoverIndex] <= yMax)
                .map(s => (
                  <circle
                    key={`hover-${s.id}`}
                    cx={x(hoverIndex)}
                    cy={y(s.path[hoverIndex])}
                    r={4}
                    fill={s.color}
                    stroke={theme.tableBackground}
                    strokeWidth={2}
                    pointerEvents="none"
                  />
                ))}

            <rect
              x={MARGIN.left}
              y={MARGIN.top}
              width={plotWidth}
              height={plotHeight}
              fill="transparent"
              onPointerMove={onPointerMove}
              onPointerLeave={() => setHoverIndex(null)}
            />
          </svg>
        )}

        {width > 0 &&
          xLabels.map(({ index, label }) => (
            <Text
              key={months[index]}
              style={{
                position: 'absolute',
                top: HEIGHT - MARGIN.bottom + 8,
                left: x(index),
                transform: 'translateX(-50%)',
                fontSize: 11,
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
                color: theme.pageTextLight,
              }}
            >
              {label}
            </Text>
          ))}

        {hoverIndex != null && hoverRows.length > 0 && (
          <View
            role="tooltip"
            style={{
              position: 'absolute',
              top: MARGIN.top,
              ...(tooltipOnLeft
                ? { right: width - x(hoverIndex) + TOOLTIP_GAP }
                : { left: x(hoverIndex) + TOOLTIP_GAP }),
              width: 'max-content',
              pointerEvents: 'none',
              backgroundColor: theme.tooltipBackground,
              color: theme.tooltipText,
              border: `1px solid ${theme.tooltipBorder}`,
              borderRadius: 6,
              padding: '10px 12px',
              fontSize: 12,
              gap: 6,
              boxShadow:
                '0 15px 30px 0 rgba(0, 0, 0, 0.11), 0 5px 15px 0 rgba(0, 0, 0, 0.08)',
            }}
          >
            <Text style={{ fontWeight: 600, fontSize: 13 }}>
              End of {formatMonth(months[hoverIndex])}
            </Text>
            <View
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 1fr auto auto',
                alignItems: 'center',
                columnGap: 8,
                rowGap: 6,
              }}
            >
              {hoverRows.map(s => {
                const value = s.path[hoverIndex];
                return (
                  <View key={s.id} style={{ display: 'contents' }}>
                    <LineSwatch color={s.color} />
                    <Text style={{ color: theme.pageTextLight }}>{s.name}</Text>
                    <FinancialText
                      style={{ textAlign: 'right', paddingLeft: 8 }}
                    >
                      {format(value, 'financial-no-decimals')}
                    </FinancialText>
                    <Text
                      style={{
                        ...styles.tnum,
                        textAlign: 'right',
                        color: theme.pageTextLight,
                      }}
                    >
                      {s.fiNumber > 0
                        ? `${Math.floor((value / s.fiNumber) * 100)}%`
                        : ''}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

function formatMonth(month: string) {
  return monthUtils.format(month, 'MMMM yyyy');
}
