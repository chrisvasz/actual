import type { CSSProperties } from 'react';

import { Input } from '@actual-app/components/input';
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
import { AmountInput } from '#components/util/AmountInput';
import { PercentInput } from '#components/util/PercentInput';
import { useFormat } from '#hooks/useFormat';

import { PANEL_TAB_REACH } from './panelTab';
import { ScrollAwayPanel } from './ScrollAwayPanel';
import { SentenceField } from './SentenceField';
import { useOpenPanel } from './useOpenPanel';
import { WithdrawalsStat } from './WithdrawalsStat';

const MAX_RETURN = 20;
const MAX_WITHDRAWAL_RATE = 10;
const MAX_TAX_RATE = 60;
const MAX_MATCH = 200;

// Inputs set in the sentence, kept close to the size of its text
const SENTENCE_INPUT: CSSProperties = {
  padding: '1px 4px',
  textAlign: 'center',
};

type AccountProjectionProps = {
  account: AccountEntity;
};

/**
 * Where a 401(k) or investment account gets to by its target year at its
 * expected return after inflation with its planned yearly contribution, and a
 * 401(k)'s employer match on top of it, going in, and what it could pay out each year from then, after tax on a 401(k)'s
 * traditional money. Shown on the account's page while the Projected item
 * beside its balances is open, which every such account remembers. Scrolling
 * the page slides it away before the transactions scroll (see
 * `RegisterScroll`).
 */
export function AccountProjection({ account }: AccountProjectionProps) {
  const format = useFormat();
  const updateAccount = useUpdateAccount();
  const { balance, yearlyContribution, withContributions } =
    useBalanceProjections(account);
  const [openPanel] = useOpenPanel(account.id);
  const isOpen = openPanel === 'projection';

  if (!isOpen || account.closed) {
    return null;
  }

  const money = (amount: number) => format(amount, 'financial');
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

  const withdrawalLabel = !is401k
    ? 'Withdrawals'
    : rothShare === 100
      ? 'Withdrawals: tax-free'
      : taxRate == null
        ? 'Withdrawals: before tax'
        : rothShare === 0
          ? `Withdrawals: ${percent(taxRate)} tax`
          : `Withdrawals: ${percent(taxRate)} tax on ${percent(taxedShare)} traditional`;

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
                style={{ width: 84 }}
                inputStyle={SENTENCE_INPUT}
              />
            </SentenceField>{' '}
            a year
            {is401k && (
              <>
                {' '}
                with a{' '}
                <SentenceField
                  label="Employer match"
                  htmlFor="projection-match"
                >
                  <PercentInput
                    key={account.id}
                    id="projection-match"
                    value={account.employer_match ?? 0}
                    max={MAX_MATCH}
                    onUpdatePercent={percent => {
                      const employer_match = percent > 0 ? percent : null;
                      if (employer_match !== account.employer_match) {
                        void updateAccount({
                          account: { id: account.id, employer_match },
                        });
                      }
                    }}
                    style={{ ...SENTENCE_INPUT, width: 42 }}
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
                style={{ ...SENTENCE_INPUT, width: 42 }}
              />
            </SentenceField>{' '}
            return after inflation until{' '}
            <SentenceField label="Target year" htmlFor="projection-year">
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
                style={{ ...SENTENCE_INPUT, width: 46 }}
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
              <PercentInput
                key={account.id}
                id="projection-withdrawal"
                value={withdrawalRate}
                max={MAX_WITHDRAWAL_RATE}
                onUpdatePercent={percent => {
                  // Back at the default it follows the 4% rule; 0 draws nothing
                  const withdrawal_rate =
                    percent === DEFAULT_WITHDRAWAL_RATE ? null : percent;
                  if (withdrawal_rate !== account.withdrawal_rate) {
                    void updateAccount({
                      account: { id: account.id, withdrawal_rate },
                    });
                  }
                }}
                style={{ ...SENTENCE_INPUT, width: 42 }}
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
                  <PercentInput
                    key={account.id}
                    id="projection-roth-share"
                    value={rothShare}
                    max={100}
                    onUpdatePercent={percent => {
                      const roth_share = percent > 0 ? percent : null;
                      if (roth_share !== account.roth_share) {
                        void updateAccount({
                          account: { id: account.id, roth_share },
                        });
                      }
                    }}
                    style={{ ...SENTENCE_INPUT, width: 42 }}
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
                    style={{ ...SENTENCE_INPUT, width: 42 }}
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
                label={withdrawalLabel}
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
