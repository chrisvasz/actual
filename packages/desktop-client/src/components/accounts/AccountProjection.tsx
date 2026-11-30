import { Input } from '@actual-app/components/input';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useUpdateAccount } from '#accounts';
import { FinancialText } from '#components/FinancialText';
import { parseTargetYear } from '#components/reports/balanceProjection';
import type { BalanceProjection } from '#components/reports/balanceProjection';
import { formatEstimate } from '#components/reports/formatEstimate';
import { ReportField } from '#components/reports/ReportField';
import { ReportStat } from '#components/reports/ReportStat';
import { useBalanceProjections } from '#components/reports/useBalanceProjections';
import { useContributionsBetween } from '#components/reports/useYearContributions';
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';

import { PANEL_TAB_REACH } from './panelTab';
import { ScrollAwayPanel } from './ScrollAwayPanel';

const MAX_RETURN = 20;
// The 4% rule, used until the account has its own withdrawal rate
const DEFAULT_WITHDRAWAL_RATE = 4;
const MAX_WITHDRAWAL_RATE = 10;
const MAX_TAX_RATE = 60;

/**
 * What's left of a yearly withdrawal, in integer cents, once the tax rate is
 * taken from its taxed share, both percentages
 */
function afterTax(yearly: number, taxRate: number, taxedShare: number) {
  return Math.round(yearly * (1 - (taxRate / 100) * (taxedShare / 100)));
}

type AccountProjectionProps = {
  account: AccountEntity;
};

/**
 * Where a 401(k) or investment account gets to by its target year at its expected return
 * after inflation, both if nothing more goes in and if its planned yearly
 * contribution does, shown on the account's page while the Projected item
 * beside its balances is open, which every such account remembers. The last
 * 12 months' contributions sit beside them as a reality check. Scrolling the
 * page slides it away before the transactions scroll (see `RegisterScroll`).
 */
