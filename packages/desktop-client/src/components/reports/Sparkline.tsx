import { View } from '@actual-app/components/view';

export const SPARKLINE_WIDTH = 72;
const SPARK_HEIGHT = 18;

/** A row's months as a line from zero to its largest month */
export function Sparkline({
  history,
  color,
}: {
  history: readonly number[];
  color: string;
}) {
  if (history.length < 2) {
    return <View style={{ width: SPARKLINE_WIDTH, flexShrink: 0 }} />;
  }
  const max = Math.max(...history, 1);
  const min = Math.min(...history, 0);
  const points = history
    .map((amount, i) => {
      const x = (i / (history.length - 1)) * (SPARKLINE_WIDTH - 2) + 1;
      const y =
        SPARK_HEIGHT - 1 - ((amount - min) / (max - min)) * (SPARK_HEIGHT - 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      width={SPARKLINE_WIDTH}
      height={SPARK_HEIGHT}
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
