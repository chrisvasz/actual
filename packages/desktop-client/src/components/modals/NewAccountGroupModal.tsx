import { useCreateAccountGroup } from '#account-groups';
import { ModalHeader, ModalTitle } from '#components/common/Modal';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { SingleInputModal } from './SingleInputModal';

export function NewAccountGroupModal() {
  const groups = useAccountGroups();
  const createGroup = useCreateAccountGroup();
  const dispatch = useDispatch();

  const onSubmit = async (value: string) => {
    const name = value.trim();
    // A failure is reported as a notification
    const id = await createGroup({ name });
    if (id) {
      // The sidebar only lists groups that have accounts, so say where the
      // new group will appear
      dispatch(
        addNotification({
          notification: {
            type: 'message',
            message: `Created "${name}". It appears in the sidebar once an account is added to it.`,
          },
        }),
      );
    }
  };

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
      onSubmit={value => void onSubmit(value)}
    />
  );
}
