import { Button } from '@actual-app/components/button';
import {
  SvgCheveronDown,
  SvgCheveronUp,
} from '@actual-app/components/icons/v1';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

import {
  computeLoanPayoff,
  owedAtMonthEnds,
} from '#components/reports/loanPayoff';
import { useClearedMonthlySums } from '#components/reports/useClearedMonthlySums';
import { useLocalPref } from '#hooks/useLocalPref';

type PayoffStatProps = {
  account: AccountEntity;
};

/**
 * A loan's payoff month at its regular payment, beside the account's
 * balances. Clicking it opens or closes the loan payoff panel below. Nothing
 * shows once the loan is paid off.
 */
export function PayoffStat({ account }: PayoffStatProps) {
  const sums = useClearedMonthlySums(account.id).get(account.id) ?? [];
  const [isOpen = false, setIsOpen] = useLocalPref('accounts.loanPayoffOpen');
  const currentMonth = monthUtils.currentMonth();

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
  });
  const hasTerms =
    account.interest_rate != null && account.minimum_payment != null;
  const value = !hasTerms
    ? 'Add terms'
    : base?.payoffMonth
      ? monthUtils.format(base.payoffMonth, 'MMM yyyy')
      : 'Never';

  return (
    <Button
      variant="bare"
      aria-expanded={isOpen}
      aria-label={`Payoff ${value}, ${isOpen ? 'hide' : 'show'} details`}
      onPress={() => setIsOpen(!isOpen)}
      style={{
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        textAlign: 'left',
        padding: '0 6px',
        marginLeft: -6,
        color: theme.pageText,
      }}
    >
      <View style={{ alignItems: 'flex-start' }}>
        <Text
          style={{
            fontSize: 16,
            fontWeight: 500,
            fontVariantCaps: 'all-small-caps',
            letterSpacing: '0.06em',
            lineHeight: 1,
            color: theme.pageTextLight,
          }}
        >
          Payoff
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text
            data-testid="account-payoff"
            style={{ fontSize: 22, fontWeight: 500 }}
          >
            {value}
          </Text>
          {/* Down to open the panel below, up to close it */}
          {isOpen ? (
            <SvgCheveronUp
              width={14}
              height={14}
              style={{ flexShrink: 0, color: theme.pageTextLight }}
            />
          ) : (
            <SvgCheveronDown
              width={14}
              height={14}
              style={{ flexShrink: 0, color: theme.pageTextLight }}
            />
          )}
        </View>
      </View>
    </Button>
  );
}
