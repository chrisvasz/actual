import { useLocation } from 'react-router';

import type { AccountGroupEntity } from '@actual-app/core/types/models';

import { useNavigate } from '#hooks/useNavigate';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { useDeleteAccountGroup } from './mutations';

/**
 * Asks before deleting a group, then deletes it. Leaves the group's register
 * for all accounts if it's open, since its filter would match nothing.
 */
export function useConfirmDeleteAccountGroup() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const deleteGroup = useDeleteAccountGroup();

  const deleteAndLeave = async (group: Pick<AccountGroupEntity, 'id'>) => {
    const isViewingGroup = location.pathname.startsWith(
      `/accounts/group/${group.id}/`,
    );
    if ((await deleteGroup({ id: group.id })) && isViewingGroup) {
      void navigate('/accounts', { replace: true });
    }
  };

  return (group: Pick<AccountGroupEntity, 'id' | 'name'>) =>
    dispatch(
      pushModal({
        modal: {
          name: 'confirm-delete',
          options: {
            message: `Are you sure you want to delete the group "${group.name}"? Any accounts in it will be kept but left ungrouped.`,
            onConfirm: () => void deleteAndLeave(group),
          },
        },
      }),
    );
}
