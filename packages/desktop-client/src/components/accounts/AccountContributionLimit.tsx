import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useUpdateAccount } from '#accounts';
import { FinancialText } from '#components/FinancialText';
import { computeContributionProgress } from '#components/reports/contributionLimit';
import { ContributionProgressBar } from '#components/reports/ContributionProgressBar';
import { ReportField } from '#components/reports/ReportField';
import { ReportStat } from '#components/reports/ReportStat';
import { useYearContributions } from '#components/reports/useYearContributions';
import { GrowingNumberInput } from '#components/util/GrowingNumberInput';
import { useFormat } from '#hooks/useFormat';

import { PANEL_TAB_REACH } from './panelTab';
import { ScrollAwayPanel } from './ScrollAwayPanel';
import { useOpenPanel } from './useOpenPanel';

type AccountContributionLimitProps = {
  account: AccountEntity;
};

/**
 * This year's contributions to a 401(k) or HSA against its yearly limit,
 * shown on the account's page while the Contributions item beside its
 * balances is open, which every such account remembers. Scrolling the page
 * slides it away before the transactions scroll (see `RegisterScroll`).
 */
export function AccountContributionLimit({
  account,
}: AccountContributionLimitProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  const today = monthUtils.currentDay();
  const year = monthUtils.getYear(today);
  const contributed = useYearContributions(account, year);
  const [openPanel] = useOpenPanel(account.id);
  const isOpen = openPanel === 'contributions';

  if (!isOpen || account.closed) {
    return null;
  }

  const limit = account.contribution_limit ?? 0;
  const hasLimit = limit > 0;
  const progress = computeContributionProgress({ contributed, limit, today });
  const money = (amount: number) => format(amount, 'financial');

  return (
    // Right under the Contributions item, whose tab reaches down to it
    <ScrollAwayPanel gapAbove={PANEL_TAB_REACH}>
      <View
        data-testid="account-contribution-limit"
        style={{
          backgroundColor: theme.tableBackground,
          border: `1px solid ${theme.tableBorder}`,
          borderRadius: 6,
          padding: '12px 20px',
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            columnGap: 32,
            rowGap: 12,
          }}
        >
          <ReportField label="Yearly limit" htmlFor="contribution-limit">
            <GrowingNumberInput
              key={account.id}
              id="contribution-limit"
              type="amount"
              value={limit || null}
              placeholder="24,500"
              onUpdate={amount => {
                const contribution_limit = amount || null;
                if (contribution_limit !== account.contribution_limit) {
                  void updateAccount({
                    account: { id: account.id, contribution_limit },
                  });
                }
              }}
              style={{ fontSize: 14, lineHeight: '24px' }}
            />
          </ReportField>
          {hasLimit && (
            <ReportStat
              label={
                progress.over > 0 ? 'Over the limit' : 'Left to contribute'
              }
              note={`${money(progress.contributed)} of ${money(progress.limit)}`}
            >
              <FinancialText
                data-testid="contribution-limit-remaining"
                style={progress.over > 0 ? { color: theme.errorText } : {}}
              >
                {money(progress.over > 0 ? progress.over : progress.remaining)}
              </FinancialText>
            </ReportStat>
          )}
          {hasLimit && progress.remaining > 0 && (
            <ReportStat
              label="Each month to reach it"
              note={
                progress.monthsLeft === 1
                  ? 'This month is the last'
                  : `Over the ${progress.monthsLeft} months left, this one included`
              }
            >
              <FinancialText data-testid="contribution-limit-per-month">
                {money(progress.perMonthToLimit)}
              </FinancialText>
            </ReportStat>
          )}
          {hasLimit && progress.remaining > 0 && (
            <ReportStat
              label={
                progress.aheadOfPace >= 0 ? 'Ahead of pace' : 'Behind pace'
              }
              note={
                progress.paceFraction === 1
                  ? `The full ${money(progress.limit)} is due by the end of December`
                  : `An even pace is ${money(Math.round(progress.limit * progress.paceFraction))} by the start of ${monthUtils.format(today, 'MMMM')}`
              }
            >
              <FinancialText>
                {money(Math.abs(progress.aheadOfPace))}
              </FinancialText>
            </ReportStat>
          )}
        </View>

        {hasLimit && <ContributionProgressBar progress={progress} />}

        {!hasLimit && (
          <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
            Set a yearly limit to see how much is left to contribute.
          </Text>
        )}
      </View>
    </ScrollAwayPanel>
  );
}
