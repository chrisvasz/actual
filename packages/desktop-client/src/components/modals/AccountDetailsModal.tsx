import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { Input } from '@actual-app/components/input';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountEntity, AccountKind } from '@actual-app/core/types/models';

import { useUpdateAccount } from '#accounts';
import {
  ACCOUNT_KIND_OPTIONS,
  hasContributionLimit,
  hasLoanTerms,
  hasProjection,
} from '#components/accounts/accountKinds';
import { PayeeAutocomplete } from '#components/autocomplete/PayeeAutocomplete';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
  ModalTitle,
} from '#components/common/Modal';
import { parseTargetYear } from '#components/reports/balanceProjection';
import { ReportField } from '#components/reports/ReportField';
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useAccount } from '#hooks/useAccount';
import { useFormat } from '#hooks/useFormat';

const MAX_RATE = 30;
const MAX_RETURN = 20;

const KIND_DESCRIPTIONS: Record<AccountKind | '', string> = {
  '': "A standard account's page shows its transactions alone.",
  mortgage:
    "The account's page shows when the mortgage will be paid off, and its balances read as equity, what's owed and the home's value. Keep the loan's payments cleared and the home's value uncleared. Use the rate interest is charged at, not the APR, and your monthly principal and interest payment, leaving out escrow.",
  loan: "The account's page shows when the loan will be paid off. Use the rate interest is charged at, not the APR, and your monthly principal and interest payment, leaving out escrow.",
  '401k':
    "The account's page shows this year's contributions against the limit, and where the balance could get to by a target year at a return after inflation. Pick the payer your own contributions come from, like your employer's payroll, so a match from another payer is left out. Without one, every deposit counts. The starting balance never counts. Pick the match payer your employer's match comes from, so the projection can start from the match deposited over the last 12 months. Set the Roth share to how much of the balance is Roth money, which comes out tax-free; the rest, an employer's match usually included, is taxed as income when it comes out.",
  hsa: "The account's page shows this year's contributions against the limit, your employer's included. Every deposit counts except the starting balance.",
  investment:
    "The account's page shows where the balance could get to by a target year at a return after inflation, with what you plan to put in each year.",
};

type AccountDetailsModalProps = {
  accountId: AccountEntity['id'];
};

/**
 * Picks what kind of account it is, which decides the panel its page shows,
 * and edits that kind's details: a loan's interest rate and payment, or a
 * 401(k)'s or HSA's yearly contribution limit, and a projection for a
 * 401(k) or an investment account. Details of other kinds are
 * cleared on save.
 */
