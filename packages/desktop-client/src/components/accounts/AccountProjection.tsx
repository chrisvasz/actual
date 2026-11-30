import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountEntity } from '@actual-app/core/types/models';

import { useUpdateAccount } from '#accounts';
import { FinancialText } from '#components/FinancialText';
import { parseTargetYear } from '#components/reports/balanceProjection';
import { formatEstimate } from '#components/reports/formatEstimate';
import { ReportStat } from '#components/reports/ReportStat';
import { useBalanceProjections } from '#components/reports/useBalanceProjections';
import {
  DEFAULT_WITHDRAWAL_RATE,
  projectedWithdrawal,
} from '#components/reports/withdrawal';
import { GrowingNumberInput } from '#components/util/GrowingNumberInput';
import { useFormat } from '#hooks/useFormat';

import { PANEL_TAB_REACH } from './panelTab';
import { ScrollAwayPanel } from './ScrollAwayPanel';
import { SentenceField } from './SentenceField';
import { useOpenPanel } from './useOpenPanel';
import { WithdrawalsStat } from './WithdrawalsStat';

const MAX_RETURN = 20;
const MAX_WITHDRAWAL_RATE = 10;
const MAX_TAX_RATE = 60;
const MAX_FEE_RATE = 5;

type AccountProjectionProps = {
  account: AccountEntity;
};

/**
 * Where a 401(k) or investment account gets to by its target year at its
 * expected return after inflation with its planned yearly contribution, and a
 * 401(k)'s yearly employer match on top of it, going in, and what it could
 * pay out each year from then, after tax on a 401(k)'s traditional money. Shown on the account's page while the Projected item
 * beside its balances is open, which every such account remembers. Scrolling
 * the page slides it away before the transactions scroll (see
 * `RegisterScroll`).
 */
