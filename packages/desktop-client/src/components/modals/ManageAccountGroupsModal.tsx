import { useState } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { Input } from '@actual-app/components/input';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { useCreateAccountGroup, useMoveAccountGroup } from '#account-groups';
import {
  Modal,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';

import { AccountGroupRow } from './AccountGroupsModal/AccountGroupRow';
import { groupMoveHandlers } from './AccountGroupsModal/groupMoveHandlers';

// Every account group in one place: add, rename, reorder and delete. Moving
// accounts between groups stays in the sidebar (drag and drop) and in each
// account's "Set account group".
export function ManageAccountGroupsModal() {
  const groups = useAccountGroups();
  const accounts = useAccounts();
  const createGroup = useCreateAccountGroup();
  const moveGroup = useMoveAccountGroup();
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Open accounts only, matching what the sidebar lists under the group
  const accountCount = (groupId: string) =>
    accounts.filter(
      account => !account.closed && account.account_group_id === groupId,
    ).length;

  const onAdd = async () => {
    const name = newName.trim();
    if (name === '') {
      setError('Name is required.');
      return;
    }
    if (groups.some(group => group.name.toLowerCase() === name.toLowerCase())) {
      setError('A group with this name already exists.');
      return;
    }
    // A failure is reported as a notification
    if (await createGroup({ name })) {
      setNewName('');
      setError(null);
    }
  };

  return (
    <Modal
      name="manage-account-groups"
      containerProps={{ style: { width: 420 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={<ModalTitle title="Account groups" shrinkOnOverflow />}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ gap: 2 }}>
            {groups.map((group, index) => (
              <AccountGroupRow
                key={group.id}
                group={group}
                accountCount={accountCount(group.id)}
                {...groupMoveHandlers(groups, index, moveGroup)}
              />
            ))}
            {groups.length === 0 && (
              <Text style={{ color: theme.pageTextSubdued, padding: '5px 0' }}>
                No account groups yet. Add one below, then drag accounts onto it
                in the sidebar.
              </Text>
            )}
          </View>
          <Form
            onSubmit={e => {
              e.preventDefault();
              void onAdd();
            }}
            style={{ marginTop: 15 }}
          >
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Input
                aria-label="New group name"
                placeholder="New group name"
                value={newName}
                onChangeValue={value => {
                  setNewName(value);
                  setError(null);
                }}
                style={{ flex: 1 }}
              />
              <Button type="submit" variant="primary">
                Add
              </Button>
            </View>
            {error && <FormError style={{ marginTop: 5 }}>{error}</FormError>}
          </Form>
        </>
      )}
    </Modal>
  );
}
