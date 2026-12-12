import { useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { InlineField } from '@actual-app/components/inline-field';
import { Input } from '@actual-app/components/input';
import { theme } from '@actual-app/components/theme';

import { useCreateAccountGroup } from '#account-groups';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import { useAccountGroups } from '#hooks/useAccountGroups';

export function NewAccountGroupModal() {
  const groups = useAccountGroups();
  const createGroup = useCreateAccountGroup();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function validate(value: string) {
    const trimmed = value.trim();
    if (trimmed === '') {
      return 'Name is required.';
    }
    if (
      groups.some(group => group.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      return 'A group with this name already exists.';
    }
    return null;
  }

  return (
    <Modal name="new-account-group">
      {({ state }) => {
        const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const validationError = validate(name);
          setError(validationError);
          if (validationError != null) {
            return;
          }
          setIsSaving(true);
          const id = await createGroup({ name: name.trim() });
          setIsSaving(false);
          // A failure was reported as a notification
          if (id) {
            state.close();
          }
        };

        return (
          <>
            <ModalHeader
              title={<ModalTitle title="New account group" />}
              rightContent={<ModalCloseButton onPress={() => state.close()} />}
            />
            <Form onSubmit={onSubmit}>
              <InlineField label="Name" width="100%">
                <InitialFocus>
                  <Input
                    name="name"
                    value={name}
                    placeholder="e.g. Savings, Credit Cards"
                    onChangeValue={value => {
                      setName(value);
                      if (error != null) {
                        setError(null);
                      }
                    }}
                    style={{ flex: 1 }}
                  />
                </InitialFocus>
              </InlineField>
              {error != null && (
                <FormError style={{ marginLeft: 75, color: theme.warningText }}>
                  {error}
                </FormError>
              )}
              <ModalButtons>
                <Button onPress={() => state.close()}>Cancel</Button>
                <Button
                  type="submit"
                  variant="primary"
                  isDisabled={isSaving}
                  style={{ marginLeft: 10 }}
                >
                  Create
                </Button>
              </ModalButtons>
            </Form>
          </>
        );
      }}
    </Modal>
  );
}
