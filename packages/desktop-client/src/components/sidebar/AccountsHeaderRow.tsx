import { useMatch } from 'react-router';

import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import * as bindings from '#spreadsheet/bindings';

import { AddAccountButton } from './AddAccountButton';
import { ClearedBalancesButton } from './ClearedBalancesButton';
import { EditAccountGroupsButton } from './EditAccountGroupsButton';
import { revealOnHoverAttr } from './headerIconButtonStyle';
import { SidebarBalance } from './SidebarBalance';
import { sectionLabelStyle, stretchedLinkStyle } from './styles';
import { useSidebarBalanceMode } from './useSidebarBalanceMode';

export function AccountsHeaderRow() {
  const [balanceMode] = useSidebarBalanceMode();
  const isActive = useMatch({ path: '/accounts', end: true }) != null;

  return (
    <View
      className={css({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        paddingBlock: spacing.xs,
        paddingInline: spacing.sm,
        borderRadius: radius.sm,
        backgroundColor: isActive
          ? theme.sidebarItemBackgroundSelected
          : undefined,
        '&:hover': {
          backgroundColor: isActive
            ? theme.sidebarItemBackgroundSelected
            : theme.sidebarItemBackgroundHover,
        },
        // Keep the menu out of sight until the row is pointed at or focused;
        // touch screens have no hover, so it stays visible there.
        '@media (hover: hover)': {
          [`&:not(:hover):not(:focus-within) [${revealOnHoverAttr}]`]: {
            opacity: 0,
          },
        },
      })}
    >
      <Link
        variant="internal"
        to="/accounts"
        isExactPathMatch
        style={{
          ...sectionLabelStyle,
          // The heading over the whole account list sits a step heavier.
          fontWeight: 600,
          textDecoration: 'none',
          color: theme.sidebarItemText,
          ...stretchedLinkStyle,
        }}
        activeStyle={{ color: theme.sidebarItemTextSelected }}
      >
        Accounts
      </Link>
      {/* The glyphs are small inside their 18px buttons, so the buttons sit
          flush against each other rather than taking the row's gap. */}
      <View style={{ flexDirection: 'row' }}>
        <AddAccountButton />
        <EditAccountGroupsButton />
      </View>
      <View style={{ flex: 1 }} />
      <ClearedBalancesButton />
      <SidebarBalance
        binding={bindings.allAccountBalanceByMode(balanceMode)}
        testId="sidebar-all-accounts-balance"
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: isActive
            ? theme.sidebarItemTextSelected
            : theme.sidebarItemText,
        }}
      />
    </View>
  );
}
