type LineSwatchProps = {
  color: string;
  isDashed?: boolean;
};

/** A short line in a chart line's color and style, for legends. */
export function LineSwatch({ color, isDashed = false }: LineSwatchProps) {
  return (
    <svg width={18} height={4} aria-hidden style={{ flexShrink: 0 }}>
      <line
        x1={1}
        x2={17}
        y1={2}
        y2={2}
        stroke={color}
        strokeWidth={isDashed ? 2 : 3}
        strokeDasharray={isDashed ? '4 3' : undefined}
        strokeLinecap="round"
      />
    </svg>
  );
}
