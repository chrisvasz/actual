import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';

import { useAccountGroups } from '#hooks/useAccountGroups';
import { useClosedAccounts } from '#hooks/useClosedAccounts';
import { useOffBudgetAccounts } from '#hooks/useOffBudgetAccounts';
import { useOnBudgetAccounts } from '#hooks/useOnBudgetAccounts';

export type GroupBucket = {
  group: AccountGroupEntity | null;
  accounts: AccountEntity[];
};

export type SidebarAccountSide = {
  buckets: GroupBucket[];
};

export type SidebarAccountTree = {
  onBudget: SidebarAccountSide;
  offBudget: SidebarAccountSide;
  closed: AccountEntity[];
};

export function getEffectiveGroupId(
  account: AccountEntity,
  liveGroupIds: ReadonlySet<AccountGroupEntity['id']>,
): AccountGroupEntity['id'] | null {
  return account.account_group_id != null &&
    liveGroupIds.has(account.account_group_id)
    ? account.account_group_id
    : null;
}

/**
 * Buckets one side's accounts: ungrouped first, then each group in group
 * order. Groups with no accounts on this side are left out, except those in
 * `emptyGroupIds`, which show on any side that has accounts so accounts can
 * be dragged into them.
 */
export function buildAccountSide(
  accounts: AccountEntity[],
  groups: readonly AccountGroupEntity[],
  emptyGroupIds: ReadonlySet<AccountGroupEntity['id']> = new Set(),
): SidebarAccountSide {
  const liveGroupIds = new Set(groups.map(group => group.id));
  const buckets: GroupBucket[] = [];

  const ungrouped = accounts.filter(
    account => getEffectiveGroupId(account, liveGroupIds) == null,
  );
  if (ungrouped.length > 0) {
    buckets.push({ group: null, accounts: ungrouped });
  }

  for (const group of groups) {
    const members = accounts.filter(
      account => account.account_group_id === group.id,
    );
    if (
      members.length > 0 ||
      (accounts.length > 0 && emptyGroupIds.has(group.id))
    ) {
      buckets.push({ group, accounts: members });
    }
  }

  return { buckets };
}

/** Groups that no open account belongs to. */
export function getEmptyGroupIds(
  groups: readonly AccountGroupEntity[],
  openAccounts: readonly AccountEntity[],
): Set<AccountGroupEntity['id']> {
  const usedGroupIds = new Set(
    openAccounts.map(account => account.account_group_id),
  );
  return new Set(
    groups.map(group => group.id).filter(id => !usedGroupIds.has(id)),
  );
}

/**
 * Accounts in the order the sidebar lists them: open on-budget, open
 * off-budget, then closed. Each open section has its ungrouped accounts first,
 * then each group's in group order. `groups` must be in group order, as
 * `useAccountGroups` gives them.
 */
export function sortAccountsLikeSidebar(
  accounts: readonly AccountEntity[],
  groups: readonly AccountGroupEntity[],
): AccountEntity[] {
  const openSide = (isOffBudget: boolean) =>
    buildAccountSide(
      accounts.filter(
        account =>
          !account.closed && Boolean(account.offbudget) === isOffBudget,
      ),
      groups,
    ).buckets.flatMap(bucket => bucket.accounts);
  return [
    ...openSide(false),
    ...openSide(true),
    ...accounts.filter(account => account.closed),
  ];
}

export function useSidebarAccountTree(): SidebarAccountTree {
  const groups = useAccountGroups();
  const onBudgetAccounts = useOnBudgetAccounts();
  const offBudgetAccounts = useOffBudgetAccounts();
  const closedAccounts = useClosedAccounts();
  const emptyGroupIds = getEmptyGroupIds(groups, [
    ...onBudgetAccounts,
    ...offBudgetAccounts,
  ]);

  return {
    onBudget: buildAccountSide(onBudgetAccounts, groups, emptyGroupIds),
    offBudget: buildAccountSide(offBudgetAccounts, groups, emptyGroupIds),
    closed: closedAccounts,
  };
}
