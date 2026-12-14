import { Tree } from 'react-aria-components';
import type { Key } from 'react-aria-components';

import { css } from '@emotion/css';

import { AccountGroupHeader } from './AccountGroupHeader';
import { AccountRow } from './AccountRow';
import { treeKeys } from './treeKeys';
import { useAccountTreeDragAndDrop } from './useAccountTreeDragAndDrop';
import type { AccountTreeSide } from './useAccountTreeDragAndDrop';
import { useFoldedAccountGroups } from './useFoldedAccountGroups';
import type { GroupBucket } from './useSidebarAccountTree';

type AccountTreeProps = {
  label: string;
  side: AccountTreeSide;
  buckets: GroupBucket[];
};

export function AccountTree({ label, side, buckets }: AccountTreeProps) {
  const { dragAndDropHooks, isGroupDropZoneActive, isDraggingGroup } =
    useAccountTreeDragAndDrop({ side, buckets });

  // Groups fold with their chevron or the keyboard's Left and Right arrows,
  // and stay folded across visits. Groups also fold while one is dragged, so
  // they move past each other as single rows.
  const [isFolded, setFolded] = useFoldedAccountGroups();
  const groupKeys = buckets.flatMap(bucket =>
    bucket.group != null ? [treeKeys.group(bucket.group.id)] : [],
  );
  const expandedKeys = new Set<Key>(
    isDraggingGroup ? [] : groupKeys.filter(key => !isFolded(key)),
  );
  const onExpandedChange = (keys: Set<Key>) => {
    if (!isDraggingGroup) {
      setFolded(new Map(groupKeys.map(key => [key, !keys.has(key)])));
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
