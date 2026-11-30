import type { AccountEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { formatEstimate } from '#components/reports/formatEstimate';
import { useBalanceProjections } from '#components/reports/useBalanceProjections';
import { projectedWithdrawal } from '#components/reports/withdrawal';
import { useFormat } from '#hooks/useFormat';

import { PanelChip } from './PanelChip';
import { useOpenPanel } from './useOpenPanel';

type ProjectionStatProps = {
  account: AccountEntity;
};

/**
 * Where a 401(k) or investment account is projected to get to by its target year with its
 * planned yearly contribution going in, and what it could pay out each month
 * from then, beside the account's balances.
 * Clicking it opens or closes the projection panel below.
 */
export function ProjectionStat({ account }: ProjectionStatProps) {
  const format = useFormat();
  const { withContributions } = useBalanceProjections(account);
  const [openPanel, setOpenPanel] = useOpenPanel(account.id);
  const isOpen = openPanel === 'projection';

  if (account.closed) {
    return null;
  }

  const hasTerms = account.expected_return != null && account.target_year;
  const label = hasTerms
    ? `Projected • ${account.target_year} • ${format(account.expected_return ?? 0, 'percentage')}`
    : 'Projected';
  const value = !hasTerms
    ? 'Add a return'
    : withContributions
      ? `${formatEstimate(withContributions.projected)} • ${formatEstimate(
          projectedWithdrawal(account, withContributions.projected).yearly / 12,
        )} / mo`
      : 'Year is past';

  return (
    <PanelChip
      label={label}
      ariaLabel={`${label} ${value}`}
      isOpen={isOpen}
      // One tab open at a time, so the open one meets its panel
      onToggle={() => setOpenPanel(isOpen ? null : 'projection')}
      testId="account-projection"
    >
      {withContributions && hasTerms ? (
        <FinancialText>{value}</FinancialText>
      ) : (
        value
      )}
    </PanelChip>
  );
}
