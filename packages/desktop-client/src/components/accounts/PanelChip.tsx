import type { ReactNode } from 'react';

import { Button } from '@actual-app/components/button';
import {
  SvgCheveronDown,
  SvgCheveronUp,
} from '@actual-app/components/icons/v1';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { PANEL_TAB_REACH } from './panelTab';
import { useRegisterScroll } from './useRegisterScroll';

type PanelChipProps = {
  /** Shown in small caps above the value */
  label: string;
  /** The label's color, like a balance's sign; muted by default */
  labelColor?: string;
  /** Read out for the button, like "Payoff Mar 2031" */
  ariaLabel: string;
  isOpen: boolean;
  onToggle: () => void;
  testId: string;
  children: ReactNode;
};

/**
 * A figure beside the account's balances that opens or closes a panel
 * below, like Payoff or Contributions. While open it takes the panel's
 * background and border, open at the bottom, and reaches down to meet it
 * like a folder tab.
 */
export function PanelChip({
  label,
  labelColor = theme.pageTextLight,
  ariaLabel,
  isOpen,
  onToggle,
  testId,
  children,
}: PanelChipProps) {
  // Once the panel starts scrolling away its top edge is gone, so the tab
  // closes up into a chip rather than opening onto nothing
  const { hidden } = useRegisterScroll();
  const isJoined = isOpen && hidden === 0;
  const tabBorder = isOpen ? theme.tableBorder : 'transparent';

  return (
    <Button
      variant="bare"
      aria-expanded={isOpen}
      aria-label={`${ariaLabel}, ${isOpen ? 'hide' : 'show'} details`}
      onPress={onToggle}
      style={{
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        textAlign: 'left',
        // The border is always there, transparent while closed, so opening
        // doesn't shift anything. Each side is set every time: mixing the
        // shorthand with overrides leaves a stray color once they're removed
        borderStyle: 'solid',
        borderWidth: 1,
        borderTopColor: tabBorder,
        borderLeftColor: tabBorder,
        borderRightColor: tabBorder,
        borderBottomColor: isJoined ? theme.tableBackground : tabBorder,
        borderRadius: isJoined ? '6px 6px 0 0' : 6,
        padding: `4px 9px ${PANEL_TAB_REACH}px`,
        // Pulled out by its padding and border on each side, so the gap to
        // its neighbors matches the one between the plain balances
        margin: `-5px -10px -${PANEL_TAB_REACH + 1}px -10px`,
        color: theme.pageText,
        // While closed the bare button's own hover background shows
        ...(isOpen && { backgroundColor: theme.tableBackground }),
        // Over the panel's top border while open, so the two join
        position: 'relative',
        zIndex: isJoined ? 1 : 'auto',
      }}
    >
      <View style={{ alignItems: 'flex-start' }}>
        <Text
          style={{
            fontSize: 16,
            fontWeight: 500,
            fontVariantCaps: 'all-small-caps',
            letterSpacing: '0.06em',
            lineHeight: 1,
            color: labelColor,
          }}
        >
          {label}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text data-testid={testId} style={{ fontSize: 22, fontWeight: 500 }}>
            {children}
          </Text>
          {/* Down to open the panel below, up to close it */}
          {isOpen ? (
            <SvgCheveronUp
              width={14}
              height={14}
              style={{ flexShrink: 0, color: theme.pageTextLight }}
            />
          ) : (
            <SvgCheveronDown
              width={14}
              height={14}
              style={{ flexShrink: 0, color: theme.pageTextLight }}
            />
          )}
        </View>
      </View>
    </Button>
  );
}
