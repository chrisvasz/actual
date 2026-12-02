import type { AccountEntity } from '@actual-app/core/types/models';

import { useLiveRead } from './useLiveRead';

const NO_ACCOUNTS: AccountEntity[] = [];

/**
 * Every account, open and closed, by `sort_order` alone. That is not the
 * sidebar's order, which groups accounts by budget side and account group: to
 * show accounts as a list, use `useSidebarOrderedAccounts` instead.
 */
export function useAccounts(): AccountEntity[] {
  return useLiveRead('accounts-get').data ?? NO_ACCOUNTS;
}
