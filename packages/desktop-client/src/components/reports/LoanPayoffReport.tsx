import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { useAccounts } from '#hooks/useAccounts';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { owedAtMonthEnds } from './loanPayoff';
import { LoanPayoffPanel } from './LoanPayoffPanel';
import { ReportField } from './ReportField';
import { useClearedMonthlySums } from './useClearedMonthlySums';

type LoanPayoffReportProps = {
  /** First and last month shown, `yyyy-MM` */
  start: string;
  end: string;
};

/**
 * When a chosen loan will be paid off. Any open account with a cleared
 * balance owing can be picked; it starts on one with an interest rate, the
 * largest first.
 */
export function LoanPayoffReport({ start, end }: LoanPayoffReportProps) {
  const accounts = useAccounts();
  const sumsByAccount = useClearedMonthlySums();
  const currentMonth = monthUtils.currentMonth();
  const [storedAccountId, setStoredAccountId] = useSyncedPref(
    'reports.loan-account',
  );

  const loans = accounts
    .filter(account => !account.closed)
    .map(account => ({
      account,
      owed: owedAtMonthEnds(sumsByAccount.get(account.id) ?? [], [
        currentMonth,
      ])[0],
    }))
    .filter(({ owed }) => owed > 0);
  const selected =
    loans.find(({ account }) => account.id === storedAccountId)?.account ??
    [...loans].sort(
      (a, b) =>
        Number(b.account.interest_rate != null) -
          Number(a.account.interest_rate != null) || b.owed - a.owed,
    )[0]?.account;

  const title = (
    <Text
      style={{ fontSize: 13, fontWeight: 500, color: theme.tableHeaderText }}
    >
      Loan payoff
    </Text>
  );

  return (
    <View
      data-testid="loan-report"
      style={{
        backgroundColor: theme.tableBackground,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 6,
        padding: '20px 24px 24px',
        flexShrink: 0,
        gap: 24,
      }}
    >
      {selected ? (
        <LoanPayoffPanel
          account={selected}
          sums={sumsByAccount.get(selected.id) ?? []}
          start={start}
          end={end}
          title={title}
          leadingControls={
            <ReportField label="Account" htmlFor="loan-account">
              <Select
                id="loan-account"
                value={selected.id}
                options={loans.map(({ account }) => [account.id, account.name])}
                onChange={setStoredAccountId}
                style={{ minWidth: 160 }}
              />
            </ReportField>
          }
        />
      ) : (
        <View style={{ gap: 12 }}>
          {title}
          <Text style={{ color: theme.pageTextSubdued }}>
            No open account has a cleared balance owing. Add your loan as an
            account to see when it will be paid off.
          </Text>
        </View>
      )}
    </View>
  );
}
