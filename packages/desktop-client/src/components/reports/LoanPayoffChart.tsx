import { useState } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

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
import type { LoanPayoffData } from './loanPayoff';

const DEFAULT_HEIGHT = 260;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 52 };
const TOOLTIP_GAP = 14;
const TOOLTIP_HEADING = {
  textAlign: 'right',
  paddingLeft: 8,
  fontSize: 11,
  color: theme.pageTextLight,
} as const;
const TOOLTIP_AMOUNT = { textAlign: 'right', paddingLeft: 8 } as const;

type Series = {
  id: string;
  name: string;
  color: string;
  isProjection: boolean;
  values: ReadonlyMap<string, number>;
  /** Net principal paid since the loan was taken out, by month */
  principalPaid: ReadonlyMap<string, number>;
  /** Interest paid since the loan was taken out, by month, when known */
  interest: ReadonlyMap<string, number>;
};

type LoanPayoffChartProps = {
  data: LoanPayoffData;
  currentMonth: string;
  height?: number;
  /**
   * Called with a future month clicked in the chart, to pay the loan off by
   * then. Clicking is off without it.
   */
  onSelectTarget?: (month: string) => void;
};

/**
 * The amount owed at each month end, then dashed lines projecting it to zero
 * at the minimum payment and, when there is one, with the extra payment.
 */
