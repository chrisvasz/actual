import { useState } from 'react';

import { MonthPicker } from '@actual-app/components/month-picker';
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
import { useLanguage } from '#hooks/useLocale';

import { computeLoanPayoff, extraForTarget } from './loanPayoff';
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
 * isn't saved; picking a target date, from the picker or by clicking the
 * chart, fills in the smallest extra that reaches it, and the target follows
 * the extra.
 */
export function LoanPayoffPanel({
  account,
  sums,
  start,
  end,
  chartHeight,
}: LoanPayoffPanelProps) {
  const format = useFormat();
  const language = useLanguage();
  const updateAccount = useUpdateAccount();
  const currentMonth = monthUtils.currentMonth();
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
  const interestSaved =
    data.base?.totalInterest != null && data.withExtra?.totalInterest != null
      ? data.base.totalInterest - data.withExtra.totalInterest
      : null;
  const paymentText = format(minimum ?? 0, 'financial');

  const note = !hasTerms
    ? 'Set the interest rate and payment to see when it will be paid off.'
    : data.base && !data.base.payoffMonth
      ? "Your payment doesn't cover the interest."
      : null;

  return (
    <View style={{ gap: 10 }}>
      {/* The loan's terms, then the what-if, then the figures, wrapping as
          room runs out */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          columnGap: 28,
          rowGap: 10,
        }}
      >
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
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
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
          {canTarget && basePayoff && (
            <>
              <Text
                style={{
                  fontSize: 13,
                  color: theme.pageTextLight,
                  paddingBottom: 6,
                }}
              >
                or
              </Text>
              <ReportField label="Target date" htmlFor="loan-target">
                <MonthPicker
                  id="loan-target"
                  value={data.withExtra?.payoffMonth ?? ''}
                  minDate={monthUtils.nextMonth(currentMonth)}
                  maxDate={basePayoff}
                  locale={language}
                  placeholder="None"
                  labels={{ previous: 'Previous year', next: 'Next year' }}
                  onChange={targetMonth}
                  style={{ minWidth: 110 }}
                />
              </ReportField>
            </>
          )}
        </View>
        <View
          style={{
            flexDirection: 'row',
            columnGap: 24,
            marginLeft: 'auto',
          }}
        >
          <ReportStat
            label="Interest left to pay"
            note="At your regular payment"
          >
            <FinancialText>
              {data.base?.totalInterest == null
                ? '—'
                : format(data.base.totalInterest, 'financial')}
            </FinancialText>
          </ReportStat>
          <ReportStat
            label="With extra payment"
            note={
              data.withExtra ? (
                <>
                  {monthsSooner != null && (
                    <Text style={{ display: 'block' }}>
                      {formatDuration(monthsSooner)} sooner
                    </Text>
                  )}
                  {interestSaved != null && (
                    <Text style={{ display: 'block' }}>
                      {format(interestSaved, 'financial')} less interest
                    </Text>
                  )}
                </>
              ) : undefined
            }
          >
            {data.withExtra ? payoffHeadline(data.withExtra) : '—'}
          </ReportStat>
        </View>
      </View>
      {note && (
        <Text style={{ fontSize: 13, color: theme.pageTextLight }}>{note}</Text>
      )}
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
