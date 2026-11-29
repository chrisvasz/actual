import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import { owedAtMonthEnds } from '#components/reports/loanPayoff';
import { LoanPayoffPanel } from '#components/reports/LoanPayoffPanel';
import { useClearedMonthlySums } from '#components/reports/useClearedMonthlySums';
import { useLocalPref } from '#hooks/useLocalPref';

import { ScrollAwayPanel } from './ScrollAwayPanel';

const CHART_HEIGHT = 150;

type AccountLoanPayoffProps = {
  account: AccountEntity;
};

/**
 * The loan payoff report for one account, over its whole history, shown on
 * a loan account's page while it has a cleared balance owing. It can be
 * collapsed to a single line, which every loan account remembers. Scrolling
 * the page slides it away under the name and balances before the
 * transactions scroll (see `RegisterScroll`).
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

  if (account.closed || owed <= 0) {
    return null;
  }

  return (
    <ScrollAwayPanel>
      <View
        data-testid="account-loan-payoff"
        style={{
          backgroundColor: theme.tableBackground,
          border: `1px solid ${theme.tableBorder}`,
          borderRadius: 6,
          padding: isCollapsed ? '6px 20px' : '12px 20px',
        }}
      >
        <LoanPayoffPanel
          account={account}
          sums={sums}
          start={firstMonth}
          end={currentMonth}
          isCollapsed={isCollapsed}
          onToggleCollapsed={() => setIsCollapsed(!isCollapsed)}
          chartHeight={CHART_HEIGHT}
        />
      </View>
    </ScrollAwayPanel>
  );
}