export function AccountProjection({ account }: AccountProjectionProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  const {
    balance,
    yearlyContribution,
    yearlyMatch,
    recentMatch,
    feeRate,
    recentFeeRate,
    withContributions,
  } = useBalanceProjections(account);
  const [openPanel] = useOpenPanel(account.id);
  const isOpen = openPanel === 'projection';

  if (!isOpen || account.closed) {
    return null;
  }

  const money = (amount: number) => format(amount, 'financial');
  // Saves a field only when it changed, so an untouched input writes nothing
  const save = <Field extends keyof AccountEntity>(
    field: Field,
    value: AccountEntity[Field],
  ) => {
    if (account[field] !== value) {
      void updateAccount({ account: { id: account.id, [field]: value } });
    }
  };
  const percent = (value: number) => format(value, 'percentage');
  const hasTerms = account.expected_return != null && account.target_year;
  // The rates and shares don't depend on the balance, so any will do here
  const { withdrawalRate, rothShare, taxedShare, taxRate } =
    projectedWithdrawal(account, 0);
  // A 401(k)'s traditional money is taxed as income when it comes out; its
  // Roth money isn't
  const is401k = account.kind === '401k';
  const isTaxed = taxedShare > 0;
  // A withdrawal rate of 0 leaves withdrawals out, with what's taxed on them
  const isDrawing = withdrawalRate > 0;

  const withdrawalNote = (projected: number) => {
    const first = `${percent(withdrawalRate)} of the projected ${formatEstimate(projected)} in the first year, then the same amount each year after, adjusted for inflation.`;
    if (!is401k) {
      return first;
    }
    if (rothShare === 100) {
      return `${first} As Roth money, it all comes out tax-free.`;
    }
    if (taxRate == null) {
      return `${first} This is before tax; set a tax rate to see what's left after it.`;
    }
    return rothShare === 0
      ? `${first} Shown after ${percent(taxRate)} tax.`
      : `${first} Shown after ${percent(taxRate)} tax on the ${percent(taxedShare)} that's traditional; the ${percent(rothShare)} that's Roth comes out tax-free.`;
  };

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
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontSize: 14,
            lineHeight: '22px',
            color: theme.pageText,
          }}
        >
          <div>
            Contributing{' '}
            <SentenceField
              label="Yearly contribution"
              htmlFor="projection-yearly"
            >
              <GrowingNumberInput
                key={account.id}
                id="projection-yearly"
                type="amount"
                value={yearlyContribution}
                onUpdate={yearly => {
                  // Left at the limit, it keeps following the limit
                  const planned_contribution =
                    yearly &&
                    !(
                      account.planned_contribution == null &&
                      yearly === account.contribution_limit
                    )
                      ? yearly
                      : null;
                  save('planned_contribution', planned_contribution);
                }}
              />
            </SentenceField>{' '}
            a year
            {is401k && (
              <>
                {' '}
                plus a{' '}
                <SentenceField
                  label="Yearly employer match"
                  htmlFor="projection-match"
                >
                  <GrowingNumberInput
                    key={account.id}
                    id="projection-match"
                    type="amount"
                    value={yearlyMatch}
                    onUpdate={yearly => {
                      // Left at the last 12 months', it keeps following them
                      const employer_match =
                        account.employer_match == null &&
                        (yearly ?? 0) === recentMatch
                          ? null
                          : (yearly ?? 0);
                      save('employer_match', employer_match);
                    }}
                  />
                </SentenceField>{' '}
                employer match
              </>
            )}
            , at a{' '}
            <SentenceField
              label="Return after inflation"
              htmlFor="projection-return"
            >
              <GrowingNumberInput
                key={account.id}
                id="projection-return"
                type="number"
                suffix="%"
                value={account.expected_return}
                placeholder="6"
                onUpdate={percent => {
                  const expected_return = percent
                    ? Math.min(percent, MAX_RETURN)
                    : null;
                  save('expected_return', expected_return);
                }}
              />
            </SentenceField>{' '}
            return after inflation, less{' '}
            <SentenceField label="Yearly fees" htmlFor="projection-fees">
              <GrowingNumberInput
                key={account.id}
                id="projection-fees"
                type="number"
                suffix="%"
                value={feeRate}
                onUpdate={percent => {
                  const rate = Math.min(percent ?? 0, MAX_FEE_RATE);
                  // Left at the last 12 months', it keeps following them
                  save(
                    'fee_rate',
                    account.fee_rate == null && rate === recentFeeRate
                      ? null
                      : rate,
                  );
                }}
              />
            </SentenceField>{' '}
            in fees, until{' '}
            <SentenceField label="Target year" htmlFor="projection-year">
              <GrowingNumberInput
                key={account.id}
                id="projection-year"
                type="number"
                value={account.target_year}
                placeholder="2055"
                onUpdate={year => {
                  save('target_year', parseTargetYear(year?.toString() ?? ''));
                }}
              />
            </SentenceField>
            .
          </div>
          <div>
            Then withdrawing{' '}
            <SentenceField
              label="Withdrawal rate"
              htmlFor="projection-withdrawal"
            >
              <GrowingNumberInput
                key={account.id}
                id="projection-withdrawal"
                type="number"
                suffix="%"
                value={withdrawalRate}
                onUpdate={percent => {
                  const rate = Math.min(
                    percent ?? DEFAULT_WITHDRAWAL_RATE,
                    MAX_WITHDRAWAL_RATE,
                  );
                  // Back at the default it follows the 4% rule; 0 draws nothing
                  save(
                    'withdrawal_rate',
                    rate === DEFAULT_WITHDRAWAL_RATE ? null : rate,
                  );
                }}
              />
            </SentenceField>{' '}
            a year
            {is401k && isDrawing && (
              <>
                ,{' '}
                <SentenceField
                  label="Roth share"
                  htmlFor="projection-roth-share"
                >
                  <GrowingNumberInput
                    key={account.id}
                    id="projection-roth-share"
                    type="number"
                    suffix="%"
                    value={rothShare}
                    onUpdate={percent => {
                      save(
                        'roth_share',
                        percent ? Math.min(percent, 100) : null,
                      );
                    }}
                  />
                </SentenceField>{' '}
                of it Roth
              </>
            )}
            {isTaxed && isDrawing && (
              <>
                , with{' '}
                <SentenceField
                  label="Tax on withdrawals"
                  htmlFor="projection-tax"
                >
                  <GrowingNumberInput
                    key={account.id}
                    id="projection-tax"
                    type="number"
                    suffix="%"
                    value={account.withdrawal_tax_rate ?? 0}
                    onUpdate={percent => {
                      save(
                        'withdrawal_tax_rate',
                        percent ? Math.min(percent, MAX_TAX_RATE) : null,
                      );
                    }}
                  />
                </SentenceField>{' '}
                tax on the rest
              </>
            )}
            .
          </div>
        </div>

        {hasTerms && withContributions && (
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
              label={`By ${account.target_year}`}
              note={`${formatEstimate(withContributions.growth)} of it growth`}
            >
              <FinancialText data-testid="projection-with-contributions">
                {formatEstimate(withContributions.projected)}
              </FinancialText>
            </ReportStat>
            {isDrawing && (
              <WithdrawalsStat
                yearly={
                  projectedWithdrawal(account, withContributions.projected)
                    .yearly
                }
                description={withdrawalNote(withContributions.projected)}
              />
            )}
          </View>
        )}

        <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
          {!hasTerms
            ? 'Set a return and a target year to see where the balance could get to by the end of that year.'
            : !withContributions
              ? 'The target year is past. Pick a later one.'
              : `At the end of ${account.target_year}, in today's dollars since the return is after inflation.`}
        </Text>
      </View>
    </ScrollAwayPanel>
  );
}
