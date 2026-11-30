import { useState } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { ColorSwatch } from './ColorSwatch';
import { LineSwatch } from './LineSwatch';

type LegendItem = { id: string; name: string };

type ChartLegendProps = {
  /** The bars' groups, each in its color */
  groups: readonly LegendItem[];
  /** The line drawn over the bars */
  total: LegendItem;
  colors: ReadonlyMap<string, string>;
  /** Whether the line is dashed */
  isTotalDashed?: boolean;
  'data-testid'?: string;
  /**
   * Called with the id of the item pointed at, or else the one clicked to
   * pin it, and with null when there's neither
   */
  onFocusItem: (id: string | null) => void;
};

/**
 * Names a chart's bars and line, and reports the item being pointed at.
 * Clicking an item pins it, so it stays focused while the pointer moves
 * over the chart; clicking it again unpins it.
 */
export function ChartLegend({
  groups,
  total,
  colors,
  isTotalDashed = false,
  'data-testid': testId,
  onFocusItem,
}: ChartLegendProps) {
  const [pointedId, setPointedId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  function update(pointed: string | null, pinned: string | null) {
    setPointedId(pointed);
    setPinnedId(pinned);
    onFocusItem(pointed ?? pinned);
  }

  return (
    <View
      role="group"
      aria-label="Chart legend"
      data-testid={testId}
      // Two rows, as tall as the header beside it, filling columns left to
      // right as groups are added
      style={{
        display: 'grid',
        gridTemplateRows: 'repeat(2, auto)',
        gridAutoFlow: 'column',
        justifyContent: 'start',
        columnGap: 4,
        marginLeft: 'auto',
      }}
    >
      {[...groups, total].map(row => (
        <button
          key={row.id}
          type="button"
          aria-pressed={pinnedId === row.id}
          onMouseEnter={() => update(row.id, pinnedId)}
          onMouseLeave={() => update(null, pinnedId)}
          onFocus={() => update(row.id, pinnedId)}
          onBlur={() => update(null, pinnedId)}
          onClick={() => update(pointedId, pinnedId === row.id ? null : row.id)}
          className={css({
            all: 'unset',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '3px 10px',
            borderRadius: 4,
            fontSize: 13,
            cursor: 'pointer',
            ':hover, :focus-visible, &[aria-pressed="true"]': {
              backgroundColor: theme.tableRowBackgroundHover,
            },
            ':focus-visible': {
              outline: `2px solid ${theme.tableBorderSelected}`,
            },
          })}
        >
          {row === total && isTotalDashed ? (
            <LineSwatch color={theme.pageText} isDashed />
          ) : row === total ? (
            <View
              aria-hidden
              style={{
                width: 14,
                height: 3,
                borderRadius: 2,
                flexShrink: 0,
                backgroundColor: theme.pageText,
              }}
            />
          ) : (
            <ColorSwatch color={colors.get(row.id)} />
          )}
          <Text>{row.name}</Text>
        </button>
      ))}
    </View>
  );
}
