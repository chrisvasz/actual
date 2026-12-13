import { useContext, useState } from 'react';
import {
  Button,
  TreeItem,
  TreeItemContent,
  TreeStateContext,
} from 'react-aria-components';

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

import { useDeleteAccountGroup, useUpdateAccountGroup } from '#account-groups';
import { useContextMenu } from '#hooks/useContextMenu';
import { usePendingValue } from '#hooks/usePendingValue';
import { pushModal, replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import * as bindings from '#spreadsheet/bindings';

import { AccountRow } from './AccountRow';
import { CollapseChevron } from './CollapseChevron';
import { CountPill } from './CountPill';
import { DragHandle } from './DragHandle';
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
  const deleteGroup = useDeleteAccountGroup();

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
        name: 'account-group-delete',
        text: 'Delete group',
        onClick: () =>
          dispatch(
            pushModal({
              modal: {
                name: 'confirm-delete',
                options: {
                  message: `Are you sure you want to delete the group "${group.name}"? Any accounts in it will be kept but left ungrouped.`,
                  onConfirm: () => void deleteGroup({ id: group.id }),
                },
              },
            }),
          ),
      },
    ],
  });

  const treeState = useContext(TreeStateContext);
  const key = treeKeys.group(group.id);

  return (
    <TreeItem
      ref={setRowElement}
      id={key}
      textValue={name}
      onAction={() => treeState?.toggleKey(key)}
      className={css({
        outline: 'none',
        borderRadius: radius.sm,
        marginBottom: spacing.xxs,
        ...(isDropZoneActive && dropZoneStyle),
        '&[data-dragging]': { opacity: 0.5 },
      })}
    >
      <TreeItemContent>
        {({ isExpanded, isHovered, isFocusVisible }) => (
          <View
            className={css({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
              paddingBlock: spacing.xs,
              // Indented one step under its section, so loose accounts line
              // up with group names.
              paddingLeft: spacing.xs + spacing.sm,
              paddingRight: spacing.sm,
              borderRadius: radius.sm,
              cursor: 'pointer',
              ...((isHovered || isFocusVisible) && {
                backgroundColor: theme.sidebarItemBackgroundHover,
              }),
              ...(isFocusVisible && focusRingStyle),
            })}
          >
            <Button
              slot="chevron"
              aria-label={isExpanded ? `Collapse ${name}` : `Expand ${name}`}
              className={css({
                display: 'flex',
                alignItems: 'center',
                padding: spacing.xxs,
                border: 'none',
                background: 'none',
                color: 'inherit',
                cursor: 'pointer',
                outline: 'none',
              })}
            >
              <CollapseChevron isOpen={isExpanded} />
            </Button>
            {isEditing ? (
              <InitialFocus>
                <Input
                  aria-label="Group name"
                  style={{ flex: 1, padding: 0, fontSize: 12 }}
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
                <Text style={{ ...groupLabelStyle, ...styles.ellipsisText }}>
                  {name}
                </Text>
                {!isExpanded && <CountPill count={accounts.length} />}
                <View style={{ flex: 1 }} />
                <SidebarBalance
                  binding={bindings.accountGroupBalanceByMode(
                    group.id,
                    side === 'off',
                    balanceMode,
                  )}
                  style={{
                    fontSize: 11,
                    fontWeight: groupLabelStyle.fontWeight,
                    color: groupLabelStyle.color,
                  }}
                />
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
