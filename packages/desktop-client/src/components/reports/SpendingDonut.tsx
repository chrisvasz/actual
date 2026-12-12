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
  total: number;
  /** Spent per month on average; null when no month is complete */
  monthly: number | null;
  /** The slice to pick out, dimming the others; null for none */
  focusedId: string | null;
  /** Describes the chart for assistive tech */
  label: string;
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
  monthly,
  focusedId,
  label,
}: SpendingDonutProps) {
  const format = useFormat();
  const focused = slices.find(slice => slice.id === focusedId) ?? null;
  const gap = slices.length > 1 ? GAP : 0;

  let offset = 0;
  const arcs = slices.map(slice => {
    const length = total > 0 ? (slice.amount / total) * CIRCUMFERENCE : 0;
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
          stroke={theme.tableBorderSeparator}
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
            strokeWidth={STROKE}
            strokeDasharray={arc.dashArray}
            strokeDashoffset={arc.dashOffset}
            style={{
              opacity: focused && focused.id !== arc.id ? 0.3 : 1,
              transition: 'opacity 150ms',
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
        <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
          {focused ? (
            <>
              <FinancialText>{percent(focused.amount / total)}</FinancialText>{' '}
              of spending
            </>
          ) : (
            monthly != null && (
              <>
                <FinancialText>{format(monthly, 'financial')}</FinancialText> a
                month
              </>
            )
          )}
        </Text>
      </View>
    </View>
  );
}

export function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
