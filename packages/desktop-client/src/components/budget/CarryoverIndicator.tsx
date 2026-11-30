import React from 'react';
import type { CSSProperties } from 'react';

import { SvgArrowThinRight } from '@actual-app/components/icons/v1';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';

export type CarryoverIndicatorProps = {
  style?: CSSProperties;
  /** Explains what rolls forward; also shown as a tooltip unless `hasTooltip` is false. */
  label?: string;
  hasTooltip?: boolean;
};

// By default the arrow hangs just past the right edge of its positioned
// parent, so the balance it sits beside stays aligned with the column.
export function CarryoverIndicator({
  style,
  label,
  hasTooltip = true,
}: CarryoverIndicatorProps) {
  const icon = (
    <SvgArrowThinRight
      width={style?.width || 8}
      height={style?.height || 8}
      style={style}
    />
  );

  return (
    <View
      role={label ? 'img' : undefined}
      aria-label={label}
      style={{
        position: 'absolute',
        right: -10,
        top: 0,
        bottom: 0,
        width: 10,
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      {label && hasTooltip ? (
        <Tooltip content={label} placement="top" triggerProps={{ delay: 0 }}>
          {icon}
        </Tooltip>
      ) : (
        icon
      )}
    </View>
  );
}