export function AccountProjection({ account }: AccountProjectionProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  const {
    balance,
    yearlyContribution,
    withoutContributions,
    withContributions,
  } = useBalanceProjections(account);
  const today = monthUtils.currentDay();
  const yearAgo = monthUtils.firstDayOfMonth(
    monthUtils.subMonths(monthUtils.currentMonth(), 11),
  );
  const lastYear = useContributionsBetween(account, yearAgo, today);
  const [isOpen = false] = useLocalPref('accounts.projectionOpen');

  if (!isOpen || account.closed) {
    return null;
  }

  const money = (amount: number) => format(amount, 'financial');
  const hasTerms = account.expected_return != null && account.target_year;
  const growthNote = (projection: BalanceProjection) =>
    `${formatEstimate(projection.growth)} of it growth`;
  const withdrawalRate = account.withdrawal_rate ?? DEFAULT_WITHDRAWAL_RATE;
  // What the projected balance supports drawing in the first year, at the
  // withdrawal rate
  const withdrawal = (projection: BalanceProjection) =>
    Math.round((projection.projected * withdrawalRate) / 100);
  // A 401(k)'s traditional money is taxed as income when it comes out; its
  // Roth money isn't
  const is401k = account.kind === '401k';
  const rothShare = is401k ? Math.min(account.roth_share ?? 0, 100) : 0;
  const taxedShare = 100 - rothShare;
  const isTaxed = is401k && taxedShare > 0;
  const taxRate = isTaxed ? account.withdrawal_tax_rate : null;
  const percent = (value: number) => format(value, 'percentage');
  const monthly = (yearly: number) =>
    `About ${formatEstimate(yearly / 12)} a month`;
  const withdrawalNote = (yearly: number) =>
    !is401k
      ? monthly(yearly)
      : rothShare === 0
        ? `${monthly(yearly)} before tax`
        : rothShare === 100
          ? `${monthly(yearly)}, tax-free`
          : `${monthly(yearly)}, ${percent(rothShare)} of it tax-free`;
  const afterTaxLabel = (rate: number) =>
    taxedShare === 100
      ? `After ${percent(rate)} tax`
      : `After ${percent(rate)} tax on ${percent(taxedShare)}`;

  return (
    // Right under the Projected item, whose tab reaches down to it
    <ScrollAwayPanel gapAbove={PANEL_TAB_REACH}>
      <View
        data-testid="account-projection-panel"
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
          <ReportField label="Target year" htmlFor="projection-year">
            <Input
              key={`${account.id}-${account.target_year}`}
              id="projection-year"
              inputMode="numeric"
              defaultValue={account.target_year?.toString() ?? ''}
              placeholder="2055"
              onUpdate={text => {
                const target_year = parseTargetYear(text);
                if (target_year !== account.target_year) {
                  void updateAccount({
                    account: { id: account.id, target_year },
                  });
                }
              }}
              style={{ width: 64 }}
            />
          </ReportField>
          <ReportField label="Yearly contribution" htmlFor="projection-yearly">
            <AmountInput
              key={account.id}
              id="projection-yearly"
              value={yearlyContribution}
              sign="+"
              hideSign
              onUpdate={amount => {
                const yearly = Math.abs(amount);
                // Left at the limit, it keeps following the limit
                const planned_contribution =
                  yearly > 0 &&
                  !(
                    account.planned_contribution == null &&
                    yearly === account.contribution_limit
                  )
                    ? yearly
                    : null;
                if (planned_contribution !== account.planned_contribution) {
                  void updateAccount({
                    account: { id: account.id, planned_contribution },
                  });
                }
              }}
              style={{ width: 120 }}
            />
          </ReportField>
          <ReportField
            label="Return after inflation"
            htmlFor="projection-return"
          >
            <PercentInput
              key={account.id}
              id="projection-return"
              value={account.expected_return ?? 0}
              max={MAX_RETURN}
              onUpdatePercent={percent => {
                const expected_return = percent > 0 ? percent : null;
                if (expected_return !== account.expected_return) {
                  void updateAccount({
                    account: { id: account.id, expected_return },
                  });
                }
              }}
              style={{ width: 64 }}
            />
          </ReportField>
          <ReportField label="Withdrawal rate" htmlFor="projection-withdrawal">
            <PercentInput
              key={account.id}
              id="projection-withdrawal"
              value={withdrawalRate}
              max={MAX_WITHDRAWAL_RATE}
              onUpdatePercent={percent => {
                // Back at the default, or cleared, it follows the 4% rule
                const withdrawal_rate =
                  percent > 0 && percent !== DEFAULT_WITHDRAWAL_RATE
                    ? percent
                    : null;
                if (withdrawal_rate !== account.withdrawal_rate) {
                  void updateAccount({
                    account: { id: account.id, withdrawal_rate },
                  });
                }
              }}
              style={{ width: 64 }}
            />
          </ReportField>
          {isTaxed && (
            <ReportField label="Tax on withdrawals" htmlFor="projection-tax">
              <PercentInput
                key={account.id}
                id="projection-tax"
                value={account.withdrawal_tax_rate ?? 0}
                max={MAX_TAX_RATE}
                onUpdatePercent={percent => {
                  const withdrawal_tax_rate = percent > 0 ? percent : null;
                  if (withdrawal_tax_rate !== account.withdrawal_tax_rate) {
                    void updateAccount({
                      account: { id: account.id, withdrawal_tax_rate },
                    });
                  }
                }}
                style={{ width: 64 }}
              />
            </ReportField>
          )}
        </View>

        {hasTerms && withoutContributions && withContributions && (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'flex-start',
              columnGap: 32,
              rowGap: 12,
            }}
          >
            <ReportStat label="Today">
              <FinancialText>{money(balance)}</FinancialText>
            </ReportStat>
            <ReportStat
              label="No more contributions"
              note={growthNote(withoutContributions)}
            >
              <FinancialText data-testid="projection-without-contributions">
                {formatEstimate(withoutContributions.projected)}
              </FinancialText>
            </ReportStat>
            <ReportStat
              label={`Contributing ${money(yearlyContribution)} a year`}
              note={growthNote(withContributions)}
            >
              <FinancialText data-testid="projection-with-contributions">
                {formatEstimate(withContributions.projected)}
              </FinancialText>
            </ReportStat>
            <ReportStat
              label={`Drawing ${format(withdrawalRate, 'percentage')} a year`}
              note={withdrawalNote(withdrawal(withContributions))}
            >
              <FinancialText data-testid="projection-withdrawal">
                {`${formatEstimate(withdrawal(withContributions))} a year`}
              </FinancialText>
            </ReportStat>
            {taxRate != null && (
              <ReportStat
                label={afterTaxLabel(taxRate)}
                note={monthly(
                  afterTax(withdrawal(withContributions), taxRate, taxedShare),
                )}
              >
                <FinancialText data-testid="projection-after-tax">
                  {`${formatEstimate(afterTax(withdrawal(withContributions), taxRate, taxedShare))} a year`}
                </FinancialText>
              </ReportStat>
            )}
          </View>
        )}

        <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
          {!hasTerms
            ? 'Set a return and a target year to see where the balance could get to by the end of that year.'
            : !withContributions
              ? 'The target year is past. Pick a later one.'
              : `At the end of ${account.target_year}, in today's dollars since the return is after inflation. In the last 12 months, counting this one, ${money(lastYear)} went in.`}
        </Text>
      </View>
    </ScrollAwayPanel>
  );
}
