import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import type { Key } from 'react-aria-components';

import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

import type { SidebarBalanceMode } from '#spreadsheet/bindings';

import { useSidebarBalanceMode } from './useSidebarBalanceMode';

const modes: Array<{ id: SidebarBalanceMode; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'cleared', label: 'Cleared' },
];

// Picks whether the sidebar balances sum every transaction or only cleared
// ones, shown as a labeled pair so the current mode is always readable.
export function BalanceModeToggle() {
  const [balanceMode, setBalanceMode] = useSidebarBalanceMode();

  return (
    <ToggleButtonGroup
      aria-label="Sidebar balances"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[balanceMode]}
      onSelectionChange={(keys: Set<Key>) => {
        const mode = modes.find(({ id }) => keys.has(id));
        if (mode) {
          setBalanceMode(mode.id);
        }
      }}
      className={css({
        display: 'flex',
        border: `1px solid ${theme.sidebarItemBackgroundHover}`,
        borderRadius: radius.sm,
        overflow: 'hidden',
        flexShrink: 0,
      })}
    >
      {modes.map(({ id, label }) => (
        <ToggleButton
          key={id}
          id={id}
          className={css({
            border: 'none',
            background: 'transparent',
            color: theme.sidebarTextSubdued,
            fontSize: 11,
            fontFamily: 'inherit',
            paddingBlock: 1,
            paddingInline: spacing.xs + spacing.xxs,
            cursor: 'pointer',
            outline: 'none',
            '&[data-hovered]': { color: theme.sidebarItemText },
            '&[data-selected]': {
              backgroundColor: theme.sidebarItemBackgroundSelected,
              color: theme.sidebarItemTextSelected,
              fontWeight: 600,
            },
            '&[data-focus-visible]': {
              boxShadow: `inset 0 0 0 1px ${theme.sidebarItemAccentSelected}`,
            },
          })}
        >
          {label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