export function LoanPayoffChart({
  data,
  currentMonth,
  height = DEFAULT_HEIGHT,
  onSelectTarget,
}: LoanPayoffChartProps) {
  const format = useFormat();
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const containerRef = useResizeObserver<HTMLDivElement>(
    rect => setWidth(rect.width),
    { measureOnAttach: true },
  );

  const series = buildSeries(data, currentMonth);
  const lastMonth = [...series.flatMap(s => [...s.values.keys()])]
    .sort()
    .at(-1);
  const firstMonth = [...series.flatMap(s => [...s.values.keys()])].sort()[0];
  const months = monthUtils.rangeInclusive(
    firstMonth ?? data.months[0],
    lastMonth && lastMonth > data.months.at(-1)!
      ? lastMonth
      : data.months.at(-1)!,
  );
  const lastIndex = months.length - 1;

  const allValues = series.flatMap(s => [...s.values.values()]);
  const [yMin, yMax, ticks] = niceScale(0, Math.max(0, ...allValues));

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const step = plotWidth / (lastIndex || 1);
  const x = (i: number) => MARGIN.left + (lastIndex ? i * step : plotWidth / 2);
  const y = (value: number) =>
    MARGIN.top + ((yMax - value) / (yMax - yMin || 1)) * plotHeight;
  const xLabels = pickMonthLabels(months, step);

  function indexAt(event: MouseEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / (rect.width || 1);
    return Math.min(lastIndex, Math.max(0, Math.round(ratio * lastIndex)));
  }

  function onPointerMove(event: PointerEvent<SVGRectElement>) {
    setHoverIndex(indexAt(event));
  }

  const hoverMonth = hoverIndex != null ? months[hoverIndex] : null;
  const canSelectHovered =
    onSelectTarget != null && hoverMonth != null && hoverMonth > currentMonth;
  const hoverRows = hoverMonth
    ? series.filter(
        s =>
          s.values.has(hoverMonth) &&
          // A projection starts from this month's balance, which the
          // balance line already shows; the original schedule doesn't
          !(
            s.isProjection &&
            s.id !== 'original' &&
            hoverMonth === currentMonth
          ),
      )
    : [];
  const tooltipOnLeft = hoverIndex != null && x(hoverIndex) > width / 2;

  return (
    <View style={{ gap: 12 }}>
      <View
        ref={containerRef}
        style={{ position: 'relative', height }}
        data-testid="loan-chart"
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Loan balance from ${formatMonth(months[0])} to ${formatMonth(months[lastIndex])}`}
            style={{ display: 'block', overflow: 'visible' }}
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
                  fill={theme.pageTextLight}
                  style={styles.tnum}
                >
                  {axisFormat.format(integerToAmount(tick))}
                </text>
              </g>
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
                d={linePath(s.values, months, x, y)}
                fill="none"
                stroke={s.color}
                strokeWidth={s.isProjection ? 2 : 2.5}
                strokeDasharray={s.isProjection ? '6 5' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                pointerEvents="none"
              />
            ))}

            {hoverMonth &&
              hoverRows.map(s => (
                <circle
                  key={s.id}
                  cx={x(hoverIndex!)}
                  cy={y(s.values.get(hoverMonth)!)}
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
              style={{ cursor: canSelectHovered ? 'pointer' : undefined }}
              onPointerMove={onPointerMove}
              onPointerLeave={() => setHoverIndex(null)}
              onClick={event => {
                const month = months[indexAt(event)];
                if (onSelectTarget && month > currentMonth) {
                  onSelectTarget(month);
                }
              }}
            />
          </svg>
        )}

        {width > 0 &&
          xLabels.map(({ index, label }) => (
            <Text
              key={months[index]}
              style={{
                position: 'absolute',
                top: height - MARGIN.bottom + 8,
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
              // Slides back inside the chart when there's too little room
              // beside the point; percentages are of the tooltip's own width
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
                gridTemplateColumns: 'auto 1fr auto auto auto',
                alignItems: 'center',
                columnGap: 8,
                rowGap: 6,
              }}
            >
              <Text style={{ gridColumn: 3, ...TOOLTIP_HEADING }}>Owed</Text>
              <Text style={TOOLTIP_HEADING}>Principal paid</Text>
              <Text style={TOOLTIP_HEADING}>Interest paid</Text>
              {hoverRows.map(s => {
                const owed = s.values.get(months[hoverIndex]) ?? 0;
                const interest = s.interest.get(months[hoverIndex]);
                const principalPaid = s.principalPaid.get(months[hoverIndex]);
                return (
                  <View key={s.id} style={{ display: 'contents' }}>
                    <LineSwatch color={s.color} isDashed={s.isProjection} />
                    <Text style={{ color: theme.pageTextLight }}>{s.name}</Text>
                    <FinancialText style={TOOLTIP_AMOUNT}>
                      {format(owed, 'financial')}
                    </FinancialText>
                    <FinancialText style={TOOLTIP_AMOUNT}>
                      {data.start && principalPaid != null
                        ? format(Math.max(0, principalPaid), 'financial')
                        : '—'}
                    </FinancialText>
                    <FinancialText style={TOOLTIP_AMOUNT}>
                      {interest == null ? '—' : format(interest, 'financial')}
                    </FinancialText>
                  </View>
                );
              })}
            </View>
            {canSelectHovered && (
              <Text style={{ color: theme.pageTextLight }}>
                Click to pay it off by {formatMonth(months[hoverIndex])}
              </Text>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * The balance history, then each projection starting from what's owed now so
 * the dashed lines continue the solid one.
 */
function buildSeries(data: LoanPayoffData, currentMonth: string): Series[] {
  const series: Series[] = [];
  // Drawn first, so it sits behind the lines that matter now
  if (data.start && data.original && data.original.months.length > 0) {
    const { start, original } = data;
    series.push({
      id: 'original',
      name: 'Original schedule',
      color: theme.pageTextLight,
      isProjection: true,
      values: new Map([
        [start.month, start.owed],
        ...original.months.map(
          (month, i) => [month, original.owed[i]] as const,
        ),
      ]),
      principalPaid: new Map([
        [start.month, 0],
        ...original.months.map(
          (month, i) =>
            [month, Math.max(0, start.principal - original.owed[i])] as const,
        ),
      ]),
      interest: new Map([
        [start.month, 0],
        ...original.months.map(
          (month, i) => [month, original.interest[i]] as const,
        ),
      ]),
    });
  }
  series.push({
    id: 'owed',
    name: 'Owed',
    color: theme.pageText,
    isProjection: false,
    // Months before the loan was taken out are left off
    values: new Map(
      data.months
        .map((month, i) => [month, data.history[i]] as const)
        .filter((_, i) => data.history.slice(0, i + 1).some(owed => owed > 0)),
    ),
    principalPaid: new Map(
      data.months.map(
        (month, i) => [month, data.historyPrincipalPaid[i]] as const,
      ),
    ),
    interest: new Map(
      data.months.flatMap((month, i) => {
        const interest = data.historyInterest[i];
        return interest == null ? [] : [[month, interest] as const];
      }),
    ),
  });
  const principalNow = data.owed - data.unpaidInterest;
  const projections = [
    {
      id: 'projected',
      name: 'At regular payment',
      color: theme.chartQual1,
      projection: data.base,
    },
    {
      id: 'with-extra',
      name: 'With extra payment',
      color: theme.chartQual2,
      projection: data.withExtra,
    },
  ];
  for (const { id, name, color, projection } of projections) {
    if (projection && projection.months.length > 0) {
      series.push({
        id,
        name,
        color,
        isProjection: true,
        values: new Map([
          [currentMonth, data.owed],
          ...projection.months.map(
            (month, i) => [month, projection.owed[i]] as const,
          ),
        ]),
        principalPaid: new Map([
          [currentMonth, data.netPrincipalPaid],
          ...projection.months.map(
            (month, i) =>
              [
                month,
                data.netPrincipalPaid +
                  Math.max(0, principalNow - projection.owed[i]),
              ] as const,
          ),
        ]),
        // Interest paid so far, then what the projection adds
        interest:
          data.interestToDate == null
            ? new Map()
            : new Map([
                [currentMonth, data.interestToDate],
                ...projection.months.map(
                  (month, i) =>
                    [
                      month,
                      (data.interestToDate ?? 0) + projection.interest[i],
                    ] as const,
                ),
              ]),
      });
    }
  }
  return series;
}

function linePath(
  values: ReadonlyMap<string, number>,
  months: readonly string[],
  x: (i: number) => number,
  y: (value: number) => number,
) {
  const points = months.flatMap((month, i) => {
    const value = values.get(month);
    return value == null ? [] : [`${x(i)},${y(value)}`];
  });
  return points.length > 0 ? `M${points.join('L')}` : '';
}

function formatMonth(month: string) {
  return monthUtils.format(month, 'MMMM yyyy');
}
