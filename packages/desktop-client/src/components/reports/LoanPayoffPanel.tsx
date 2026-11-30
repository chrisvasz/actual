import { useState } from 'react';

import { styles } from '@actual-app/components/styles';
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

import { asOfMonth, computeLoanPayoff, extraForTarget } from './loanPayoff';
import type { LoanProjection, MonthlySum } from './loanPayoff';
import { LoanPayoffChart } from './LoanPayoffChart';
import { ReportField } from './ReportField';
import { ReportStat } from './ReportStat';

/** Wide enough for 999,999.99; the payment input grows past that */
const PAYMENT_MIN_CHARS = 10;

type LoanPayoffPanelProps = {
  account: AccountEntity;
  /** The account's cleared transactions summed by month */
  sums: readonly MonthlySum[];
  /** First and last month of the history shown, `yyyy-MM` */
  start: string;
  end: string;
  chartHeight?: number;
};

/**
 * When a loan will be paid off at its regular principal and interest payment,
 * with its terms, key figures and a chart of the balance projected to zero,
 * beside the schedule it started on. The interest rate and payment are
 * saved on the account. The extra payment is a what-if added on top and
 * isn't saved; clicking a month on the chart fills in the smallest extra
 * that pays the loan off by then.
 */
export function LoanPayoffPanel({
  account,
  sums,
  start,
  end,
  chartHeight,
}: LoanPayoffPanelProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  // Projections start after the last cleared transaction, so ones dated in
  // the future to try out a plan count as paid
  const currentMonth = asOfMonth(sums, monthUtils.currentMonth());
  const [extra, setExtra] = useState(0);

  const annualRate =
    account.interest_rate != null && account.interest_rate > 0
      ? account.interest_rate
      : null;
  const minimum = account.minimum_payment;
  const data = computeLoanPayoff({
    sums,
    start,
    end,
    currentMonth,
    annualRate,
    minimumPayment: minimum,
    extra,
  });
  const hasTerms = annualRate != null && minimum != null;
  const basePayoff = data.base?.payoffMonth ?? null;
  const canTarget = basePayoff != null && hasTerms;

  function targetMonth(month: string) {
    if (annualRate == null || minimum == null) {
      return;
    }
    setExtra(
      extraForTarget({
        owed: data.owed,
        currentMonth,
        annualRate,
        payment: minimum,
        targetMonth: month,
      }),
    );
  }

  const monthsSooner =
    data.base?.payoffMonth && data.withExtra?.payoffMonth
      ? monthUtils.differenceInCalendarMonths(
          data.base.payoffMonth,
          data.withExtra.payoffMonth,
        )
      : null;
  // With extra, what it saves over the regular payment; without, what's
  // already been saved over the original schedule at the pace paid so far
  const interestSaved = data.withExtra
    ? data.base?.totalInterest != null && data.withExtra.totalInterest != null
      ? data.base.totalInterest - data.withExtra.totalInterest
      : null
    : data.original?.totalInterest != null &&
        data.interestToDate != null &&
        data.base?.totalInterest != null
      ? data.original.totalInterest -
        (data.interestToDate + data.base.totalInterest)
      : null;
  const paymentText = format(minimum ?? 0, 'financial');

  const note = !hasTerms
    ? 'Set the interest rate and payment to see when it will be paid off.'
    : data.base && !data.base.payoffMonth
      ? "Your payment doesn't cover the interest."
      : null;

  return (
    // The loan's terms and what's left to pay, the what-if and its effect,
    // then the chart taking the rest of the width; the chart drops below
    // when there isn't room
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'stretch',
        columnGap: 28,
        rowGap: 12,
      }}
    >
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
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
              style={{ width: 64 }}
            />
          </ReportField>
          <ReportField label="Payment" htmlFor="loan-minimum">
            <AmountInput
              key={account.id}
              id="loan-minimum"
              value={minimum ?? 0}
              sign="+"
              hideSign
              onUpdate={amount => {
                const minimum_payment =
                  Math.abs(amount) > 0 ? Math.abs(amount) : null;
                if (minimum_payment !== account.minimum_payment) {
                  void updateAccount({
                    account: { id: account.id, minimum_payment },
                  });
                }
              }}
              style={{
                width: `calc(${Math.max(PAYMENT_MIN_CHARS, paymentText.length)}ch + 12px)`,
                ...styles.tnum,
              }}
            />
          </ReportField>
        </View>
        <ReportStat label="Principal paid" reserveNote>
          <FinancialText>
            {data.start
              ? format(Math.max(0, data.start.owed - data.owed), 'financial')
              : '—'}
          </FinancialText>
        </ReportStat>
        <ReportStat label="Remaining interest">
          <FinancialText>
            {data.base?.totalInterest == null
              ? '—'
              : format(data.base.totalInterest, 'financial')}
          </FinancialText>
        </ReportStat>
        {note && (
          <Text
            style={{ fontSize: 13, color: theme.pageTextLight, maxWidth: 220 }}
          >
            {note}
          </Text>
        )}
      </View>
      <View style={{ gap: 12 }}>
        <ReportField label="Extra each month" htmlFor="loan-extra">
          <AmountInput
            id="loan-extra"
            value={extra}
            sign="+"
            hideSign
            onUpdate={amount => setExtra(Math.abs(amount))}
            style={{ width: 110 }}
          />
        </ReportField>
        <ReportStat
          label="With extra payment"
          reserveNote
          note={
            data.withExtra && monthsSooner != null
              ? `${formatDuration(monthsSooner)} sooner`
              : undefined
          }
        >
          {data.withExtra ? payoffHeadline(data.withExtra) : '—'}
        </ReportStat>
        <ReportStat label="Interest saved">
          <FinancialText>
            {interestSaved == null ? '—' : format(interestSaved, 'financial')}
          </FinancialText>
        </ReportStat>
      </View>
      <View
        style={{ flex: '1 1 320px', minWidth: 0, justifyContent: 'flex-end' }}
      >
        <LoanPayoffChart
          data={data}
          currentMonth={currentMonth}
          height={chartHeight}
          onSelectTarget={
            canTarget && basePayoff
              ? month => (month < basePayoff ? targetMonth(month) : setExtra(0))
              : undefined
          }
        />
      </View>
    </View>
  );
}

function payoffHeadline(projection: LoanProjection) {
  return projection.payoffMonth
    ? monthUtils.format(projection.payoffMonth, 'MMMM yyyy')
    : 'Not paid off';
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
