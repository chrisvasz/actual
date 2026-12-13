import type { AccountGroupEntity } from '@actual-app/core/types/models';

import type { useMoveAccountGroup } from '#account-groups';

// The up/down handlers for the group at `index`, or undefined at an end.
// A group moves before `targetId`, or to the end when it is null.
export function groupMoveHandlers(
  groups: AccountGroupEntity[],
  index: number,
  moveGroup: ReturnType<typeof useMoveAccountGroup>,
): { onMoveUp?: () => void; onMoveDown?: () => void } {
  const { id } = groups[index];
  return {
    onMoveUp:
      index > 0
        ? () => void moveGroup({ id, targetId: groups[index - 1].id })
        : undefined,
    onMoveDown:
      index < groups.length - 1
        ? () => void moveGroup({ id, targetId: groups[index + 2]?.id ?? null })
        : undefined,
  };
}
