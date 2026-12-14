import { useState } from 'react';
import { TreeItem, TreeItemContent } from 'react-aria-components';
import { useLocation } from 'react-router';

import { InitialFocus } from '@actual-app/components/initial-focus';
import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useReopenAccount, useUpdateAccount } from '#accounts';
import { useUnclearedBeforeReconciliationCount } from '#components/accounts/unclearedBeforeReconciliation';
import { useContextMenu } from '#hooks/useContextMenu';
import { usePendingValue } from '#hooks/usePendingValue';
import { useUpdatedAccounts } from '#hooks/useUpdatedAccounts';
import { openAccountCloseModal, pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import * as bindings from '#spreadsheet/bindings';
import { isTouchDevice } from '#util/isTouchDevice';

import { DragHandle } from './DragHandle';
import { SidebarBalance } from './SidebarBalance';
import { focusRingStyle, foldIndent } from './styles';
import { treeKeys } from './treeKeys';
import { useSidebarBalanceMode } from './useSidebarBalanceMode';

type AccountRowProps = {
  account: AccountEntity;
  isClosed?: boolean;
};

export function AccountRow({ account, isClosed }: AccountRowProps) {
  const [balanceMode] = useSidebarBalanceMode();
  const dispatch = useDispatch();
  const location = useLocation();
  const updatedAccounts = useUpdatedAccounts();
  const isUpdated = !isClosed && updatedAccounts.includes(account.id);
  const [isEditing, setIsEditing] = useState(false);
  const href = `/accounts/${account.id}`;
  const isActive = location.pathname === href;
  const unclearedBeforeCount = useUnclearedBeforeReconciliationCount(account);

  const reopenAccount = useReopenAccount();
  const updateAccount = useUpdateAccount();
  const { valueOr: pendingNameOr, showUntil: showNameUntil } =
    usePendingValue<string>();
  const name = pendingNameOr(account.name);

  const [rowElement, setRowElement] = useState<HTMLDivElement | null>(null);
  useContextMenu({
    triggerRef: { current: rowElement },
    enabled: !isTouchDevice(),
    items: [
      {
        name: 'account-rename',
        text: 'Rename',
        onClick: () => setIsEditing(true),
      },
      isClosed
        ? {
            name: 'account-reopen',
            text: 'Reopen',
            onClick: () => void reopenAccount({ id: account.id }),
          }
        : {
            name: 'account-close',
            text: 'Close',
            onClick: () =>
              dispatch(openAccountCloseModal({ accountId: account.id })),
          },
      {
        name: 'account-group',
        text: 'Set account group',
        onClick: () =>
          dispatch(
            pushModal({
              modal: {
                name: 'account-groups',
                options: { accountId: account.id },
              },
            }),
          ),
      },
      {
        name: 'account-details',
        text: 'Account details',
        onClick: () =>
          dispatch(
            pushModal({
              modal: {
                name: 'account-details',
                options: { accountId: account.id },
              },
            }),
          ),
      },
    ],
  });

  return (
    <TreeItem
      ref={setRowElement}
      id={treeKeys.account(account.id)}
      textValue={name}
      href={isEditing ? undefined : href}
      onAuxClick={e => {
        if (e.button === 1 && !isEditing) {
          window.open(href, '_blank');
        }
      }}
      className={css({
        outline: 'none',
        borderRadius: radius.sm,
        cursor: 'pointer',
        color: isClosed ? theme.sidebarTextMuted : theme.sidebarItemText,
        ...(isUpdated && {
          fontWeight: 700,
          color: theme.sidebarItemTextUpdated,
        }),
        ...(isActive && {
          backgroundColor: theme.sidebarItemBackgroundSelected,
          color: theme.sidebarItemTextSelected,
          fontWeight: 'normal',
        }),
        '&[data-hovered], &[data-focus-visible]': {
          backgroundColor: isActive
            ? theme.sidebarItemBackgroundSelected
            : theme.sidebarItemBackgroundHover,
        },
        '&[data-focus-visible]': focusRingStyle,
        '&[data-dragging]': { opacity: 0.5 },
      })}
    >
      <TreeItemContent>
        {({ level, isHovered, isFocusVisible }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
              paddingBlock: spacing.xs,
              paddingRight: spacing.sm,
              // Each level steps in by one chevron, so an account lines up
              // with the name of the heading it sits under.
              paddingLeft: spacing.sm + foldIndent * (level - 1),
              fontSize: 13,
            }}
          >
            {isEditing ? (
              <InitialFocus>
                <Input
                  aria-label="Account name"
                  style={{ flex: 1, padding: 0, fontSize: 13 }}
                  defaultValue={name}
                  onKeyDown={e => e.stopPropagation()}
                  onEnter={newAccountName => {
                    if (newAccountName.trim() !== '') {
                      showNameUntil(
                        newAccountName,
                        updateAccount({
                          account: { id: account.id, name: newAccountName },
                        }),
                      );
                    }
                    setIsEditing(false);
                  }}
                  onEscape={() => setIsEditing(false)}
                  onBlur={() => setIsEditing(false)}
                />
              </InitialFocus>
            ) : (
              <Text
                style={{ flexShrink: 1, minWidth: 0, ...styles.ellipsisText }}
              >
                {name}
              </Text>
            )}
            {!isClosed && unclearedBeforeCount > 0 && (
              <Text
                title={`${unclearedBeforeCount} uncleared before last reconciliation`}
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  flexShrink: 0,
                  backgroundColor: theme.warningText,
                }}
              >
                <span style={styles.visuallyHidden}>
                  {unclearedBeforeCount} uncleared before last reconciliation
                </span>
              </Text>
            )}
            <View style={{ flex: 1 }} />
            <SidebarBalance
              binding={bindings.accountBalanceByMode(account.id, balanceMode)}
              colorNegative
              style={{
                fontSize: 12,
                // Balances sit a step quieter than names, except on a row
                // that is closed, updated, selected, hovered or focused.
                color:
                  isClosed ||
                  isUpdated ||
                  isActive ||
                  isHovered ||
                  isFocusVisible
                    ? 'inherit'
                    : theme.sidebarItemTextSubdued,
                marginLeft: spacing.xs,
              }}
            />
            <DragHandle />
          </View>
        )}
      </TreeItemContent>
    </TreeItem>
  );
}
