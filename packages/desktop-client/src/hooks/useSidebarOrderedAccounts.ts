import type { AccountEntity } from '@actual-app/core/types/models';

import { sortAccountsLikeSidebar } from '#components/sidebar/useSidebarAccountTree';

import { useAccountGroups } from './useAccountGroups';
import { useAccounts } from './useAccounts';

/**
 * Every account, open and closed, in the order the sidebar lists them. Use it
 * for any list of accounts people pick from or read down.
 */
export function useSidebarOrderedAccounts(): AccountEntity[] {
  return sortAccountsLikeSidebar(useAccounts(), useAccountGroups());
}
