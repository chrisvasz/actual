import { Button } from '@actual-app/components/button';
import { SvgExclamationSolid } from '@actual-app/components/icons/v1';
import { theme } from '@actual-app/components/theme';
import type { AccountEntity } from '@actual-app/core/types/models';

import {
  reconciledThroughDate,
  useUnclearedBeforeReconciliationCount,
} from './unclearedBeforeReconciliation';

type UnclearedBeforeReconciliationChipProps = {
  account: AccountEntity;
  onShow: (throughDate: string) => void;
};

/**
 * Amber text counting the account's uncleared transactions dated before its
 * last reconciliation; pressing it filters the register to them. Hidden when
 * there are none.
 */
export function UnclearedBeforeReconciliationChip({
  account,
  onShow,
}: UnclearedBeforeReconciliationChipProps) {
  const count = useUnclearedBeforeReconciliationCount(account);
  const throughDate = reconciledThroughDate(account);
  if (throughDate == null || count <= 0) {
    return null;
  }

  return (
    <Button
      variant="bare"
      aria-label={`Show ${count} uncleared ${count === 1 ? 'transaction' : 'transactions'} from before the last reconciliation`}
      style={{
        color: theme.warningText,
        whiteSpace: 'nowrap',
        marginLeft: 8,
        gap: 4,
        alignItems: 'baseline',
      }}
      onPress={() => onShow(throughDate)}
    >
      <SvgExclamationSolid
        width={12}
        height={12}
        style={{ flexShrink: 0, alignSelf: 'center' }}
      />
      {count} uncleared before
    </Button>
  );
}
