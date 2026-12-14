import { useMatch } from 'react-router';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import * as bindings from '#spreadsheet/bindings';

import { AccountTree } from './AccountTree';
import { SidebarBalance } from './SidebarBalance';
import { sectionLabelStyle, stretchedLinkStyle } from './styles';
import type { SidebarAccountSide } from './useSidebarAccountTree';
import { useSidebarBalanceMode } from './useSidebarBalanceMode';

type SideGroupProps = {
  label: string;
  side: 'on' | 'off';
  sideData: SidebarAccountSide;
  balanceTestId: string;
};

export function SideGroup({
  label,
  side,
  sideData,
  balanceTestId,
}: SideGroupProps) {
  const [balanceMode] = useSidebarBalanceMode();
  const to = side === 'on' ? '/accounts/onbudget' : '/accounts/offbudget';
  const isActive = useMatch({ path: to, end: true }) != null;

  return (
    <View style={{ marginTop: spacing.xxs, marginBottom: spacing.sm }}>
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
        })}
      >
        <Link
          variant="internal"
          to={to}
          isExactPathMatch
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            flex: 1,
            minWidth: 0,
            textDecoration: 'none',
            color: theme.sidebarItemText,
            ...stretchedLinkStyle,
          }}
          activeStyle={{ color: theme.sidebarItemTextSelected }}
        >
          <Text style={sectionLabelStyle}>{label}</Text>
          <View style={{ flex: 1 }} />
          <SidebarBalance
            binding={
              side === 'on'
                ? bindings.onBudgetAccountBalanceByMode(balanceMode)
                : bindings.offBudgetAccountBalanceByMode(balanceMode)
            }
            testId={balanceTestId}
            style={{
              fontSize: 12,
              fontWeight: sectionLabelStyle.fontWeight,
              color: 'inherit',
            }}
          />
        </Link>
      </View>
      <AccountTree label={label} side={side} buckets={sideData.buckets} />
    </View>
  );
}
