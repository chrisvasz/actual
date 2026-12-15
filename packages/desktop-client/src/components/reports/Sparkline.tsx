import { View } from '@actual-app/components/view';

export const SPARKLINE_WIDTH = 88;
const HEIGHT = 20;
/** Room for the end dot, so it isn't clipped */
const INSET = 2.5;

type SparklineProps = {
  history: readonly number[];
  color: string;
  /** Fills under the line, for the row in focus */
  isEmphasized?: boolean;
};

/**
 * A row's months as a line from zero to its largest month, ending on a dot
 * at the latest month.
 */
export function Sparkline({
  history,
  color,
  isEmphasized = false,
}: SparklineProps) {
  if (history.length < 2) {
    return <View style={{ width: SPARKLINE_WIDTH, flexShrink: 0 }} />;
  }
  const max = Math.max(...history, 1);
  const min = Math.min(...history, 0);
  const points = history.map((amount, i) => ({
    x: INSET + (i / (history.length - 1)) * (SPARKLINE_WIDTH - INSET * 2),
    y: HEIGHT - INSET - ((amount - min) / (max - min)) * (HEIGHT - INSET * 2),
  }));
  const line = points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  const zeroY =
    HEIGHT - INSET - ((0 - min) / (max - min)) * (HEIGHT - INSET * 2);
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <svg
      width={SPARKLINE_WIDTH}
      height={HEIGHT}
      aria-hidden="true"
      style={{ flexShrink: 0, overflow: 'visible' }}
    >
      <polygon
        points={`${first.x},${zeroY} ${line.join(' ')} ${last.x},${zeroY}`}
        fill={color}
        style={{
          opacity: isEmphasized ? 0.16 : 0,
          transition: 'opacity 150ms',
        }}
      />
      <polyline
        points={line.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ transition: 'stroke 150ms' }}
      />
      <circle
        cx={last.x}
        cy={last.y}
        r={2}
        fill={color}
        style={{ transition: 'fill 150ms' }}
      />
    </svg>
  );
}
