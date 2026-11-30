import { useState } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

import type { NetWorthRow } from './netWorth';

const SIZE = 196;
const THICKNESS = 30;
const GAP_ANGLE = 0.012;
const FADED_OPACITY = 0.2;
/** Room around the ring for the slices' percentages */
const LABEL_PAD = 40;
const LABEL_OFFSET = 8;
/** Slices thinner than this go unlabeled, so labels don't collide */
const MIN_LABELED_SHARE = 0.03;
const BOX = SIZE + LABEL_PAD * 2;

const shareFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 1,
});

const labelFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
});

type NetWorthShareChartProps = {
  /** Each account group's current balance */
  groups: readonly NetWorthRow[];
  colors: ReadonlyMap<string, string>;
  /** The legend item being pointed at, if any */
  focusedId: string | null;
  /** As tall as the chart beside it */
  height: number;
  /** Where that chart's plot is centered, for the ring to line up with it */
  centerY: number;
};

/**
 * Each account group's share of total assets, as a donut. Debts can't be a
 * share of a whole, so they're left out and named in the middle.
 */
export function NetWorthShareChart({
  groups,
  colors,
  focusedId,
  height,
  centerY,
}: NetWorthShareChartProps) {
  const format = useFormat();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const assets = groups.filter(group => group.balance > 0);
  const assetTotal = assets.reduce((sum, group) => sum + group.balance, 0);
  const debtTotal = groups
    .filter(group => group.balance < 0)
    .reduce((sum, group) => sum + group.balance, 0);

  const activeId = hoveredId ?? focusedId;
  const active = assets.find(group => group.id === activeId) ?? null;

  const radius = SIZE / 2;
  const inner = radius - THICKNESS;
  let angle = 0;
  const slices = assets.map(group => {
    const sweep = (group.balance / assetTotal) * Math.PI * 2;
    const slice = { group, start: angle, end: angle + sweep };
    angle += sweep;
    return slice;
  });

  return (
    <View
      data-testid="net-worth-share"
      style={{ position: 'relative', height, width: BOX }}
    >
      <View
        style={{
          position: 'absolute',
          top: centerY - BOX / 2,
          width: BOX,
          height: BOX,
        }}
      >
        <Text
          style={{
            position: 'absolute',
            // Just above the ring, clear of a label at 12 o'clock
            top: LABEL_PAD - 42,
            left: 0,
            right: 0,
            textAlign: 'center',
            fontSize: 13,
            fontWeight: 500,
            color: theme.tableHeaderText,
          }}
        >
          Share
        </Text>
        <svg
          width={BOX}
          height={BOX}
          role="img"
          aria-label={`Share of assets by account group: ${assets
            .map(
              group =>
                `${group.name} ${shareFormat.format(group.balance / assetTotal)}`,
            )
            .join(', ')}`}
          style={{ display: 'block' }}
        >
          <g transform={`translate(${LABEL_PAD} ${LABEL_PAD})`}>
            {assets.length === 0 ? (
              <circle
                cx={radius}
                cy={radius}
                r={radius - THICKNESS / 2}
                fill="none"
                stroke={theme.tableBorder}
                strokeWidth={THICKNESS}
              />
            ) : (
              slices.map(({ group, start, end }) => (
                <path
                  key={group.id}
                  d={
                    slices.length === 1
                      ? ringPath(radius, inner)
                      : arcPath(radius, inner, start, end)
                  }
                  fill={colors.get(group.id)}
                  fillRule="evenodd"
                  opacity={active && active.id !== group.id ? FADED_OPACITY : 1}
                  style={{ transition: 'opacity 120ms' }}
                  onPointerEnter={() => setHoveredId(group.id)}
                  onPointerLeave={() => setHoveredId(null)}
                />
              ))
            )}
            {slices.map(({ group, start, end }) => {
              if (group.balance / assetTotal < MIN_LABELED_SHARE) {
                return null;
              }
              const mid = (start + end) / 2;
              const sin = Math.sin(mid);
              const r = radius + LABEL_OFFSET;
              return (
                <text
                  key={group.id}
                  x={radius + r * sin}
                  y={radius - r * Math.cos(mid)}
                  dy="0.35em"
                  textAnchor={
                    sin > 0.3 ? 'start' : sin < -0.3 ? 'end' : 'middle'
                  }
                  fontSize={11}
                  fontWeight={500}
                  fill={theme.pageTextLight}
                  opacity={active && active.id !== group.id ? FADED_OPACITY : 1}
                  style={{ ...styles.tnum, transition: 'opacity 120ms' }}
                >
                  {labelFormat.format(group.balance / assetTotal)}
                </text>
              );
            })}
          </g>
        </svg>
        <View
          aria-hidden
          style={{
            position: 'absolute',
            inset: LABEL_PAD + THICKNESS + 6,
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            pointerEvents: 'none',
            gap: 2,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              color: theme.pageTextLight,
              maxWidth: '100%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {active ? active.name : 'Assets'}
          </Text>
          <FinancialText style={{ fontSize: 20, fontWeight: 600 }}>
            {active
              ? shareFormat.format(active.balance / assetTotal)
              : format(assetTotal, 'financial')}
          </FinancialText>
          {active ? (
            <FinancialText style={{ fontSize: 12, color: theme.pageTextLight }}>
              {format(active.balance, 'financial')}
            </FinancialText>
          ) : (
            debtTotal < 0 && (
              <FinancialText
                data-testid="net-worth-share-debt"
                style={{ fontSize: 12, color: theme.pageTextLight }}
              >
                {format(debtTotal, 'financial')} debt
              </FinancialText>
            )
          )}
        </View>
      </View>
    </View>
  );
}

/** A ring segment from `start` to `end` radians, clockwise from 12 o'clock */
function arcPath(outer: number, inner: number, start: number, end: number) {
  // A hairline gap between slices, unless that would swallow the slice
  const gap = end - start > GAP_ANGLE * 3 ? GAP_ANGLE : 0;
  const a0 = start + gap / 2;
  const a1 = end - gap / 2;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const point = (r: number, a: number) =>
    `${outer + r * Math.sin(a)} ${outer - r * Math.cos(a)}`;
  return [
    `M ${point(outer, a0)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${point(outer, a1)}`,
    `L ${point(inner, a1)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${point(inner, a0)}`,
    'Z',
  ].join(' ');
}

/** A whole ring, for a single slice */
function ringPath(outer: number, inner: number) {
  const circle = (r: number) =>
    `M ${outer - r} ${outer} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`;
  return `${circle(outer)} ${circle(inner)}`;
}
