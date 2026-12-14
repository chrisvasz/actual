import { theme } from '@actual-app/components/theme';
import { radius } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

// Marks the header buttons that stay hidden until the row is hovered or
// focused.
export const revealOnHoverAttr = 'data-reveal-on-hover';

// Small square icon button for the Accounts header. It sits above the row's
// stretched link so the button, not the link, gets the click.
export const headerIconButtonClass = css({
  position: 'relative',
  zIndex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 18,
  height: 18,
  padding: 0,
  border: 'none',
  borderRadius: radius.sm,
  color: theme.sidebarTextSubdued,
  backgroundColor: 'transparent',
  cursor: 'pointer',
  outline: 'none',
  '&[data-hovered]': {
    color: theme.sidebarItemText,
    backgroundColor: theme.sidebarItemBackgroundHover,
  },
  '&[data-focus-visible]': {
    boxShadow: `inset 0 0 0 1px ${theme.sidebarItemAccentSelected}`,
  },
});
