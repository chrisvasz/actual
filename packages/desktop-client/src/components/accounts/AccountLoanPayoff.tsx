import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import { asOfMonth, owedAtMonthEnds } from '#components/reports/loanPayoff';
import { LoanPayoffPanel } from '#components/reports/LoanPayoffPanel';
import { useClearedMonthlySums } from '#components/reports/useClearedMonthlySums';

import { PANEL_TAB_REACH } from './panelTab';
import { ScrollAwayPanel } from './ScrollAwayPanel';
import { useOpenPanel } from './useOpenPanel';

const CHART_HEIGHT = 150;

type AccountLoanPayoffProps = {
  account: AccountEntity;
};

/**
 * The loan payoff report for one account, over its whole history, shown on
 * a loan account's page while it has a cleared balance owing and the Payoff
 * item beside its balances is open, which every loan account remembers.
 * Scrolling the page slides it away under the name and balances before the
 * transactions scroll (see `RegisterScroll`).
 */
export function AccountLoanPayoff({ account }: AccountLoanPayoffProps) {
  const sums = useClearedMonthlySums(account.id).get(account.id) ?? [];
  const [openPanel] = useOpenPanel(account.id);
  const isOpen = openPanel === 'loanPayoff';
  // Past now when future transactions are entered to try out a plan
  const currentMonth = asOfMonth(sums, monthUtils.currentMonth());
  const firstMonth = sums.reduce(
    (earliest, { month }) => (month < earliest ? month : earliest),
    currentMonth,
  );
  const owed = owedAtMonthEnds(sums, [currentMonth])[0];

  if (!isOpen || account.closed || owed <= 0) {
    return null;
  }

  return (
    // Right under the Payoff item, whose tab reaches down to it
    <ScrollAwayPanel gapAbove={PANEL_TAB_REACH}>
      <View
        data-testid="account-loan-payoff"
        style={{
          backgroundColor: theme.tableBackground,
          border: `1px solid ${theme.tableBorder}`,
          borderRadius: 6,
          padding: '12px 20px',
        }}
      >
        <LoanPayoffPanel
          account={account}
          sums={sums}
          start={firstMonth}
          end={currentMonth}
          chartHeight={CHART_HEIGHT}
        />
      </View>
    </ScrollAwayPanel>
  );
}
