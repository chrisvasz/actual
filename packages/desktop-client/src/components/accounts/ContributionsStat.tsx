import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { computeContributionProgress } from '#components/reports/contributionLimit';
import { formatEstimate } from '#components/reports/formatEstimate';
import { useYearContributions } from '#components/reports/useYearContributions';
import { useLocalPref } from '#hooks/useLocalPref';

import { PanelChip } from './PanelChip';

type ContributionsStatProps = {
  account: AccountEntity;
};

/**
 * This year's contributions to a 401(k) or HSA, its yearly limit and the
 * share of it they make, as estimates like "2k of 25k • 9%", beside the
 * account's balances. The share is red while
 * behind an even monthly pace (a twelfth of the limit for each finished
 * month, and the whole limit all of December) and green once on it or ahead. Clicking
 * it opens or closes the contributions panel below.
 */
export function ContributionsStat({ account }: ContributionsStatProps) {
  const today = monthUtils.currentDay();
  const contributed = useYearContributions(account, monthUtils.getYear(today));
  const [isOpen = false, setIsOpen] = useLocalPref(
    'accounts.contributionsOpen',
  );
  const [, setProjectionOpen] = useLocalPref('accounts.projectionOpen');

  if (account.closed) {
    return null;
  }

  const limit = account.contribution_limit ?? 0;
  const amount = formatEstimate(contributed);
  const progress =
    limit > 0
      ? computeContributionProgress({ contributed, limit, today })
      : null;
  const percent = progress && `${Math.floor(progress.fraction * 100)}%`;

  return (
    <PanelChip
      label="Contributions"
      ariaLabel={`Contributions ${amount}${progress ? ` of ${formatEstimate(limit)}, ${percent}` : ''}`}
      isOpen={isOpen}
      onToggle={() => {
        // One tab open at a time, so the open one meets its panel
        if (!isOpen) {
          setProjectionOpen(false);
        }
        setIsOpen(!isOpen);
      }}
      testId="account-contributions"
    >
      <FinancialText>{amount}</FinancialText>
      {progress && (
        <>
          <Text style={{ color: theme.pageTextLight }}> of </Text>
          <FinancialText>{formatEstimate(limit)}</FinancialText>
          <Text style={{ color: theme.pageTextLight }}> • </Text>
          <Text
            data-testid="account-contributions-percent"
            style={{
              color:
                progress.aheadOfPace < 0
                  ? theme.numberNegative
                  : theme.numberPositive,
            }}
          >
            {percent}
          </Text>
        </>
      )}
    </PanelChip>
  );
}
