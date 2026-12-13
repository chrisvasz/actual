import { useState } from 'react';
import { Tree } from 'react-aria-components';
import type { Key } from 'react-aria-components';

import { css } from '@emotion/css';

import { AccountGroupHeader } from './AccountGroupHeader';
import { AccountRow } from './AccountRow';
import { treeKeys } from './treeKeys';
import { useAccountTreeDragAndDrop } from './useAccountTreeDragAndDrop';
import type { AccountTreeSide } from './useAccountTreeDragAndDrop';
import type { GroupBucket } from './useSidebarAccountTree';

type AccountTreeProps = {
  label: string;
  side: AccountTreeSide;
  buckets: GroupBucket[];
};

export function AccountTree({ label, side, buckets }: AccountTreeProps) {
  const { dragAndDropHooks, isGroupDropZoneActive, isDraggingGroup } =
    useAccountTreeDragAndDrop({ side, buckets });

  // Groups show their accounts; there is no fold control. Tree rows with
  // children still announce as expandable, so the keyboard's Left and Right
  // arrows fold and unfold a group for this visit only, keeping what screen
  // readers hear true. Groups also fold while one is dragged, so they move
  // past each other as single rows.
  const [keyboardFolded, setKeyboardFolded] = useState<ReadonlySet<Key>>(
    () => new Set(),
  );
  const groupKeys = buckets.flatMap(bucket =>
    bucket.group != null ? [treeKeys.group(bucket.group.id)] : [],
  );
  const expandedKeys = new Set<Key>(
    isDraggingGroup ? [] : groupKeys.filter(key => !keyboardFolded.has(key)),
  );
  const onExpandedChange = (keys: Set<Key>) => {
    if (!isDraggingGroup) {
      setKeyboardFolded(new Set(groupKeys.filter(key => !keys.has(key))));
    }
  };

  return (
    <Tree
      aria-label={label}
      selectionMode="none"
      expandedKeys={expandedKeys}
      onExpandedChange={onExpandedChange}
      dragAndDropHooks={dragAndDropHooks}
      className={css({ outline: 'none' })}
    >
      {buckets.map(bucket =>
        bucket.group == null ? (
          bucket.accounts.map(account => (
            <AccountRow
              key={treeKeys.account(account.id)}
              account={account}
              isClosed={side === 'closed'}
            />
          ))
        ) : (
          <AccountGroupHeader
            key={treeKeys.group(bucket.group.id)}
            group={bucket.group}
            side={side === 'off' ? 'off' : 'on'}
            accounts={bucket.accounts}
            isDropZoneActive={isGroupDropZoneActive(bucket.group.id)}
          />
        ),
      )}
    </Tree>
  );
}