export function AccountDetailsModal({ accountId }: AccountDetailsModalProps) {
  const account = useAccount(accountId);
  const updateAccount = useUpdateAccount();
  const format = useFormat();

  const [kind, setKind] = useState<AccountKind | ''>(account?.kind ?? '');
  // The rate is kept from each keystroke so pressing Enter saves what's
  // typed, before the input commits on blur
  const [rate, setRate] = useState(account?.interest_rate ?? 0);
  const [minimum, setMinimum] = useState(account?.minimum_payment ?? 0);
  const [limit, setLimit] = useState(account?.contribution_limit ?? 0);
  // What's typed in the amount inputs, kept apart from their values: feeding
  // each keystroke back into an amount input reformats it while typing
  const typedMinimum = useRef<number | null>(null);
  const typedLimit = useRef<number | null>(null);
  const [payee, setPayee] = useState(account?.contribution_payee ?? null);
  const [matchPayee, setMatchPayee] = useState(account?.match_payee ?? null);
  const [expectedReturn, setExpectedReturn] = useState(
    account?.expected_return ?? 0,
  );
  const [targetYear, setTargetYear] = useState(
    account?.target_year?.toString() ?? '',
  );
  const [planned, setPlanned] = useState(account?.planned_contribution ?? 0);
  const [rothShare, setRothShare] = useState(account?.roth_share ?? 0);
  const typedPlanned = useRef<number | null>(null);

  return (
    <Modal name="account-details" containerProps={{ style: { width: 520 } }}>
      {({ state }) => {
        const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const isLoan = hasLoanTerms(kind);
          const hasLimit = hasContributionLimit(kind);
          const isProjected = hasProjection(kind);
          const minimumAmount = typedMinimum.current ?? minimum;
          const limitAmount = typedLimit.current ?? limit;
          const plannedAmount = typedPlanned.current ?? planned;
          await updateAccount({
            account: {
              id: accountId,
              kind: kind || null,
              interest_rate:
                isLoan && rate > 0 ? Math.min(rate, MAX_RATE) : null,
              minimum_payment:
                isLoan && minimumAmount > 0 ? minimumAmount : null,
              contribution_limit:
                hasLimit && limitAmount > 0 ? limitAmount : null,
              contribution_payee: kind === '401k' ? payee : null,
              match_payee: kind === '401k' ? matchPayee : null,
              roth_share:
                kind === '401k' && rothShare > 0
                  ? Math.min(rothShare, 100)
                  : null,
              expected_return:
                isProjected && expectedReturn > 0
                  ? Math.min(expectedReturn, MAX_RETURN)
                  : null,
              target_year: isProjected ? parseTargetYear(targetYear) : null,
              planned_contribution:
                isProjected && plannedAmount > 0 ? plannedAmount : null,
            },
          });
          state.close();
        };

        return (
          <>
            <ModalHeader
              title={
                <ModalTitle
                  title={
                    account
                      ? `Account details: ${account.name}`
                      : 'Account details'
                  }
                  shrinkOnOverflow
                />
              }
              rightContent={<ModalCloseButton onPress={() => state.close()} />}
            />
            <Form
              onSubmit={onSubmit}
              style={{
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <ReportField
                  label="Account type"
                  htmlFor="account-details-kind"
                >
                  <Select
                    id="account-details-kind"
                    value={kind}
                    options={ACCOUNT_KIND_OPTIONS}
                    onChange={setKind}
                    style={{ minWidth: 150, alignSelf: 'flex-start' }}
                  />
                </ReportField>
                {kind === '401k' && (
                  <ReportField
                    label="Roth share"
                    htmlFor="account-details-roth-share"
                  >
                    <PercentInput
                      id="account-details-roth-share"
                      value={rothShare}
                      max={100}
                      onChangeValue={value => setRothShare(Number(value) || 0)}
                      onUpdatePercent={setRothShare}
                      style={{ width: 100 }}
                    />
                  </ReportField>
                )}
              </View>
              <Text
                style={{
                  color: theme.pageTextLight,
                  lineHeight: 1.5,
                  marginTop: 12,
                  marginBottom: 15,
                }}
              >
                {KIND_DESCRIPTIONS[kind]}
              </Text>

              {hasLoanTerms(kind) && (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <ReportField
                    label="Interest rate"
                    htmlFor="account-details-rate"
                  >
                    <PercentInput
                      id="account-details-rate"
                      value={rate}
                      max={MAX_RATE}
                      onChangeValue={value => setRate(Number(value) || 0)}
                      onUpdatePercent={setRate}
                      style={{ width: 100 }}
                    />
                  </ReportField>
                  <ReportField
                    label="Payment"
                    htmlFor="account-details-minimum"
                  >
                    <AmountInput
                      id="account-details-minimum"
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
                      style={{ width: 150 }}
                    />
                  </ReportField>
                </View>
              )}

              {hasContributionLimit(kind) && (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <ReportField
                    label="Yearly limit"
                    htmlFor="account-details-limit"
                  >
                    <AmountInput
                      id="account-details-limit"
                      value={limit}
                      sign="+"
                      hideSign
                      onChangeValue={value => {
                        typedLimit.current = Math.abs(
                          format.fromEdit(value, 0) ?? 0,
                        );
                      }}
                      onUpdate={amount => {
                        typedLimit.current = null;
                        setLimit(Math.abs(amount));
                      }}
                      style={{ width: 150 }}
                    />
                  </ReportField>
                  {kind === '401k' && (
                    <ReportField label="Payer" htmlFor="account-details-payer">
                      <View style={{ width: 260 }}>
                        <PayeeAutocomplete
                          value={payee}
                          showMakeTransfer={false}
                          openOnFocus
                          onSelect={id => setPayee(id || null)}
                          inputProps={{
                            id: 'account-details-payer',
                            placeholder: 'Any payer',
                          }}
                        />
                      </View>
                    </ReportField>
                  )}
                </View>
              )}

              {kind === '401k' && (
                <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
                  <ReportField
                    label="Match payer"
                    htmlFor="account-details-match-payer"
                  >
                    <View style={{ width: 260 }}>
                      <PayeeAutocomplete
                        value={matchPayee}
                        showMakeTransfer={false}
                        openOnFocus
                        onSelect={id => setMatchPayee(id || null)}
                        inputProps={{
                          id: 'account-details-match-payer',
                          placeholder: 'No match',
                        }}
                      />
                    </View>
                  </ReportField>
                </View>
              )}

              {hasProjection(kind) && (
                <View
                  style={{
                    flexDirection: 'row',
                    gap: 12,
                    marginTop: hasContributionLimit(kind) ? 12 : 0,
                  }}
                >
                  <ReportField
                    label="Target year"
                    htmlFor="account-details-target-year"
                  >
                    <Input
                      id="account-details-target-year"
                      inputMode="numeric"
                      value={targetYear}
                      placeholder="2055"
                      onChangeValue={setTargetYear}
                      style={{ width: 80 }}
                    />
                  </ReportField>
                  <ReportField
                    label="Planned each year"
                    htmlFor="account-details-planned"
                  >
                    <AmountInput
                      id="account-details-planned"
                      value={planned}
                      sign="+"
                      hideSign
                      onChangeValue={value => {
                        typedPlanned.current = Math.abs(
                          format.fromEdit(value, 0) ?? 0,
                        );
                      }}
                      onUpdate={amount => {
                        typedPlanned.current = null;
                        setPlanned(Math.abs(amount));
                      }}
                      style={{ width: 150 }}
                    />
                  </ReportField>
                  <ReportField
                    label="Return after inflation"
                    htmlFor="account-details-return"
                  >
                    <PercentInput
                      id="account-details-return"
                      value={expectedReturn}
                      max={MAX_RETURN}
                      onChangeValue={value =>
                        setExpectedReturn(Number(value) || 0)
                      }
                      onUpdatePercent={setExpectedReturn}
                      style={{ width: 100 }}
                    />
                  </ReportField>
                </View>
              )}

              <ModalButtons>
                <Button onPress={() => state.close()}>Cancel</Button>
                <Button
                  type="submit"
                  variant="primary"
                  style={{ marginLeft: 10 }}
                >
                  Save
                </Button>
              </ModalButtons>
            </Form>
          </>
        );
      }}
    </Modal>
  );
}
