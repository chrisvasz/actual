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
import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import {
  useConfirmDeleteAccountGroup,
  useUpdateAccountGroup,
} from '#account-groups';
import { accountGroupPath } from '#components/accounts/accountGroupView';
import { useContextMenu } from '#hooks/useContextMenu';
import { usePendingValue } from '#hooks/usePendingValue';
import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import * as bindings from '#spreadsheet/bindings';

import { AccountRow } from './AccountRow';
import { DragHandle } from './DragHandle';
import { FoldChevronButton } from './FoldChevronButton';
import { SidebarBalance } from './SidebarBalance';
import { dropZoneStyle, focusRingStyle, groupLabelStyle } from './styles';
import { treeKeys } from './treeKeys';
import { useSidebarBalanceMode } from './useSidebarBalanceMode';

type AccountGroupHeaderProps = {
  group: AccountGroupEntity;
  side: 'on' | 'off';
  accounts: AccountEntity[];
  isDropZoneActive: boolean;
};

export function AccountGroupHeader({
  group,
  side,
  accounts,
  isDropZoneActive,
}: AccountGroupHeaderProps) {
  const [balanceMode] = useSidebarBalanceMode();
  const dispatch = useDispatch();
  const [isEditing, setIsEditing] = useState(false);
  const updateGroup = useUpdateAccountGroup();
  const { valueOr: pendingNameOr, showUntil: showNameUntil } =
    usePendingValue<string>();
  const name = pendingNameOr(group.name);
  const confirmDeleteGroup = useConfirmDeleteAccountGroup();

  const [rowElement, setRowElement] = useState<HTMLDivElement | null>(null);
  useContextMenu({
    triggerRef: { current: rowElement },
    items: [
      {
        name: 'account-group-add-account',
        text: 'Add account',
        onClick: () =>
          dispatch(
            replaceModal({
              modal: {
                name: 'add-local-account',
                options: {
                  accountGroupId: group.id,
                  offBudget: side === 'off',
                },
              },
            }),
          ),
      },
      {
        name: 'account-group-rename',
        text: 'Rename group',
        onClick: () => setIsEditing(true),
      },
      {
        name: 'account-group-manage',
        text: 'Manage account groups…',
        onClick: () =>
          dispatch(replaceModal({ modal: { name: 'manage-account-groups' } })),
      },
      {
        name: 'account-group-delete',
        text: 'Delete group',
        onClick: () => confirmDeleteGroup(group),
      },
    ],
  });

  const location = useLocation();
  // Opens this group's accounts on this side of the budget, so the list
  // matches the row's balance.
  const href = accountGroupPath(group.id, side);
  const isActive = location.pathname === href;

  const label = (
    <Text
      style={{
        ...groupLabelStyle,
        color: 'inherit',
        ...styles.ellipsisText,
      }}
    >
      {name}
    </Text>
  );

  return (
    <TreeItem
      ref={setRowElement}
      id={treeKeys.group(group.id)}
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
        ...(isDropZoneActive && dropZoneStyle),
        '&[data-dragging]': { opacity: 0.5 },
      })}
    >
      <TreeItemContent>
        {({ isHovered, isFocusVisible, isExpanded, hasChildItems }) => (
          <View
            className={css({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
              paddingBlock: spacing.xs,
              paddingInline: spacing.sm,
              borderRadius: radius.sm,
              cursor: 'pointer',
              color: isActive
                ? theme.sidebarItemTextSelected
                : groupLabelStyle.color,
              ...((isHovered || isFocusVisible) && {
                backgroundColor: theme.sidebarItemBackgroundHover,
              }),
              ...(isActive && {
                backgroundColor: theme.sidebarItemBackgroundSelected,
              }),
              ...(isFocusVisible && focusRingStyle),
            })}
          >
            {isEditing ? (
              <InitialFocus>
                <Input
                  aria-label="Group name"
                  style={{ flex: 1, padding: 0, fontSize: 13 }}
                  defaultValue={name}
                  onKeyDown={e => e.stopPropagation()}
                  onEnter={newGroupName => {
                    if (newGroupName.trim() !== '') {
                      showNameUntil(
                        newGroupName,
                        updateGroup({
                          id: group.id,
                          name: newGroupName,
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
              <>
                {hasChildItems ? (
                  <FoldChevronButton isOpen={isExpanded} name={name}>
                    {label}
                  </FoldChevronButton>
                ) : (
                  label
                )}
                <View style={{ flex: 1 }} />
                {accounts.length === 0 ? (
                  <Text
                    style={{
                      fontSize: 12,
                      color: isActive ? 'inherit' : theme.sidebarTextSubdued,
                    }}
                  >
                    Empty
                  </Text>
                ) : (
                  <SidebarBalance
                    binding={bindings.accountGroupBalanceByMode(
                      group.id,
                      side === 'off',
                      balanceMode,
                    )}
                    colorNegative
                    style={{
                      fontSize: 12,
                      fontWeight: groupLabelStyle.fontWeight,
                      color: 'inherit',
                    }}
                  />
                )}
              </>
            )}
            <DragHandle />
          </View>
        )}
      </TreeItemContent>
      {accounts.map(account => (
        <AccountRow key={treeKeys.account(account.id)} account={account} />
      ))}
    </TreeItem>
  );
}
