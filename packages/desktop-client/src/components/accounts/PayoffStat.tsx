import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import {
  asOfMonth,
  computeLoanPayoff,
  loanPrincipalOf,
  owedAtMonthEnds,
} from '#components/reports/loanPayoff';
import { useClearedMonthlySums } from '#components/reports/useClearedMonthlySums';

import { PanelChip } from './PanelChip';
import { useOpenPanel } from './useOpenPanel';

type PayoffStatProps = {
  account: AccountEntity;
};

/**
 * A loan's payoff month at its regular payment, beside the account's
 * balances. Clicking it opens or closes the loan payoff panel below.
 * Nothing shows once the loan is paid off.
 */
export function PayoffStat({ account }: PayoffStatProps) {
  const sums = useClearedMonthlySums(account.id).get(account.id) ?? [];
  const [openPanel, setOpenPanel] = useOpenPanel(account.id);
  const isOpen = openPanel === 'loanPayoff';
  // Past now when future transactions are entered to try out a plan
  const currentMonth = asOfMonth(sums, monthUtils.currentMonth());

  if (account.closed || owedAtMonthEnds(sums, [currentMonth])[0] <= 0) {
    return null;
  }

  const { base } = computeLoanPayoff({
    sums,
    start: currentMonth,
    end: currentMonth,
    currentMonth,
    annualRate: account.interest_rate,
    minimumPayment: account.minimum_payment,
    principal: loanPrincipalOf(account),
  });
  const hasTerms =
    account.interest_rate != null && account.minimum_payment != null;
  const value = !hasTerms
    ? 'Add terms'
    : base?.payoffMonth
      ? monthUtils.format(base.payoffMonth, 'MMM yyyy')
      : base?.coversInterest
        ? '50+ yrs'
        : 'Never';

  return (
    <PanelChip
      label="Payoff"
      ariaLabel={`Payoff ${value}`}
      isOpen={isOpen}
      onToggle={() => setOpenPanel(isOpen ? null : 'loanPayoff')}
      testId="account-payoff"
    >
      {value}
    </PanelChip>
  );
}
