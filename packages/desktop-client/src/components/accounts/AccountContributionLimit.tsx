import { Button } from '@actual-app/components/button';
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
import { CollapseChevron } from '#components/sidebar/CollapseChevron';
import { AmountInput } from '#components/util/AmountInput';
import { useAccount } from '#hooks/useAccount';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';
import { usePayee } from '#hooks/usePayee';

import { ScrollAwayPanel } from './ScrollAwayPanel';

type AccountContributionLimitProps = {
  account: AccountEntity;
};

/**
 * This year's contributions to a 401(k) or HSA against its yearly limit,
 * shown on the account's page. It can be collapsed to a single line, which
 * every such account remembers.
 */
export function AccountContributionLimit({
  account,
}: AccountContributionLimitProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  const today = monthUtils.currentDay();
  const year = monthUtils.getYear(today);
  // Only a 401(k) leaves out deposits from other payees, like a match
  const payeeId = account.kind === '401k' ? account.contribution_payee : null;
  const contributed = useYearContributions(account.id, year, payeeId);
  const payee = usePayee(payeeId);
  const transferAccount = useAccount(payee?.transfer_acct ?? '');
  const counted = payee?.transfer_acct
    ? `Transfers from ${transferAccount?.name ?? 'another account'}`
    : payee
      ? `Deposits from ${payee.name}`
      : 'Deposits';
  const [isCollapsed = false, setIsCollapsed] = useLocalPref(
    'accounts.contributionLimitCollapsed',
  );

  if (account.closed) {
    return null;
  }

  const limit = account.contribution_limit ?? 0;
  const hasLimit = limit > 0;
  const progress = computeContributionProgress({ contributed, limit, today });
  const money = (amount: number) => format(amount, 'financial');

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
      {year} contributions
    </Button>
  );

  return (
    <ScrollAwayPanel>
      <View
        data-testid="account-contribution-limit"
        style={{
          backgroundColor: theme.tableBackground,
          border: `1px solid ${theme.tableBorder}`,
          borderRadius: 6,
          padding: isCollapsed ? '8px 16px' : '14px 20px 20px',
        }}
      >
        {isCollapsed ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {toggle}
            <Text
              data-testid="account-contribution-limit-summary"
              style={{ fontSize: 13, color: theme.pageTextSubdued }}
            >
              {hasLimit
                ? `${money(progress.contributed)} of ${money(progress.limit)} (${Math.floor(progress.fraction * 100)}%)${progress.remaining > 0 ? `, ${money(progress.remaining)} to go` : ', limit reached'}`
                : 'Set a yearly limit to track contributions'}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 16,
              }}
            >
              <View style={{ gap: 2 }}>
                {toggle}
                <Text
                  data-testid="contribution-limit-headline"
                  style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}
                >
                  <FinancialText>{money(progress.contributed)}</FinancialText>{' '}
                  <Text style={{ color: theme.pageTextLight, fontWeight: 400 }}>
                    {hasLimit ? (
                      <>
                        of{' '}
                        <FinancialText>{money(progress.limit)}</FinancialText>
                      </>
                    ) : (
                      'contributed'
                    )}
                  </Text>
                </Text>
                <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
                  {hasLimit
                    ? `${counted} dated ${year} count, leaving out the starting balance and reconciliation adjustments.`
                    : 'Set a yearly limit to see how much is left to contribute.'}
                </Text>
              </View>

              <ReportField label="Yearly limit" htmlFor="contribution-limit">
                <AmountInput
                  key={account.id}
                  id="contribution-limit"
                  value={limit}
                  sign="+"
                  hideSign
                  onUpdate={amount => {
                    const contribution_limit =
                      Math.abs(amount) > 0 ? Math.abs(amount) : null;
                    if (contribution_limit !== account.contribution_limit) {
                      void updateAccount({
                        account: { id: account.id, contribution_limit },
                      });
                    }
                  }}
                  style={{ width: 120 }}
                />
              </ReportField>
            </View>

            {hasLimit && <ContributionProgressBar progress={progress} />}

            {hasLimit && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 32 }}>
                <ReportStat
                  label={
                    progress.over > 0 ? 'Over the limit' : 'Left to contribute'
                  }
                  note={`${Math.floor(progress.fraction * 100)}% of the limit`}
                >
                  <FinancialText
                    data-testid="contribution-limit-remaining"
                    style={progress.over > 0 ? { color: theme.errorText } : {}}
                  >
                    {money(
                      progress.over > 0 ? progress.over : progress.remaining,
                    )}
                  </FinancialText>
                </ReportStat>
                {progress.remaining > 0 && (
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
                {progress.remaining > 0 && (
                  <ReportStat
                    label={
                      progress.aheadOfPace >= 0
                        ? 'Ahead of pace'
                        : 'Behind pace'
                    }
                    note={`An even pace is ${money(Math.round(progress.limit * progress.yearFraction))} by today`}
                  >
                    <FinancialText>
                      {money(Math.abs(progress.aheadOfPace))}
                    </FinancialText>
                  </ReportStat>
                )}
              </View>
            )}
          </View>
        )}
      </View>
    </ScrollAwayPanel>
  );
}
