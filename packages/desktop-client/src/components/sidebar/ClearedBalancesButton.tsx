import { ToggleButton } from 'react-aria-components';

import {
  SvgCheckCircle1,
  SvgCheckCircleHollow,
} from '@actual-app/components/icons/v2';
import { theme } from '@actual-app/components/theme';

import {
  headerIconButtonClass,
  revealOnHoverAttr,
} from './headerIconButtonStyle';
import { useSidebarBalanceMode } from './useSidebarBalanceMode';

// Switches the sidebar balances between cleared-only and all transactions.
export function ClearedBalancesButton() {
  const [balanceMode, setBalanceMode] = useSidebarBalanceMode();
  const isClearedOnly = balanceMode === 'cleared';
  const Icon = isClearedOnly ? SvgCheckCircle1 : SvgCheckCircleHollow;

  return (
    <ToggleButton
      aria-label="Cleared balances only"
      isSelected={isClearedOnly}
      onChange={isSelected => setBalanceMode(isSelected ? 'cleared' : 'all')}
      {...{ [revealOnHoverAttr]: true }}
      className={headerIconButtonClass}
      style={isClearedOnly ? { color: theme.noticeTextLight } : undefined}
    >
      <Icon width={11} height={11} />
    </ToggleButton>
  );
}
