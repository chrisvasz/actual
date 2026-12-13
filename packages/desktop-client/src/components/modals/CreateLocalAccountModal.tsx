// @ts-strict-ignore
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { InlineField } from '@actual-app/components/inline-field';
import { Input } from '@actual-app/components/input';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { toRelaxedNumber } from '@actual-app/core/shared/util';

import { useCreateAccount } from '#accounts';
import {
  AccountGroupAutocomplete,
  NEW_ACCOUNT_GROUP_ID,
} from '#components/autocomplete/AccountGroupAutocomplete';
import { Link } from '#components/common/Link';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import { Checkbox } from '#components/forms';
import { validateAccountName } from '#components/util/accountValidation';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';
import { useNavigate } from '#hooks/useNavigate';
import { closeModal } from '#modals/modalsSlice';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

// Stands in for a group typed into the Group field, which is only created
// along with the account
const PENDING_GROUP_ID = 'pending-new-group';

type CreateLocalAccountModalProps = NonNullable<
  Extract<ModalType, { name: 'add-local-account' }>['options']
>;

export function CreateLocalAccountModal({
  accountGroupId: initialAccountGroupId,
  offBudget: initialOffBudget = false,
}: CreateLocalAccountModalProps) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const accounts = useAccounts();
  const groups = useAccountGroups();
  const [name, setName] = useState('');
  const [offbudget, setOffbudget] = useState(initialOffBudget);
  const [balance, setBalance] = useState('0');
  const [accountGroupId, setAccountGroupId] = useState<string | null>(
    initialAccountGroupId ?? null,
  );
  const [newGroupName, setNewGroupName] = useState<string | null>(null);
  const groupOptions =
    newGroupName == null
      ? groups
      : [...groups, { id: PENDING_GROUP_ID, name: newGroupName }];

  const [nameError, setNameError] = useState(null);
  const [balanceError, setBalanceError] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // What the Group field shows is what the account gets. The autocomplete's
  // last pick can lag behind or differ from the text (Enter with the list
  // closed, Escape after a pick), so it isn't trusted at submit time.
  const resolveGroup = (text: string) => {
    const typed = text.trim().toLowerCase();
    if (typed === '') {
      return { accountGroupId: null };
    }
    const existing = groups.find(group => group.name.toLowerCase() === typed);
    if (existing) {
      return { accountGroupId: existing.id };
    }
    if (newGroupName != null && newGroupName.toLowerCase() === typed) {
      return { newAccountGroupName: newGroupName };
    }
    return null;
  };

  const validateBalance = balance => !isNaN(parseFloat(balance));

  const validateAndSetName = (name: string) => {
    const nameError = validateAccountName(name, '', accounts);
    if (nameError) {
      setNameError(nameError);
    } else {
      setName(name);
      setNameError(null);
    }
  };

  const createAccount = useCreateAccount();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nameError = validateAccountName(name, '', accounts);

    const balanceError = !validateBalance(balance);
    setBalanceError(balanceError);

    const group = resolveGroup(
      String(new FormData(event.currentTarget).get('accountGroup') ?? ''),
    );
    setGroupError(
      group == null ? 'Pick a group from the list, or create one.' : null,
    );

    if (!nameError && !balanceError && group != null) {
      const id = await createAccount({
        name,
        balance: toRelaxedNumber(balance),
        offBudget: offbudget,
        ...group,
      });
      if (id) {
        dispatch(closeModal());
        void navigate('/accounts/' + id);
      }
    }
  };
  return (
    <Modal name="add-local-account">
      {({ state }) => (
        <>
          <ModalHeader
            title={<ModalTitle title="Add account" shrinkOnOverflow />}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View>
            <Text
              style={{
                color: theme.pageTextSubdued,
                lineHeight: 1.5,
                marginBottom: 15,
              }}
            >
              Once the account is created, you can also{' '}
              <Link
                variant="external"
                linkColor="muted"
                to="https://actualbudget.org/docs/transactions/importing"
              >
                import QIF/OFX/QFX files
              </Link>{' '}
              into it.
            </Text>
            <Form onSubmit={onSubmit}>
              <InlineField label="Name" width="100%">
                <InitialFocus>
                  <Input
                    name="name"
                    value={name}
                    placeholder="e.g. Bank, Savings, Credit Card, Cash"
                    onChangeValue={setName}
                    onUpdate={value => {
                      const name = value.trim();
                      validateAndSetName(name);
                    }}
                    style={{ flex: 1 }}
                  />
                </InitialFocus>
              </InlineField>
              {nameError && (
                <FormError style={{ marginLeft: 75, color: theme.warningText }}>
                  {nameError}
                </FormError>
              )}

              <View
                style={{
                  width: '100%',
                  flexDirection: 'row',
                  justifyContent: 'flex-end',
                }}
              >
                <View style={{ flexDirection: 'column' }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'flex-end',
                    }}
                  >
                    <Checkbox
                      id="offbudget"
                      name="offbudget"
                      checked={offbudget}
                      onChange={() => setOffbudget(!offbudget)}
                    />
                    <label
                      htmlFor="offbudget"
                      style={{
                        userSelect: 'none',
                        verticalAlign: 'center',
                      }}
                    >
                      Off budget
                    </label>
                  </View>
                  <div
                    style={{
                      textAlign: 'right',
                      fontSize: '0.7em',
                      color: theme.pageTextLight,
                      marginTop: 3,
                    }}
                  >
                    <Text style={{ display: 'block' }}>
                      Off-budget accounts (like investments, loans, or your
                      house) are tracked but not part of your spending budget.
                    </Text>
                    <Text style={{ display: 'block' }}>
                      This cannot be changed later. See{' '}
                      <Link
                        variant="external"
                        linkColor="muted"
                        to="https://actualbudget.org/docs/accounts/#off-budget-accounts"
                      >
                        Accounts Overview
                      </Link>{' '}
                      for more information.
                    </Text>
                  </div>
                </View>
              </View>

              <InlineField label="Group" width="100%">
                <View style={{ flex: 1 }}>
                  <AccountGroupAutocomplete
                    groups={groupOptions}
                    value={accountGroupId}
                    inputProps={{
                      name: 'accountGroup',
                      'aria-label': 'Account group',
                      placeholder: 'None',
                    }}
                    onSelect={(groupId, rawValue) => {
                      if (
                        groupId === NEW_ACCOUNT_GROUP_ID &&
                        rawValue.trim() !== ''
                      ) {
                        setGroupError(null);
                        setNewGroupName(rawValue.trim());
                        setAccountGroupId(PENDING_GROUP_ID);
                        return;
                      }
                      if (groupId === PENDING_GROUP_ID) {
                        return;
                      }
                      setGroupError(null);
                      setNewGroupName(null);
                      setAccountGroupId(
                        groupId && groupId !== NEW_ACCOUNT_GROUP_ID
                          ? groupId
                          : null,
                      );
                    }}
                  />
                </View>
              </InlineField>
              {groupError && (
                <FormError style={{ marginLeft: 75, color: theme.warningText }}>
                  {groupError}
                </FormError>
              )}

              <InlineField label="Balance" width="100%">
                <Input
                  name="balance"
                  inputMode="decimal"
                  value={balance}
                  onChangeValue={setBalance}
                  onUpdate={value => {
                    const balance = value.trim();
                    setBalance(balance);
                    if (validateBalance(balance) && balanceError) {
                      setBalanceError(false);
                    }
                  }}
                  style={{ flex: 1 }}
                />
              </InlineField>
              {balanceError && (
                <FormError style={{ marginLeft: 75 }}>
                  Balance must be a number
                </FormError>
              )}

              <ModalButtons>
                <Button onPress={() => state.close()}>Cancel</Button>
                <Button
                  type="submit"
                  variant="primary"
                  style={{ marginLeft: 10 }}
                >
                  Create
                </Button>
              </ModalButtons>
            </Form>
          </View>
        </>
      )}
    </Modal>
  );
}
