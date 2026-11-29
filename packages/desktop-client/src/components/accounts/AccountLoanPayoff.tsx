import { useEffect, useState } from 'react';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import {
  computeLoanPayoff,
  owedAtMonthEnds,
} from '#components/reports/loanPayoff';
import type { MonthlySum } from '#components/reports/loanPayoff';
import { LoanPayoffPanel } from '#components/reports/LoanPayoffPanel';
import { useClearedMonthlySums } from '#components/reports/useClearedMonthlySums';
import { CollapseChevron } from '#components/sidebar/CollapseChevron';
import { useLocalPref } from '#hooks/useLocalPref';
import { useResizeObserver } from '#hooks/useResizeObserver';

import { useRegisterScroll } from './useRegisterScroll';

const CHART_HEIGHT = 180;
/** Space between the panel and the name and balances above it */
const GAP_ABOVE = 16;

type AccountLoanPayoffProps = {
  account: AccountEntity;
};

/**
 * The loan payoff report for one account, over its whole history, shown on
 * its page while it has an interest rate or minimum payment and a cleared
 * balance owing. It can be collapsed to a single line, which every loan
 * account remembers. Scrolling the page slides it away under the name and
 * balances before the transactions scroll (see `RegisterScroll`).
 */
export function AccountLoanPayoff({ account }: AccountLoanPayoffProps) {
  const sums = useClearedMonthlySums(account.id).get(account.id) ?? [];
  const [isCollapsed = false, setIsCollapsed] = useLocalPref(
    'accounts.loanPayoffCollapsed',
  );
  const currentMonth = monthUtils.currentMonth();
  const firstMonth = sums.reduce(
    (earliest, { month }) => (month < earliest ? month : earliest),
    currentMonth,
  );
  const owed = owedAtMonthEnds(sums, [currentMonth])[0];

  const { hidden, setCollapsibleHeight } = useRegisterScroll();
  const [height, setHeight] = useState(0);
  const measureRef = useResizeObserver<HTMLDivElement>(
    rect => {
      setHeight(rect.height);
      setCollapsibleHeight(rect.height);
    },
    { measureOnAttach: true },
  );

  const hasTerms =
    account.interest_rate != null || account.minimum_payment != null;
  const isShown = !account.closed && hasTerms && owed > 0;
  useEffect(() => {
    if (!isShown) {
      setCollapsibleHeight(0);
    }
    return () => setCollapsibleHeight(0);
  }, [isShown, setCollapsibleHeight]);

  if (!isShown) {
    return null;
  }

  const toggle = (
    <Button
      variant="bare"
      aria-expanded={!isCollapsed}
      onPress={() => setIsCollapsed(!isCollapsed)}
      style={{
        alignSelf: 'flex-start',
        gap: 6,
        padding: '2px 6px',
        marginLeft: -6,
        fontSize: 13,
        fontWeight: 500,
        color: theme.tableHeaderText,
      }}
    >
      <CollapseChevron isOpen={!isCollapsed} color={theme.tableHeaderText} />
      Loan payoff
    </Button>
  );

  return (
    // Clips the panel as it slides up and away
    <View
      style={{
        flexShrink: 0,
        overflow: 'hidden',
        height: height > 0 ? Math.max(0, height - hidden) : undefined,
      }}
    >
      <View ref={measureRef} style={{ marginTop: -hidden }}>
        <View style={{ height: GAP_ABOVE }} />
        <View
          data-testid="account-loan-payoff"
          style={{
            backgroundColor: theme.tableBackground,
            border: `1px solid ${theme.tableBorder}`,
            borderRadius: 6,
            padding: isCollapsed ? '8px 16px' : '14px 20px 10px',
          }}
        >
          {isCollapsed ? (
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              {toggle}
              <Text
                data-testid="account-loan-payoff-summary"
                style={{ fontSize: 13, color: theme.pageTextSubdued }}
              >
                {collapsedSummary(account, sums, currentMonth)}
              </Text>
            </View>
          ) : (
            <LoanPayoffPanel
              account={account}
              sums={sums}
              start={firstMonth}
              end={currentMonth}
              title={toggle}
              chartHeight={CHART_HEIGHT}
            />
          )}
        </View>
      </View>
    </View>
  );
}

/** The payoff date at the minimum payment, for the collapsed panel */
function collapsedSummary(
  account: AccountEntity,
  sums: readonly MonthlySum[],
  currentMonth: string,
) {
  if (account.interest_rate == null || account.minimum_payment == null) {
    return 'Add the interest rate and principal & interest payment to see the payoff date';
  }
  const { base } = computeLoanPayoff({
    sums,
    start: currentMonth,
    end: currentMonth,
    currentMonth,
    annualRate: account.interest_rate,
    minimumPayment: account.minimum_payment,
  });
  if (!base?.payoffMonth) {
    return "Your payment doesn't cover the interest";
  }
  return `Paid off ${monthUtils.format(base.payoffMonth, 'MMMM yyyy')} at your regular payment`;
}
