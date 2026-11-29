import { useState } from 'react';
import type { ReactNode } from 'react';

import { MonthPicker } from '@actual-app/components/month-picker';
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

type LoanPayoffPanelProps = {
  account: AccountEntity;
  /** The account's cleared transactions summed by month */
  sums: readonly MonthlySum[];
  /** First and last month of the history shown, `yyyy-MM` */
  start: string;
  end: string;
  /** Shown above the payoff date */
  title: ReactNode;
  chartHeight?: number;
};

/**
 * When a loan will be paid off at its regular principal and interest payment,
 * with its terms, key figures and a chart of the balance projected to zero.
 * The interest rate and payment are saved on the account. The extra payment
 * is a what-if added on top and isn't saved; picking a target date fills in
 * the smallest extra that reaches it, and the target follows the extra.
 */
export function LoanPayoffPanel({
  account,
  sums,
  start,
  end,
  title,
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
  const minimum = account.minimum_payment;
  const hasTerms = annualRate != null && minimum != null;
  const note = !hasTerms
    ? 'Set the interest rate and principal & interest payment to see when it will be paid off.'
    : data.base && !data.base.payoffMonth
      ? "Your payment doesn't cover the interest."
      : null;

  return (
    // Details on the left, the chart beside them; the chart drops below
    // when there isn't room for both
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'stretch',
        columnGap: 28,
        rowGap: 12,
      }}
    >
      <View style={{ flex: '1.25 1 540px', minWidth: 0, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 10,
            }}
          >
            {title}
            <Text
              data-testid="loan-payoff-date"
              style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.3 }}
            >
              {hasTerms ? payoffHeadline(data.base) : 'Add loan terms'}
            </Text>
          </View>
          {note && (
            <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
              {note}
            </Text>
          )}
        </View>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            columnGap: 24,
            rowGap: 10,
          }}
        >
          <ReportStat label="Owed now">
            <FinancialText data-testid="loan-owed">
              {format(data.owed, 'financial')}
            </FinancialText>
          </ReportStat>
          <ReportStat
            label="Principal paid"
            note={`${monthUtils.format(start, 'MMM yyyy')} – ${monthUtils.format(end, 'MMM yyyy')}`}
          >
            <FinancialText>
              {format(data.paidInRange, 'financial')}
            </FinancialText>
          </ReportStat>
          {data.base && (
            <ReportStat
              label="Interest left to pay"
              note="At your regular payment"
            >
              <FinancialText>
                {data.base.totalInterest == null
                  ? '—'
                  : format(data.base.totalInterest, 'financial')}
              </FinancialText>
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

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            columnGap: 28,
            rowGap: 10,
          }}
        >
          <View
            style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}
          >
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
            <ReportField label="Principal & interest" htmlFor="loan-minimum">
              <AmountInput
                key={account.id}
                id="loan-minimum"
                value={account.minimum_payment ?? 0}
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
                style={{ width: 120 }}
              />
            </ReportField>
          </View>
          <View
            style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}
          >
            <ReportField label="Extra each month" htmlFor="loan-extra">
              <AmountInput
                id="loan-extra"
                value={extra}
                sign="+"
                hideSign
                onUpdate={amount => setExtra(Math.abs(amount))}
                style={{ width: 120 }}
              />
            </ReportField>
            {data.base?.payoffMonth &&
              annualRate != null &&
              minimum != null && (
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
                      maxDate={data.base.payoffMonth}
                      locale={language}
                      placeholder="None"
                      labels={{ previous: 'Previous year', next: 'Next year' }}
                      onChange={month =>
                        setExtra(
                          extraForTarget({
                            owed: data.owed,
                            currentMonth,
                            annualRate,
                            payment: minimum,
                            targetMonth: month,
                          }),
                        )
                      }
                      style={{ minWidth: 110 }}
                    />
                  </ReportField>
                </>
              )}
          </View>
        </View>
      </View>

      <View
        style={{ flex: '1 1 360px', minWidth: 0, justifyContent: 'flex-end' }}
      >
        <LoanPayoffChart
          data={data}
          currentMonth={currentMonth}
          height={chartHeight}
        />
      </View>
    </View>
  );
}

function payoffHeadline(projection: LoanProjection | null) {
  if (!projection) {
    return 'Paid off';
  }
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
