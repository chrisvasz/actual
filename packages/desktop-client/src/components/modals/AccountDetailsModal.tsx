import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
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
import { ReportField } from '#components/reports/ReportField';
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useAccount } from '#hooks/useAccount';
import { useFormat } from '#hooks/useFormat';

const MAX_RATE = 30;

const KIND_DESCRIPTIONS: Record<AccountKind | '', string> = {
  '': "A standard account's page shows its transactions alone.",
  mortgage:
    "The account's page shows when the mortgage will be paid off, and its balances read as equity, what's owed and the home's value. Keep the loan's payments cleared and the home's value uncleared. Use the rate interest is charged at, not the APR, and your monthly principal and interest payment, leaving out escrow.",
  loan: "The account's page shows when the loan will be paid off. Use the rate interest is charged at, not the APR, and your monthly principal and interest payment, leaving out escrow.",
  '401k':
    "The account's page shows this year's contributions against the limit, and where the balance could get to by a target year. Pick the payer your own contributions come from, like your employer's payroll; without one, every deposit counts. Pick the match payer your employer's match comes from, so the projection starts from the match deposited over the last 12 months. Pick the fee payee its fees are charged under, so the projection starts from the fees charged over the last 12 months.",
  hsa: "The account's page shows this year's contributions against the limit, your employer's included. Every deposit counts except the starting balance.",
  investment:
    "The account's page shows where the balance could get to by a target year. Pick the fee payee its fees are charged under, so the projection starts from the fees charged over the last 12 months.",
};

type AccountDetailsModalProps = {
  accountId: AccountEntity['id'];
};

/**
 * Picks what kind of account it is, which decides the panels its page shows,
 * and edits what those panels can't: a loan's interest rate and payment, the
 * payees a 401(k)'s contributions and match come from, and the payee a
 * projected account's fees are charged under. The yearly limit
 * and projection are set on the panels themselves. Details of other kinds are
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
  // What's typed in the amount input, kept apart from its value: feeding
  // each keystroke back into an amount input reformats it while typing
  const typedMinimum = useRef<number | null>(null);
  const [payee, setPayee] = useState(account?.contribution_payee ?? null);
  const [matchPayee, setMatchPayee] = useState(account?.match_payee ?? null);
  const [feePayee, setFeePayee] = useState(account?.fee_payee ?? null);

  return (
    <Modal name="account-details" containerProps={{ style: { width: 520 } }}>
      {({ state }) => {
        const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const isLoan = hasLoanTerms(kind);
          const hasLimit = hasContributionLimit(kind);
          const isProjected = hasProjection(kind);
          const minimumAmount = typedMinimum.current ?? minimum;
          // The limit and projection are set on the account's panels; they're
          // only cleared here when the new kind has no such panel (undefined
          // leaves a field as it is)
          const unlessProjected = isProjected ? undefined : null;
          await updateAccount({
            account: {
              id: accountId,
              kind: kind || null,
              // 0 is a rate too, for an interest-free loan; it's a term once
              // there's a payment
              interest_rate:
                isLoan && (rate > 0 || minimumAmount > 0)
                  ? Math.min(Math.max(rate, 0), MAX_RATE)
                  : null,
              minimum_payment:
                isLoan && minimumAmount > 0 ? minimumAmount : null,
              contribution_limit: hasLimit ? undefined : null,
              contribution_payee: kind === '401k' ? payee : null,
              match_payee: kind === '401k' ? matchPayee : null,
              fee_payee: isProjected ? feePayee : null,
              // A rate set for the old fee payee doesn't carry over
              fee_rate:
                isProjected && feePayee === account?.fee_payee
                  ? undefined
                  : null,
              roth_share: kind === '401k' ? undefined : null,
              expected_return: unlessProjected,
              target_year: unlessProjected,
              planned_contribution: unlessProjected,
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

              {kind === '401k' && (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <ReportField label="Payer" htmlFor="account-details-payer">
                    <View style={{ width: 230 }}>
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
                  <ReportField
                    label="Match payer"
                    htmlFor="account-details-match-payer"
                  >
                    <View style={{ width: 230 }}>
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
                    marginTop: kind === '401k' ? 12 : 0,
                  }}
                >
                  <ReportField
                    label="Fee payee"
                    htmlFor="account-details-fee-payee"
                  >
                    <View style={{ width: 230 }}>
                      <PayeeAutocomplete
                        value={feePayee}
                        showMakeTransfer={false}
                        openOnFocus
                        onSelect={id => setFeePayee(id || null)}
                        inputProps={{
                          id: 'account-details-fee-payee',
                          placeholder: 'No fees',
                        }}
                      />
                    </View>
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
