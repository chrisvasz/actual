import { useState } from 'react';
import type { ReactNode } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useUpdateAccount } from '#accounts';
import { FinancialText } from '#components/FinancialText';
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useFormat } from '#hooks/useFormat';

import { computeLoanPayoff } from './loanPayoff';
import type { LoanProjection, MonthlySum } from './loanPayoff';
import { LoanPayoffChart } from './LoanPayoffChart';
import { ReportField } from './ReportField';
import { ReportStat } from './ReportStat';

type LoanPayoffPanelProps = {
  account: AccountEntity;
  /** The account's cleared transactions summed by month */
  sums: readonly MonthlySum[];
  /** First and last month of the history shown, `yyyy-MM` */
  start: string;
  end: string;
  /** Shown above the payoff date */
  title: ReactNode;
  /** Controls placed before the loan's own, like an account picker */
  leadingControls?: ReactNode;
  chartHeight?: number;
};

/**
 * When a loan will be paid off, with its terms, key figures and a chart of
 * the balance projected to zero. The interest rate and minimum payment are
 * saved on the account; the extra payment is a what-if and isn't saved.
 */
export function LoanPayoffPanel({
  account,
  sums,
  start,
  end,
  title,
  leadingControls,
  chartHeight,
}: LoanPayoffPanelProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  const currentMonth = monthUtils.currentMonth();
  const [extra, setExtra] = useState(0);

  const annualRate =
    account.interest_rate != null && account.interest_rate > 0
      ? account.interest_rate
      : null;
  const data = computeLoanPayoff({
    sums,
    start,
    end,
    currentMonth,
    annualRate,
    minimumPayment: account.minimum_payment,
    extra,
  });

  const monthsSooner =
    data.base?.payoffMonth && data.withExtra?.payoffMonth
      ? monthUtils.differenceInCalendarMonths(
          data.base.payoffMonth,
          data.withExtra.payoffMonth,
        )
      : null;
  const interestSaved =
    data.base?.totalInterest != null && data.withExtra?.totalInterest != null
      ? data.base.totalInterest - data.withExtra.totalInterest
      : null;
  const aboveMinimum =
    data.paymentSource === 'recent' &&
    data.payment != null &&
    account.minimum_payment != null &&
    annualRate
      ? data.payment - account.minimum_payment
      : null;

  return (
    <View style={{ gap: 24 }}>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 16,
        }}
      >
        <View style={{ gap: 2 }}>
          {title}
          <Text
            data-testid="loan-payoff-date"
            style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}
          >
            {payoffHeadline(data.base)}
          </Text>
          <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
            {payoffNote(data.base, currentMonth, data.paymentSource)}
          </Text>
        </View>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: 12,
          }}
        >
          {leadingControls}
          <ReportField label="Interest rate" htmlFor="loan-rate">
            <PercentInput
              key={account.id}
              id="loan-rate"
              value={annualRate ?? 0}
              max={30}
              onUpdatePercent={percent => {
                const interest_rate = percent > 0 ? percent : null;
                if (interest_rate !== account.interest_rate) {
                  void updateAccount({
                    account: { id: account.id, interest_rate },
                  });
                }
              }}
              style={{ width: 80 }}
            />
          </ReportField>
          <ReportField label="Minimum payment" htmlFor="loan-minimum">
            <AmountInput
              key={account.id}
              id="loan-minimum"
              value={account.minimum_payment ?? 0}
              sign="+"
              onUpdate={amount => {
                const minimum_payment =
                  Math.abs(amount) > 0 ? Math.abs(amount) : null;
                if (minimum_payment !== account.minimum_payment) {
                  void updateAccount({
                    account: { id: account.id, minimum_payment },
                  });
                }
              }}
              style={{ width: 120 }}
            />
          </ReportField>
          <ReportField label="Extra each month" htmlFor="loan-extra">
            <AmountInput
              id="loan-extra"
              value={extra}
              sign="+"
              onUpdate={amount => setExtra(Math.abs(amount))}
              style={{ width: 120 }}
            />
          </ReportField>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 32 }}>
        <ReportStat label="Owed now">
          <FinancialText data-testid="loan-owed">
            {format(data.owed, 'financial')}
          </FinancialText>
        </ReportStat>
        <ReportStat
          label="Principal paid"
          note={`${monthUtils.format(start, 'MMM yyyy')} – ${monthUtils.format(end, 'MMM yyyy')}`}
        >
          <FinancialText>{format(data.paidInRange, 'financial')}</FinancialText>
        </ReportStat>
        <ReportStat
          label={
            data.paymentSource === 'minimum'
              ? 'Minimum payment'
              : 'Typical payment'
          }
          note={[
            annualRate ? 'Principal and interest' : 'Principal only',
            aboveMinimum != null &&
              aboveMinimum > 0 &&
              `${format(aboveMinimum, 'financial')} over the minimum`,
          ]
            .filter(Boolean)
            .join(', ')}
        >
          <FinancialText>
            {data.payment == null ? '—' : format(data.payment, 'financial')}
          </FinancialText>
        </ReportStat>
        {annualRate && (
          <ReportStat label="Interest left to pay">
            <FinancialText>
              {data.base?.totalInterest == null
                ? '—'
                : format(data.base.totalInterest, 'financial')}
            </FinancialText>
          </ReportStat>
        )}
        {data.atMinimum && (
          <ReportStat
            label="At minimum payment"
            note={
              data.atMinimum.totalInterest != null
                ? `${format(data.atMinimum.totalInterest, 'financial')} interest`
                : undefined
            }
          >
            {payoffHeadline(data.atMinimum)}
          </ReportStat>
        )}
        {data.withExtra && (
          <ReportStat
            label="With extra payment"
            note={
              monthsSooner != null
                ? [
                    `${formatDuration(monthsSooner)} sooner`,
                    interestSaved != null &&
                      `${format(interestSaved, 'financial')} less interest`,
                  ]
                    .filter(Boolean)
                    .join(', ')
                : undefined
            }
          >
            {payoffHeadline(data.withExtra)}
          </ReportStat>
        )}
      </View>

      <LoanPayoffChart
        data={data}
        currentMonth={currentMonth}
        height={chartHeight}
      />

      {!annualRate && data.base?.payoffMonth && (
        <Text style={{ fontSize: 12, color: theme.pageTextSubdued }}>
          Without an interest rate, this assumes the principal you pay each
          month stays the same. As interest shrinks, more of each payment goes
          to principal, so you'll likely pay it off sooner.
        </Text>
      )}
    </View>
  );
}

function payoffHeadline(projection: LoanProjection | null) {
  if (!projection) {
    return 'No recent payments';
  }
  return projection.payoffMonth
    ? monthUtils.format(projection.payoffMonth, 'MMMM yyyy')
    : 'Not paid off';
}

function payoffNote(
  projection: LoanProjection | null,
  currentMonth: string,
  paymentSource: 'recent' | 'minimum' | null,
) {
  if (paymentSource == null) {
    return 'No principal was paid down in the last 6 months. Add an interest rate and minimum payment to project it.';
  }
  if (!projection?.payoffMonth) {
    return "The payment doesn't cover the interest.";
  }
  const months = monthUtils.differenceInCalendarMonths(
    projection.payoffMonth,
    currentMonth,
  );
  return `Paid off in ${formatDuration(months)} at ${
    paymentSource === 'minimum' ? 'the minimum payment' : 'your typical payment'
  }`;
}

/** Like "4 years 3 months" */
function formatDuration(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [
    years > 0 && `${years} ${years === 1 ? 'year' : 'years'}`,
    (rest > 0 || years === 0) && `${rest} ${rest === 1 ? 'month' : 'months'}`,
  ]
    .filter(Boolean)
    .join(' ');
}
