import { SvgAdd } from '@actual-app/components/icons/v1';

import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { HeaderIconButton } from './HeaderIconButton';

export function AddAccountButton() {
  const dispatch = useDispatch();

  return (
    <HeaderIconButton
      label="Add account"
      revealOnHover
      onPress={() =>
        dispatch(replaceModal({ modal: { name: 'add-local-account' } }))
      }
    >
      <SvgAdd width={9} height={9} />
    </HeaderIconButton>
  );
}
