import { useState } from 'react';
import type { FormEvent } from 'react';
import { Form } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useUpdateAccount } from '#accounts';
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

type LoanDetailsModalProps = {
  accountId: AccountEntity['id'];
};

/**
 * Edits an account's interest rate and minimum payment, which the loan
 * payoff report projects from. Clearing the rate hides the report from the
 * account's page.
 */
export function LoanDetailsModal({ accountId }: LoanDetailsModalProps) {
  const account = useAccount(accountId);
  const updateAccount = useUpdateAccount();
  const format = useFormat();
  // Kept from each keystroke so pressing Enter saves what's typed, before the
  // inputs commit on blur
  const [rate, setRate] = useState(account?.interest_rate ?? 0);
  const [minimum, setMinimum] = useState(account?.minimum_payment ?? 0);

  return (
    <Modal name="loan-details">
      {({ state }) => {
        const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          await updateAccount({
            account: {
              id: accountId,
              interest_rate: rate > 0 ? Math.min(rate, MAX_RATE) : null,
              minimum_payment: minimum > 0 ? minimum : null,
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
                    account ? `Loan details: ${account.name}` : 'Loan details'
                  }
                  shrinkOnOverflow
                />
              }
              rightContent={<ModalCloseButton onPress={() => state.close()} />}
            />
            <View style={{ maxWidth: 420 }}>
              <Text
                style={{
                  color: theme.pageTextSubdued,
                  lineHeight: 1.5,
                  marginBottom: 15,
                }}
              >
                With an interest rate and minimum payment set, the account's
                page shows when the loan will be paid off. Use the rate interest
                is charged at, not the APR, and a minimum payment of principal
                and interest only, leaving out escrow.
              </Text>
              <Form onSubmit={onSubmit}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <ReportField
                    label="Interest rate"
                    htmlFor="loan-details-rate"
                  >
                    <PercentInput
                      id="loan-details-rate"
                      value={rate}
                      max={MAX_RATE}
                      focused
                      onChangeValue={value => setRate(Number(value) || 0)}
                      onUpdatePercent={setRate}
                      style={{ width: 100 }}
                    />
                  </ReportField>
                  <ReportField
                    label="Minimum payment"
                    htmlFor="loan-details-minimum"
                  >
                    <AmountInput
                      id="loan-details-minimum"
                      value={minimum}
                      sign="+"
                      onChangeValue={value =>
                        setMinimum(Math.abs(format.fromEdit(value, 0) ?? 0))
                      }
                      onUpdate={amount => setMinimum(Math.abs(amount))}
                      style={{ width: 150 }}
                    />
                  </ReportField>
                </View>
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
            </View>
          </>
        );
      }}
    </Modal>
  );
}
