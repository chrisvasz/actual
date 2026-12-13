import { useState } from 'react';

import { Button } from '@actual-app/components/button';
import { SvgDelete } from '@actual-app/components/icons/v0';
import {
  SvgArrowThinDown,
  SvgArrowThinUp,
} from '@actual-app/components/icons/v1';
import { SvgPencil1 } from '@actual-app/components/icons/v2';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountGroupEntity } from '@actual-app/core/types/models';

import {
  useConfirmDeleteAccountGroup,
  useUpdateAccountGroup,
} from '#account-groups';

import { SelectedIndicator } from './SelectedIndicator';

type AccountGroupRowProps = {
  group: AccountGroupEntity;
  /** Makes the name pick this group, marked when `selected` */
  selection?: { selected: boolean; onSelect: () => void };
  /** Shown after the name when given */
  accountCount?: number;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
};

export function AccountGroupRow({
  group,
  selection,
  accountCount,
  onMoveUp,
  onMoveDown,
}: AccountGroupRowProps) {
  const updateGroup = useUpdateAccountGroup();
  const confirmDeleteGroup = useConfirmDeleteAccountGroup();
  const [isEditing, setIsEditing] = useState(false);

  const onRename = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === group.name) {
      setIsEditing(false);
      return;
    }
    // The new name is shown by the time it's saved; a failed save keeps
    // the input open with the typed name
    void updateGroup({ id: group.id, name: trimmed }).then(saved => {
      if (saved) {
        setIsEditing(false);
      }
    });
  };

  const onDelete = () => confirmDeleteGroup(group);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      {selection && <SelectedIndicator selected={selection.selected} />}
      {isEditing ? (
        <InitialFocus>
          <Input
            defaultValue={group.name}
            onEnter={onRename}
            onEscape={() => setIsEditing(false)}
            onBlur={() => setIsEditing(false)}
            style={{ flex: 1 }}
          />
        </InitialFocus>
      ) : selection ? (
        <Button
          variant="bare"
          onPress={selection.onSelect}
          style={{ flex: 1, justifyContent: 'flex-start' }}
        >
          <Text style={{ fontWeight: selection.selected ? 600 : 'normal' }}>
            {group.name}
          </Text>
        </Button>
      ) : (
        <Text style={{ flex: 1, ...styles.ellipsisText }}>{group.name}</Text>
      )}
      {!isEditing && accountCount != null && (
        <Text style={{ color: theme.pageTextSubdued, flexShrink: 0 }}>
          {accountCount === 1 ? '1 account' : `${accountCount} accounts`}
        </Text>
      )}
      {!isEditing && (
        <>
          <Button
            variant="bare"
            aria-label="Rename group"
            onPress={() => setIsEditing(true)}
          >
            <SvgPencil1 style={{ width: 11, height: 11 }} />
          </Button>
          <Button
            variant="bare"
            aria-label="Move group up"
            isDisabled={!onMoveUp}
            onPress={() => onMoveUp?.()}
          >
            <SvgArrowThinUp style={{ width: 11, height: 11 }} />
          </Button>
          <Button
            variant="bare"
            aria-label="Move group down"
            isDisabled={!onMoveDown}
            onPress={() => onMoveDown?.()}
          >
            <SvgArrowThinDown style={{ width: 11, height: 11 }} />
          </Button>
          <Button variant="bare" aria-label="Delete group" onPress={onDelete}>
            <SvgDelete style={{ width: 11, height: 11 }} />
          </Button>
        </>
      )}
    </View>
  );
}
