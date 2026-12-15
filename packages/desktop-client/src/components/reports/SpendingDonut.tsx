import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

export type DonutSlice = {
  id: string;
  name: string;
  amount: number;
  color: string;
};

type SpendingDonutProps = {
  slices: readonly DonutSlice[];
  /** All spending, net of refunds */
  total: number;
  /** The slice to pick out, dimming the others; null for none */
  focusedId: string | null;
  /** Describes the chart for assistive tech */
  label: string;
  /** A slice the pointer is over, or null when it leaves the ring */
  onHover: (id: string | null) => void;
};

const SIZE = 240;
const RADIUS = 80;
const STROKE = 28;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** The space between slices, along the ring */
const GAP = 1.2;

/**
 * A ring of spending by slice, with the total in its middle, or the focused
 * slice's amount and share.
 */
export function SpendingDonut({
  slices,
  total,
  focusedId,
  label,
  onHover,
}: SpendingDonutProps) {
  const format = useFormat();
  const focused = slices.find(slice => slice.id === focusedId) ?? null;
  const gap = slices.length > 1 ? GAP : 0;

  // The ring is what was spent; refunds that outweighed a row's spending
  // aren't in it
  const ringTotal = slices.reduce((sum, slice) => sum + slice.amount, 0);
  let offset = 0;
  const arcs = slices.map(slice => {
    const length =
      ringTotal > 0 ? (slice.amount / ringTotal) * CIRCUMFERENCE : 0;
    const drawn = Math.max(0.5, length - gap);
    const arc = {
      ...slice,
      dashArray: `${drawn} ${CIRCUMFERENCE - drawn}`,
      dashOffset: -offset,
    };
    offset += length;
    return arc;
  });

  return (
    <View
      style={{
        position: 'relative',
        width: SIZE,
        height: SIZE,
        flexShrink: 0,
      }}
    >
      <svg
        role="img"
        aria-label={label}
        width={SIZE}
        height={SIZE}
        viewBox="0 0 200 200"
        style={{ transform: 'rotate(-90deg)' }}
      >
        <circle
          cx={100}
          cy={100}
          r={RADIUS}
          fill="none"
          stroke={theme.tableBorder}
          strokeWidth={STROKE}
        />
        {arcs.map(arc => (
          <circle
            key={arc.id}
            cx={100}
            cy={100}
            r={RADIUS}
            fill="none"
            stroke={arc.color}
            strokeWidth={focused?.id === arc.id ? STROKE + 6 : STROKE}
            strokeDasharray={arc.dashArray}
            strokeDashoffset={arc.dashOffset}
            onMouseEnter={() => onHover(arc.id)}
            onMouseLeave={() => onHover(null)}
            style={{
              opacity: focused && focused.id !== arc.id ? 0.35 : 1,
              transition: 'opacity 150ms, stroke-width 150ms',
              cursor: 'default',
            }}
          />
        ))}
      </svg>
      <View
        aria-live="polite"
        style={{
          position: 'absolute',
          inset: 0,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          padding: '0 48px',
          textAlign: 'center',
          pointerEvents: 'none',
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
          {focused ? focused.name : 'Spent'}
        </Text>
        <FinancialText style={{ fontSize: 24, fontWeight: 600 }}>
          {format(focused ? focused.amount : total, 'financial')}
        </FinancialText>
        {focused && ringTotal > 0 && (
          <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
            <FinancialText>{percent(focused.amount / ringTotal)}</FinancialText>{' '}
            of spending
          </Text>
        )}
      </View>
    </View>
  );
}

export function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
