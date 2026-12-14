import {
  SvgReports,
  SvgShield,
  SvgTag,
  SvgTuning,
  SvgUserGroup,
  SvgWallet,
} from '@actual-app/components/icons/v1';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { NavRow } from './NavRow';

export function PrimaryNav() {
  return (
    <View
      style={{
        flexShrink: 0,
        // The last NavRow's 1px bottom margin makes up the rest, so the gap
        // above the accounts divider matches the gap below the header.
        padding: `${spacing.xs}px ${spacing.sm}px ${spacing.xs - 1}px`,
      }}
    >
      <NavRow title="Budget" Icon={SvgWallet} to="/budget" />
      <NavRow title="Reports" Icon={SvgReports} to="/reports" />
      <NavRow title="Payees" Icon={SvgUserGroup} to="/payees" />
      <NavRow title="Rules" Icon={SvgTuning} to="/rules" />
      <NavRow title="Tags" Icon={SvgTag} to="/tags" />
      <NavRow title="Insurance" Icon={SvgShield} to="/insurance" />
    </View>
  );
}
