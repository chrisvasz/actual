import type {
  AccountGroupEntity,
  RuleConditionEntity,
} from '@actual-app/core/types/models';

export type AccountGroupSide = 'on' | 'off';

/** The register of one group's accounts on one side of the budget */
export function accountGroupPath(
  groupId: AccountGroupEntity['id'],
  side: AccountGroupSide,
) {
  return `/accounts/group/${groupId}/${side}`;
}

export function parseAccountGroupSide(
  side: string | undefined,
): AccountGroupSide | null {
  return side === 'on' || side === 'off' ? side : null;
}

/**
 * The filters a group's register opens with: the group, and the side of the
 * budget its sidebar row sits under, so the list matches that row's balance.
 */
export function accountGroupConditions(
  groupId: AccountGroupEntity['id'],
  side: AccountGroupSide,
): RuleConditionEntity[] {
  return [
    { field: 'account_group', op: 'is', value: groupId, type: 'id' },
    {
      field: 'account',
      op: side === 'on' ? 'onBudget' : 'offBudget',
      value: '',
      type: 'id',
    },
  ];
}

/** Whether `conditions` still hold both of a group register's filters */
export function hasAccountGroupConditions(
  conditions: ReadonlyArray<Partial<RuleConditionEntity>>,
  groupId: AccountGroupEntity['id'],
  side: AccountGroupSide,
) {
  return accountGroupConditions(groupId, side).every(expected =>
    conditions.some(
      condition =>
        condition.field === expected.field &&
        condition.op === expected.op &&
        (expected.field !== 'account_group' ||
          condition.value === expected.value),
    ),
  );
}
