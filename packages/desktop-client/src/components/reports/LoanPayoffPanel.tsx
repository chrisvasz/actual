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

import {
  asOfMonth,
  computeLoanPayoff,
  enterPrincipal,
  extraForTarget,
  interestSavedOf,
  loanPrincipalOf,
  payoffProblemOf,
  unpaidInterestAt,
} from './loanPayoff';
import type { ExtraKind, LoanProjection, MonthlySum } from './loanPayoff';
import { LoanPayoffChart } from './LoanPayoffChart';
import { ReportField } from './ReportField';
import { ReportSelectField } from './ReportSelectField';
import { ReportStat } from './ReportStat';

/** Wide enough for 999,999.99; the payment input grows past that */
const PAYMENT_MIN_CHARS = 10;
/** Fits the widest payoff month and "11 years 11 months sooner" */
const EXTRA_COLUMN_WIDTH = 170;

const EXTRA_LABELS = {
  monthly: 'Extra each month',
  'lump-sum': 'Lump sum',
} satisfies Record<ExtraKind, string>;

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
 * saved on the account, as is how much of a loan's balance is unpaid interest,
 * which then follows the account's transactions. The extra payment is a what-if added on top, each
 * month or as a lump sum with the next payment, and isn't saved; clicking a month on the chart fills in the smallest extra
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
  const [extraKind, setExtraKind] = useState<ExtraKind>('monthly');

  // 0 is a rate too, for an interest-free loan
  const annualRate = account.interest_rate;
  const minimum = account.minimum_payment;
  const principal = loanPrincipalOf(account);
  // As of today, like the servicer's figure, even with future transactions
  // entered to try out a plan
  const today = unpaidInterestAt(sums, monthUtils.currentMonth(), principal);
  const data = computeLoanPayoff({
    sums,
    start,
    end,
    currentMonth,
    annualRate,
    minimumPayment: minimum,
    principal,
    extra,
    extraKind,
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
        unpaidInterest: data.unpaidInterest,
        currentMonth,
        annualRate,
        payment: minimum,
        targetMonth: month,
        extraKind,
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
  const interestSaved = interestSavedOf(data);
  const paymentText = format(minimum ?? 0, 'financial');

  const note = !hasTerms
    ? 'Set the interest rate and payment to see when it will be paid off.'
    : payoffProblemOf(data.base);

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
                const interest_rate = Math.max(percent, 0);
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
          {account.kind === 'loan' && (
            <ReportField label="Unpaid interest" htmlFor="loan-unpaid-interest">
              <AmountInput
                key={account.id}
                id="loan-unpaid-interest"
                value={today.unpaidInterest}
                sign="+"
                hideSign
                onUpdate={amount => {
                  const unpaid = Math.min(Math.abs(amount), today.owed);
                  if (unpaid !== today.unpaidInterest) {
                    void updateAccount({
                      account: {
                        id: account.id,
                        loan_principal: enterPrincipal(principal, {
                          month: monthUtils.currentMonth(),
                          amount: today.owed - unpaid,
                        }),
                      },
                    });
                  }
                }}
                style={{
                  width: `calc(${PAYMENT_MIN_CHARS}ch + 12px)`,
                  ...styles.tnum,
                }}
              />
            </ReportField>
          )}
        </View>
        <ReportStat label="Principal paid">
          <FinancialText>
            {data.start ? format(data.paidToDate, 'financial') : '—'}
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
      {/* A fixed width, so the chart beside it stays put as the figures
          change with the extra */}
      <View style={{ gap: 12, width: EXTRA_COLUMN_WIDTH }}>
        <ReportSelectField
          options={[
            ['monthly', EXTRA_LABELS.monthly],
            ['lump-sum', EXTRA_LABELS['lump-sum']],
          ]}
          value={extraKind}
          onChange={setExtraKind}
        >
          <AmountInput
            id="loan-extra"
            aria-label={EXTRA_LABELS[extraKind]}
            value={extra}
            sign="+"
            hideSign
            onUpdate={amount => setExtra(Math.abs(amount))}
            style={{ width: 110 }}
          />
        </ReportSelectField>
        <ReportStat
          label={
            data.withExtra && monthsSooner != null
              ? `${formatDuration(monthsSooner)} sooner`
              : 'Sooner'
          }
        >
          {data.withExtra ? payoffHeadline(data.withExtra) : '—'}
        </ReportStat>
        <ReportStat
          label={extra > 0 ? 'Additional interest saved' : 'Interest saved'}
        >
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
