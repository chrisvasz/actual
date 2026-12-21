import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import type {
  PolicyEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { Link } from '#components/common/Link';
import { FinancialText } from '#components/FinancialText';
import { useAccounts } from '#hooks/useAccounts';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useLiveQuery } from '#hooks/useLiveQuery';
import { useNavigate } from '#hooks/useNavigate';

import { yearlyPremium } from './policies';

type PaymentRow = Pick<TransactionEntity, 'id' | 'date' | 'amount' | 'account'>;

const SHOWN_PAYMENTS = 12;

// A payment opens its transaction in its account
const paymentRowClass = css({
  cursor: 'pointer',
  ':hover': { backgroundColor: theme.tableRowBackgroundHover },
});

/**
 * This year's premium payments: the transactions to the policy's payee,
 * beside what the premium comes to in a year.
 */
export function PremiumPayments({ policy }: { policy: PolicyEntity }) {
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const accounts = useAccounts();
  const navigate = useNavigate();
  const yearStart = `${monthUtils.currentMonth().slice(0, 4)}-01-01`;
  const { payee } = policy;

  const { data: payments } = useLiveQuery<PaymentRow>(
    () =>
      payee
        ? q('transactions')
            .filter({ payee, date: { $gte: yearStart } })
            .select(['id', 'date', 'amount', 'account'])
            .orderBy({ date: 'desc' })
        : null,
    [payee, yearStart],
  );

  const paid = -(payments ?? []).reduce((sum, row) => sum + row.amount, 0);

  function openPayment(row: PaymentRow) {
    void navigate(`/accounts/${row.account}`, {
      state: { focusTransactionId: row.id },
    });
  }

  function viewAllPayments() {
    void navigate('/accounts', {
      state: {
        filterConditions: [
          { field: 'payee', op: 'is', value: payee, type: 'id' },
          { field: 'date', op: 'gte', value: yearStart, type: 'date' },
        ],
      },
    });
  }
  const expected = yearlyPremium(policy);

  return (
    <View style={{ gap: 8 }}>
      <Text role="heading" aria-level={3} style={{ fontWeight: 600 }}>
        Premium payments this year
      </Text>
      {!payee ? (
        <Text style={{ color: theme.pageTextLight }}>
          Pick who premiums are paid to, and this year's payments show here.
        </Text>
      ) : payments && payments.length > 0 ? (
        <>
          <View
            role="table"
            aria-label="Premium payments this year"
            style={{ fontSize: 14 }}
          >
            <View
              role="row"
              style={{
                flexDirection: 'row',
                padding: '6px 0',
                color: theme.tableHeaderText,
                fontSize: 13,
                borderBottom: `1px solid ${theme.tableBorder}`,
              }}
            >
              <Text role="columnheader" style={{ flex: 1 }}>
                Date
              </Text>
              <Text role="columnheader" style={{ flex: 1 }}>
                Account
              </Text>
              <Text role="columnheader" style={{ flex: 1, textAlign: 'right' }}>
                Amount
              </Text>
            </View>
            {payments.slice(0, SHOWN_PAYMENTS).map(row => (
              <View
                role="row"
                key={row.id}
                className={paymentRowClass}
                onClick={() => openPayment(row)}
                style={{
                  flexDirection: 'row',
                  padding: '7px 0',
                  borderBottom: `1px solid ${theme.tableBorder}`,
                }}
              >
                <Text role="cell" style={{ flex: 1 }}>
                  {monthUtils.format(row.date, dateFormat)}
                </Text>
                <Text role="cell" style={{ flex: 1 }}>
                  {accounts.find(account => account.id === row.account)?.name}
                </Text>
                <FinancialText
                  role="cell"
                  style={{ flex: 1, textAlign: 'right' }}
                >
                  {format(row.amount, 'financial')}
                </FinancialText>
              </View>
            ))}
          </View>
          <FinancialText style={{ fontSize: 13, color: theme.pageTextLight }}>
            {format(paid, 'financial')} paid this year
            {expected > 0
              ? ` · premiums come to ${format(expected, 'financial')} a year`
              : ''}
            {payments.length > SHOWN_PAYMENTS && (
              <>
                {` · latest ${SHOWN_PAYMENTS} of ${payments.length} shown · `}
                <Link
                  variant="text"
                  onClick={viewAllPayments}
                  style={{ color: theme.pageTextLink }}
                >
                  View all
                </Link>
              </>
            )}
          </FinancialText>
        </>
      ) : (
        <Text style={{ color: theme.pageTextLight }}>
          Nothing paid to this payee yet this year.
        </Text>
      )}
    </View>
  );
}
