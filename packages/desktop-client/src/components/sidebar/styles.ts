import type { CSSProperties } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';

export const sectionLabelStyle = {
  fontSize: 13,
  fontWeight: 600,
} satisfies CSSProperties;

// Group names match the weight of the primary nav items (Budget, Reports,
// …), a step above the accounts under them.
export const groupLabelStyle = {
  fontSize: 13,
  fontWeight: 500,
  color: theme.sidebarItemText,
} satisfies CSSProperties;

// Account group headings end their name with a fold chevron. Accounts in a
// group step in by `foldIndent` under the group's name.
export const foldChevronSize = 12;
export const foldIndent = spacing.md;

export const focusRingStyle = {
  boxShadow: `inset 0 0 0 2px ${theme.sidebarItemAccentSelected}`,
} satisfies CSSProperties;

export const dropZoneStyle = {
  backgroundColor: theme.sidebarItemBackgroundHover,
  boxShadow: `inset 0 0 0 1px ${theme.sidebarItemAccentSelected}`,
  borderRadius: radius.sm,
} satisfies CSSProperties;

// Stretches a link's click target over its nearest positioned ancestor (the
// whole row), so the clickable area matches the row's hover background.
export const stretchedLinkStyle = {
  '::after': {
    content: '""',
    position: 'absolute' as const,
    inset: 0,
  },
} satisfies CSSProperties;
