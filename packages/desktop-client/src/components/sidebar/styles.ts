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

// Account group headings lead with a fold chevron that hangs part-way into
// the row's left padding, so it takes up only `foldChevronSlot` of the row.
// Accounts in a group step in by that slot and its gap, so they line up
// with the group's name.
export const foldChevronSize = 12;
export const foldChevronHang = 4;
export const foldChevronSlot = foldChevronSize - foldChevronHang;
export const foldIndent = foldChevronSlot + spacing.xs;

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
