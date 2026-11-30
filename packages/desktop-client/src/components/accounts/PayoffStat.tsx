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
  asOfMonth,
  computeLoanPayoff,
  owedAtMonthEnds,
} from '#components/reports/loanPayoff';
import { useClearedMonthlySums } from '#components/reports/useClearedMonthlySums';
import { useLocalPref } from '#hooks/useLocalPref';

import { PAYOFF_TAB_REACH } from './payoffTab';
import { useRegisterScroll } from './useRegisterScroll';

type PayoffStatProps = {
  account: AccountEntity;
};

/**
 * A loan's payoff month at its regular payment, beside the account's
 * balances. Clicking it opens or closes the loan payoff panel below; while
 * open it takes the panel's background and border, open at the bottom, and
 * reaches down to meet it like a folder tab. Nothing shows once the loan is
 * paid off.
 */
export function PayoffStat({ account }: PayoffStatProps) {
  const sums = useClearedMonthlySums(account.id).get(account.id) ?? [];
  const [isOpen = false, setIsOpen] = useLocalPref('accounts.loanPayoffOpen');
  const currentMonth = asOfMonth(sums, monthUtils.currentMonth());
  // Once the panel starts scrolling away its top edge is gone, so the tab
  // closes up into a chip rather than opening onto nothing
  const { hidden } = useRegisterScroll();
  const isJoined = isOpen && hidden === 0;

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

  const tabBorder = isOpen ? theme.tableBorder : 'transparent';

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
        // The border is always there, transparent while closed, so opening
        // doesn't shift anything. Each side is set every time: mixing the
        // shorthand with overrides leaves a stray color once they're removed
        borderStyle: 'solid',
        borderWidth: 1,
        borderTopColor: tabBorder,
        borderLeftColor: tabBorder,
        borderRightColor: tabBorder,
        borderBottomColor: isJoined ? theme.tableBackground : tabBorder,
        borderRadius: isJoined ? '6px 6px 0 0' : 6,
        padding: `4px 9px ${PAYOFF_TAB_REACH}px`,
        margin: `-5px 0 -${PAYOFF_TAB_REACH + 1}px -10px`,
        color: theme.pageText,
        // While closed the bare button's own hover background shows
        ...(isOpen && { backgroundColor: theme.tableBackground }),
        // Over the panel's top border while open, so the two join
        position: 'relative',
        zIndex: isJoined ? 1 : 'auto',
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
