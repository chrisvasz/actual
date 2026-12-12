import type { ComponentProps, ComponentType, SVGProps } from 'react';

import { Button } from '@actual-app/components/button';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

import { aboveStretchedLinkStyle } from './styles';

type SidebarIconButtonProps = {
  Icon:
    | ComponentType<SVGProps<SVGElement>>
    | ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  /** Set for a button that opens a menu: whether that menu is open */
  isMenuOpen?: boolean;
  onPress: ComponentProps<typeof Button>['onPress'];
};

export function SidebarIconButton({
  Icon,
  label,
  isMenuOpen,
  onPress,
}: SidebarIconButtonProps) {
  const opensMenu = isMenuOpen != null;

  return (
    <Button
      variant="bare"
      aria-label={label}
      aria-haspopup={opensMenu ? 'menu' : undefined}
      aria-expanded={opensMenu ? isMenuOpen : undefined}
      onPress={onPress}
      className={css({
        ...aboveStretchedLinkStyle,
        color: isMenuOpen
          ? theme.sidebarItemTextSelected
          : theme.sidebarTextSubdued,
        backgroundColor: isMenuOpen
          ? theme.sidebarControlBackground
          : 'transparent',
        '&[data-hovered], &[data-focus-visible]': {
          backgroundColor: 'transparent',
          color: theme.sidebarItemTextSelected,
        },
        '&[data-focus-visible]': {
          boxShadow: `inset 0 0 0 1px ${theme.sidebarItemAccentSelected}`,
        },
      })}
      style={{
        width: 24,
        height: 24,
        marginBlock: -spacing.xxs,
        padding: 0,
        borderRadius: radius.sm,
      }}
    >
      <Icon width={12} height={12} style={{ flexShrink: 0 }} />
    </Button>
  );
}
