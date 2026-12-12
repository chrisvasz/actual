import { useCreateAccountGroup } from '#account-groups';
import { ModalHeader, ModalTitle } from '#components/common/Modal';
import { useAccountGroups } from '#hooks/useAccountGroups';

import { SingleInputModal } from './SingleInputModal';

export function NewAccountGroupModal() {
  const groups = useAccountGroups();
  const createGroup = useCreateAccountGroup();

  return (
    <SingleInputModal
      name="new-account-group"
      Header={props => (
        <ModalHeader
          {...props}
          title={<ModalTitle title="New account group" shrinkOnOverflow />}
        />
      )}
      inputPlaceholder="Group name"
      buttonText="Add"
      onValidate={value => {
        const name = value.trim().toLowerCase();
        if (name === '') {
          return 'Name is required.';
        }
        return groups.some(group => group.name.toLowerCase() === name)
          ? 'A group with this name already exists.'
          : null;
      }}
      // A failure is reported as a notification
      onSubmit={value => void createGroup({ name: value.trim() })}
    />
  );
}
