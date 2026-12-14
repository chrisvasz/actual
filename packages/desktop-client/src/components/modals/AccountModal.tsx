import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { FormError } from '@actual-app/components/form-error';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { Input } from '@actual-app/components/input';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { toRelaxedNumber } from '@actual-app/core/shared/util';
import type {
  AccountEntity,
  AccountGroupEntity,
  AccountKind,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useCreateAccountGroup } from '#account-groups';
import { useCreateAccount, useUpdateAccount } from '#accounts';
import { AccountKindPicker } from '#components/accounts/AccountKindPicker';
import {
  hasContributionLimit,
  hasLoanTerms,
  hasProjection,
} from '#components/accounts/accountKinds';
import { AccountPayeeField } from '#components/accounts/AccountPayeeField';
import { BudgetPicker } from '#components/accounts/BudgetPicker';
import {
  AccountGroupAutocomplete,
  NEW_ACCOUNT_GROUP_ID,
} from '#components/autocomplete/AccountGroupAutocomplete';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import { ReportField } from '#components/reports/ReportField';
import { validateAccountName } from '#components/util/accountValidation';
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useAccountGroups } from '#hooks/useAccountGroups';
import { useAccounts } from '#hooks/useAccounts';
import { useFormat } from '#hooks/useFormat';
import { useNavigate } from '#hooks/useNavigate';

const MAX_RATE = 30;

// Stands in for a group typed into the Group field, which is only created
// when the form is saved
const PENDING_GROUP_ID = 'pending-new-group';

const hintStyle = {
  fontSize: 12,
  lineHeight: 1.45,
  color: theme.pageTextLight,
};

const errorStyle = { fontSize: 12, color: theme.errorText };

const fieldRowClassName = css({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
  gap: 12,
  alignItems: 'start',
});

const KIND_DESCRIPTIONS: Record<AccountKind | '', string> = {
  '': 'Transactions and a running balance.',
  loan: 'Projects when the loan will be paid off.',
  mortgage:
    "Projects when the mortgage will be paid off, and splits the balance into equity, what's owed and the home's value. Keep the loan's payments cleared and the home's value uncleared.",
  hsa: "Tracks this year's contributions against the limit, your employer's included. Every deposit except the starting balance counts.",
  investment:
    "Projects the balance to a target year. Set the projection on the account's page.",
  '401k':
    "Tracks this year's contributions against the limit and projects the balance to a target year. Set both on the account's page.",
};

type AccountModalProps =
  | {
      /** Edits this account */
      accountId: AccountEntity['id'];
      accountGroupId?: never;
      offBudget?: never;
    }
  | {
      accountId?: undefined;
      /** The group a new account starts in */
      accountGroupId?: AccountGroupEntity['id'];
      /** Whether a new account starts off budget, whatever its type */
      offBudget?: boolean;
    };

/**
 * Creates an account, or edits one: its name, group and type, and the details
 * that type's panels can't set themselves, like a loan's rate and payment.
 * Whether an account is on budget is only picked when it's created.
 */
