import { SvgEditPencil } from '@actual-app/components/icons/v1';

import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { HeaderIconButton } from './HeaderIconButton';

export function EditAccountGroupsButton() {
  const dispatch = useDispatch();

  return (
    <HeaderIconButton
      label="Edit account groups"
      revealOnHover
      onPress={() =>
        dispatch(replaceModal({ modal: { name: 'manage-account-groups' } }))
      }
    >
      <SvgEditPencil width={10} height={10} />
    </HeaderIconButton>
  );
}
