import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { View } from '@actual-app/components/view';

import { useResizeObserver } from '#hooks/useResizeObserver';

import { useRegisterScroll } from './useRegisterScroll';

/** Space between the panel and the name and balances above it */
const DEFAULT_GAP_ABOVE = 16;

type ScrollAwayPanelProps = {
  /** Space above the panel, px */
  gapAbove?: number;
  children: ReactNode;
};

/**
 * Holds the panel an account's page shows under its name and balances, like
 * the loan payoff or contribution panel. Scrolling the page slides it up and
 * away before the transactions scroll (see `RegisterScroll`). Render it only
 * while the panel shows: unmounting it gives the space back.
 */
export function ScrollAwayPanel({
  gapAbove = DEFAULT_GAP_ABOVE,
  children,
}: ScrollAwayPanelProps) {
  const { hidden, setCollapsibleHeight } = useRegisterScroll();
  const [height, setHeight] = useState(0);
  const measureRef = useResizeObserver<HTMLDivElement>(
    rect => {
      setHeight(rect.height);
      setCollapsibleHeight(rect.height);
    },
    { measureOnAttach: true },
  );

  useEffect(() => () => setCollapsibleHeight(0), [setCollapsibleHeight]);

  return (
    // Clips the panel as it slides up and away
    <View
      style={{
        flexShrink: 0,
        // `clip`, not `hidden`: the browser can't scroll it to show a
        // focused input, which would shift the panel out of place
        overflow: 'clip',
        height: height > 0 ? Math.max(0, height - hidden) : undefined,
      }}
    >
      {/* Doesn't shrink to the clip's height, so it's measured at its
          full height when its content grows */}
      <View ref={measureRef} style={{ marginTop: -hidden, flexShrink: 0 }}>
        <View style={{ height: gapAbove }} />
        {children}
      </View>
    </View>
  );
}