export function AccountModal({
  accountId,
  accountGroupId: initialGroupId,
  offBudget: initialOffBudget,
}: AccountModalProps) {
  const navigate = useNavigate();
  const format = useFormat();
  const accounts = useAccounts();
  const groups = useAccountGroups();
  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();
  const createGroup = useCreateAccountGroup();

  const account = accountId
    ? accounts.find(account => account.id === accountId)
    : undefined;
  const isEditing = accountId != null;

  const [name, setName] = useState(account?.name ?? '');
  const [kind, setKind] = useState<AccountKind | ''>(account?.kind ?? '');
  const [offBudget, setOffBudget] = useState(
    account ? account.offbudget === 1 : (initialOffBudget ?? false),
  );
  // A new account's budget follows its type until it's picked by hand, or
  // the account was started from an on- or off-budget group
  const budgetPicked = useRef(initialOffBudget != null);
  const [balance, setBalance] = useState('0');
  const [accountGroupId, setAccountGroupId] = useState<string | null>(
    account?.account_group_id ?? initialGroupId ?? null,
  );
  const [newGroupName, setNewGroupName] = useState<string | null>(null);

  // The rate is kept from each keystroke so pressing Enter saves what's
  // typed, before the input commits on blur
  const [rate, setRate] = useState(account?.interest_rate ?? 0);
  const [minimum, setMinimum] = useState(account?.minimum_payment ?? 0);
  // What's typed in the amount input, kept apart from its value: feeding
  // each keystroke back into an amount input reformats it while typing
  const typedMinimum = useRef<number | null>(null);
  const [payee, setPayee] = useState(account?.contribution_payee ?? null);
  const [matchPayee, setMatchPayee] = useState(account?.match_payee ?? null);
  const [feePayee, setFeePayee] = useState(account?.fee_payee ?? null);

  const [nameError, setNameError] = useState<string | null>(null);
  const [balanceError, setBalanceError] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const groupOptions =
    newGroupName == null
      ? groups
      : [...groups, { id: PENDING_GROUP_ID, name: newGroupName }];
  const isLoan = hasLoanTerms(kind);

  const onKindChange = (next: AccountKind | '') => {
    setKind(next);
    if (!isEditing && !budgetPicked.current) {
      setOffBudget(next !== '');
    }
  };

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

  const kindDetails = () => {
    const minimumAmount = typedMinimum.current ?? minimum;
    return {
      kind: kind || null,
      // 0 is a rate too, for an interest-free loan; it's a term once there's
      // a payment
      interest_rate:
        isLoan && (rate > 0 || minimumAmount > 0)
          ? Math.min(Math.max(rate, 0), MAX_RATE)
          : null,
      minimum_payment: isLoan && minimumAmount > 0 ? minimumAmount : null,
      contribution_payee: kind === '401k' ? payee : null,
      match_payee: kind === '401k' ? matchPayee : null,
    };
  };

  const onSubmit = async (
    event: FormEvent<HTMLFormElement>,
    close: () => void,
  ) => {
    event.preventDefault();

    const trimmedName = name.trim();
    const nameError = validateAccountName(
      trimmedName,
      accountId ?? '',
      accounts,
    );
    setNameError(nameError || null);

    const balanceError = !isEditing && isNaN(parseFloat(balance));
    setBalanceError(balanceError);

    const group = resolveGroup(
      String(new FormData(event.currentTarget).get('accountGroup') ?? ''),
    );
    setGroupError(
      group == null ? 'Pick a group from the list, or create one.' : null,
    );

    if (nameError || balanceError || group == null) {
      return;
    }

    if (!isEditing) {
      const amount = toRelaxedNumber(balance);
      const id = await createAccount({
        name: trimmedName,
        // A loan's balance is typed as what's owed
        balance: isLoan ? -Math.abs(amount) : amount,
        offBudget,
        ...group,
        details: kindDetails(),
      });
      if (id) {
        close();
        void navigate('/accounts/' + id);
      }
      return;
    }

    let groupId = group.accountGroupId;
    if (group.newAccountGroupName != null) {
      groupId = await createGroup({ name: group.newAccountGroupName });
      if (groupId == null) {
        return;
      }
    }

    const isProjected = hasProjection(kind);
    // The limit and projection are set on the account's panels; they're only
    // cleared here when the new kind has no such panel (undefined leaves a
    // field as it is)
    const unlessProjected = isProjected ? undefined : null;
    await updateAccount({
      account: {
        id: accountId,
        name: trimmedName,
        account_group_id: groupId ?? null,
        ...kindDetails(),
        contribution_limit: hasContributionLimit(kind) ? undefined : null,
        fee_payee: isProjected ? feePayee : null,
        // A rate set for the old fee payee doesn't carry over
        fee_rate:
          isProjected && feePayee === account?.fee_payee ? undefined : null,
        roth_share: kind === '401k' ? undefined : null,
        expected_return: unlessProjected,
        target_year: unlessProjected,
        planned_contribution: unlessProjected,
      },
    });
    close();
  };

  return (
    <Modal
      name={isEditing ? 'account-details' : 'add-local-account'}
      containerProps={{ style: { width: 540 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={
              <ModalTitle
                title={isEditing ? 'Account details' : 'Add account'}
                shrinkOnOverflow
              />
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <Form
            onSubmit={event => onSubmit(event, () => state.close())}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <View style={{ gap: 4 }}>
              <ReportField label="Name" htmlFor="account-name">
                <InitialFocus>
                  <Input
                    id="account-name"
                    name="name"
                    value={name}
                    placeholder="Checking, Savings, Visa, Cash"
                    onChangeValue={value => {
                      setName(value);
                      setNameError(null);
                    }}
                  />
                </InitialFocus>
              </ReportField>
              {nameError && (
                <FormError style={errorStyle}>{nameError}</FormError>
              )}
            </View>

            <View style={{ gap: 6 }}>
              <AccountKindPicker value={kind} onChange={onKindChange} />
              <Text style={hintStyle}>{KIND_DESCRIPTIONS[kind]}</Text>
            </View>

            {isLoan && (
              <div className={fieldRowClassName}>
                <ReportField label="Interest rate" htmlFor="account-rate">
                  <PercentInput
                    id="account-rate"
                    value={rate}
                    max={MAX_RATE}
                    onChangeValue={value => setRate(Number(value) || 0)}
                    onUpdatePercent={setRate}
                  />
                  <Text style={hintStyle}>
                    The rate interest is charged at, not the APR
                  </Text>
                </ReportField>
                <ReportField label="Monthly payment" htmlFor="account-payment">
                  <AmountInput
                    id="account-payment"
                    value={minimum}
                    sign="+"
                    hideSign
                    onChangeValue={value => {
                      typedMinimum.current = Math.abs(
                        format.fromEdit(value, 0) ?? 0,
                      );
                    }}
                    onUpdate={amount => {
                      typedMinimum.current = null;
                      setMinimum(Math.abs(amount));
                    }}
                  />
                  <Text style={hintStyle}>
                    Principal and interest, without escrow
                  </Text>
                </ReportField>
              </div>
            )}

            {kind === '401k' && (
              <div className={fieldRowClassName}>
                <AccountPayeeField
                  id="account-payer"
                  label="Contributions come from"
                  placeholder="Any payer"
                  hint="Like your employer's payroll. Without one, every deposit counts."
                  value={payee}
                  onSelect={setPayee}
                />
                <AccountPayeeField
                  id="account-match-payer"
                  label="Employer match comes from"
                  placeholder="No match"
                  value={matchPayee}
                  onSelect={setMatchPayee}
                />
              </div>
            )}

            {/* A new account has no fees to read a rate from yet */}
            {isEditing && hasProjection(kind) && (
              <div className={fieldRowClassName}>
                <AccountPayeeField
                  id="account-fee-payee"
                  label="Fees are charged under"
                  placeholder="No fees"
                  value={feePayee}
                  onSelect={setFeePayee}
                />
              </div>
            )}

            <div className={fieldRowClassName}>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
                  Budget
                </Text>
                {isEditing ? (
                  <Text style={{ lineHeight: '28px' }}>
                    {offBudget ? 'Off budget' : 'On budget'}
                  </Text>
                ) : (
                  <BudgetPicker
                    offBudget={offBudget}
                    onChange={next => {
                      budgetPicked.current = true;
                      setOffBudget(next);
                    }}
                  />
                )}
              </View>
              <View style={{ gap: 4 }}>
                <ReportField label="Group" htmlFor="account-group">
                  <AccountGroupAutocomplete
                    groups={groupOptions}
                    value={accountGroupId}
                    inputProps={{
                      id: 'account-group',
                      name: 'accountGroup',
                      placeholder: 'None',
                    }}
                    onSelect={(groupId, rawValue) => {
                      setGroupError(null);
                      if (groupId === NEW_ACCOUNT_GROUP_ID) {
                        // Remember the typed name; the group is created
                        // when the form is saved
                        setNewGroupName(rawValue.trim());
                        setAccountGroupId(PENDING_GROUP_ID);
                      } else {
                        setAccountGroupId(groupId ?? null);
                      }
                    }}
                  />
                </ReportField>
                {groupError && (
                  <FormError style={errorStyle}>{groupError}</FormError>
                )}
              </View>
            </div>

            {!isEditing && (
              <div className={fieldRowClassName}>
                <View style={{ gap: 4 }}>
                  <ReportField
                    label={isLoan ? 'Amount owed' : 'Current balance'}
                    htmlFor="account-balance"
                  >
                    <Input
                      id="account-balance"
                      name="balance"
                      inputMode="decimal"
                      value={balance}
                      onChangeValue={value => {
                        setBalance(value);
                        setBalanceError(false);
                      }}
                      style={{ textAlign: 'right', width: 160 }}
                    />
                  </ReportField>
                  {balanceError && (
                    <FormError style={errorStyle}>
                      Balance must be a number
                    </FormError>
                  )}
                </View>
              </div>
            )}

            <ModalButtons
              leftContent={
                !isEditing && (
                  <Text style={hintStyle}>
                    You can import transactions once it's created.
                  </Text>
                )
              }
            >
              <Button onPress={() => state.close()}>Cancel</Button>
              <Button
                type="submit"
                variant="primary"
                style={{ marginLeft: 10 }}
              >
                {isEditing ? 'Save' : 'Create'}
              </Button>
            </ModalButtons>
          </Form>
        </>
      )}
    </Modal>
  );
}
