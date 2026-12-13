import { useState } from 'react';

import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { AccountsHeaderRow } from './AccountsHeaderRow';
import { AccountsToolbar } from './AccountsToolbar';
import { ClosedSection } from './ClosedSection';
import { SideGroup } from './SideGroup';
import { useClosedAccountsOpen } from './useClosedAccountsOpen';
import { useSidebarAccountTree } from './useSidebarAccountTree';

// Below this the whole sidebar scrolls instead, so the account list keeps a
// usable height on short windows.
const MIN_ACCOUNTS_HEIGHT = 160;

export function AccountsSection() {
  const tree = useSidebarAccountTree();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isClosedOpen, toggleClosed] = useClosedAccountsOpen();

  return (
    <>
      <AccountsToolbar />
      <View
        style={{
          height: 1,
          flexShrink: 0,
          backgroundColor: theme.sidebarBorder,
          position: 'relative',
          zIndex: 1,
          boxShadow: isScrolled ? styles.shadow.boxShadow : 'none',
          transition: 'box-shadow .15s',
          clipPath: 'inset(0 0 -8px 0)',
        }}
      />
      <View
        onScroll={e => setIsScrolled(e.currentTarget.scrollTop > 0)}
        style={{
          flexGrow: 1,
          minHeight: MIN_ACCOUNTS_HEIGHT,
          overflowY: 'auto',
          paddingInline: spacing.sm,
          paddingTop: spacing.xs,
        }}
      >
        <View style={{ flexShrink: 0 }}>
          <AccountsHeaderRow />
          {tree.onBudget.buckets.length > 0 && (
            <SideGroup
              label="On budget"
              side="on"
              sideData={tree.onBudget}
              balanceTestId="sidebar-on-budget-balance"
            />
          )}
          {tree.offBudget.buckets.length > 0 && (
            <SideGroup
              label="Off budget"
              side="off"
              sideData={tree.offBudget}
              balanceTestId="sidebar-off-budget-balance"
            />
          )}
          <ClosedSection
            accounts={tree.closed}
            isOpen={isClosedOpen}
            onToggle={toggleClosed}
          />
          <View style={{ height: spacing.md }} />
        </View>
      </View>
    </>
  );
}
