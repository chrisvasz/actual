import { Fragment, useState } from 'react';
import type { PointerEvent } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useResizeObserver } from '#hooks/useResizeObserver';

import { ColorSwatch } from './ColorSwatch';
import { shareOf, SPLIT_PARTS } from './incomeSplit';
import type { IncomeSplit, SplitPart, SplitPeriod } from './incomeSplit';

const HEIGHT = 276;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 44 };
const MAX_BAR_WIDTH = 80;
const BAR_WIDTH_RATIO = 0.9;
const MIN_BAR_GAP = 20;
const BAR_RADIUS = 4;
const TOOLTIP_GAP = 14;
const MIN_LABEL_WIDTH = 40;

export const SPLIT_LABELS: Record<SplitPart, string> = {
  taxes: 'Taxes',
  giving: 'Giving',
  spending: 'Spending',
  saving: 'Saving',
};

export const percentFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 1,
});

const axisFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
});

type IncomeSplitChartProps = {
  split: IncomeSplit;
  colors: Readonly<Record<SplitPart, string>>;
};

/**
 * Each period's income as a bar of its giving, saving, spending and taxes
 * shares, which fill it to 100%. When more went out than came in, giving,
 * spending and taxes reach past the 100% line and there's no saving to
 * show.
 */
export function IncomeSplitChart({ split, colors }: IncomeSplitChartProps) {
  const format = useFormat();
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const containerRef = useResizeObserver<HTMLDivElement>(
    rect => setWidth(rect.width),
    { measureOnAttach: true },
  );

  const { periods } = split;
  // Past 100% only as far as a period's stack reaches, capped so one lean
  // month doesn't flatten the rest. A refund's negative share isn't drawn,
  // so the stack can reach past what went out.
  const yMax = Math.min(
    2,
    Math.max(
      1,
      ...periods.map(period => stackShares(period).at(-1)?.edge ?? 0),
    ),
  );
  const tickStep = yMax > 1.5 ? 0.5 : 0.25;
  const ticks: number[] = [];
  for (let tick = 0; tick <= yMax + 0.001; tick += tickStep) {
    ticks.push(tick);
  }

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slotWidth = plotWidth / (periods.length || 1);
  const barWidth = Math.max(
    1,
    Math.min(
      MAX_BAR_WIDTH,
      slotWidth * BAR_WIDTH_RATIO,
      slotWidth - MIN_BAR_GAP,
    ),
  );
  const x = (i: number) => MARGIN.left + (i + 0.5) * slotWidth;
  const y = (share: number) =>
    MARGIN.top + ((yMax - Math.min(share, yMax)) / yMax) * plotHeight;
  const labelEvery = Math.ceil(MIN_LABEL_WIDTH / (slotWidth || 1));

  function onPointerMove(event: PointerEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / (rect.width || 1);
    setHoverIndex(
      Math.min(
        periods.length - 1,
        Math.max(0, Math.floor(ratio * periods.length)),
      ),
    );
  }

  const hovered = hoverIndex != null ? periods[hoverIndex] : null;
  const tooltipOnLeft = hoverIndex != null && x(hoverIndex) > width / 2;

  return (
    <View
      ref={containerRef}
      style={{ position: 'relative', height: HEIGHT }}
      data-testid="income-split-chart"
    >
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label="Income split into giving, saving, spending and taxes by period"
          style={{ display: 'block', overflow: 'visible' }}
        >
          {hoverIndex != null && (
            <rect
              x={x(hoverIndex) - slotWidth / 2}
              y={MARGIN.top}
              width={slotWidth}
              height={plotHeight}
              fill={theme.tableHeaderText}
              fillOpacity={0.12}
              pointerEvents="none"
            />
          )}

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
                {axisFormat.format(tick)}
              </text>
            </g>
          ))}

          {periods.map((period, i) => (
            <g key={period.start} pointerEvents="none">
              {stackShares(period).map(segment => (
                <path
                  key={segment.part}
                  fill={colors[segment.part]}
                  d={segmentPath({
                    left: x(i) - barWidth / 2,
                    width: barWidth,
                    baseY: y(segment.base),
                    edgeY: y(segment.edge),
                    isOutermost: segment.isOutermost,
                  })}
                />
              ))}
            </g>
          ))}

          {/* All of income, which overspent periods reach past */}
          {yMax > 1 && (
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y(1)}
              y2={y(1)}
              stroke={theme.pageText}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              pointerEvents="none"
            />
          )}

          {periods.map(
            (period, i) =>
              i % labelEvery === 0 && (
                <text
                  key={period.start}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  fontSize={11}
                  fill={theme.pageTextLight}
                >
                  {!period.isYear && (i === 0 || period.start.endsWith('-01'))
                    ? monthUtils.format(period.start, 'MMM yyyy')
                    : period.label}
                </text>
              ),
          )}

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

      {hovered && hoverIndex != null && (
        <View
          role="tooltip"
          style={{
            position: 'absolute',
            top: MARGIN.top,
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
            {periodTitle(hovered)}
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
            {[...SPLIT_PARTS].reverse().map(part => {
              const share = shareOf(hovered, part);
              return (
                <Fragment key={part}>
                  <ColorSwatch color={colors[part]} size={8} />
                  <Text style={{ color: theme.pageTextLight }}>
                    {SPLIT_LABELS[part]}
                  </Text>
                  <FinancialText
                    style={{
                      textAlign: 'right',
                      color:
                        hovered[part] < 0 ? theme.numberNegative : undefined,
                    }}
                  >
                    {format(hovered[part], 'financial')}
                  </FinancialText>
                  <FinancialText
                    style={{ textAlign: 'right', paddingLeft: 8, minWidth: 48 }}
                  >
                    {share == null ? '—' : percentFormat.format(share)}
                  </FinancialText>
                </Fragment>
              );
            })}
            <View
              style={{
                gridColumn: '1 / -1',
                borderTop: `1px solid ${theme.tooltipBorder}`,
              }}
            />
            <Text style={{ gridColumn: '1 / 3', fontWeight: 600 }}>Income</Text>
            <FinancialText style={{ textAlign: 'right', fontWeight: 600 }}>
              {format(hovered.income, 'financial')}
            </FinancialText>
            <View />
          </View>
          {hovered.income <= 0 && (
            <Text style={{ color: theme.pageTextLight }}>
              No income to split
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

function periodTitle(period: SplitPeriod) {
  if (!period.isYear) {
    return monthUtils.format(period.start, 'MMMM yyyy');
  }
  return period.months.length === 12
    ? period.label
    : `${period.label} (${monthUtils.format(period.months[0], 'MMM')} – ${monthUtils.format(period.months[period.months.length - 1], 'MMM')})`;
}

/**
 * A period's giving, then saving, spending and taxes, stacked up from zero as
 * shares of income. Only shares above zero have a segment; a refund-heavy
 * or overspent period shows what it can.
 */
function stackShares(period: SplitPeriod) {
  if (period.income <= 0) {
    return [];
  }
  let top = 0;
  const segments = SPLIT_PARTS.flatMap(part => {
    const share = shareOf(period, part) ?? 0;
    if (share <= 0) {
      return [];
    }
    const base = top;
    top += share;
    return [{ part, base, edge: top, isOutermost: false }];
  });
  const last = segments[segments.length - 1];
  if (last) {
    last.isOutermost = true;
  }
  return segments;
}

/** A bar segment's outline, rounded only at the top of the stack. */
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
  const height = Math.max(1, baseY - edgeY);
  const end = baseY - height;
  const right = left + width;
  const radius = isOutermost ? Math.min(BAR_RADIUS, width / 2, height) : 0;
  const shoulder = end + radius;
  return [
    `M${left},${baseY}`,
    `V${shoulder}`,
    `Q${left},${end} ${left + radius},${end}`,
    `H${right - radius}`,
    `Q${right},${end} ${right},${shoulder}`,
    `V${baseY}Z`,
  ].join('');
}
