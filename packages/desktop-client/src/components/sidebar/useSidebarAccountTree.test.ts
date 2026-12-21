import { generateAccount } from '@actual-app/core/mocks';
import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';
import { describe, expect, it } from 'vitest';

import {
  buildAccountSide,
  getEffectiveGroupId,
  getEmptyGroupIds,
  sortAccountsLikeSidebar,
} from './useSidebarAccountTree';

function makeAccount(
  name: string,
  overrides: Partial<AccountEntity> = {},
): AccountEntity {
  return { ...generateAccount(name), ...overrides };
}

function makeGroup(id: string, name: string): AccountGroupEntity {
  return { id, name, sort_order: 0 };
}

describe('getEffectiveGroupId', () => {
  it('returns the group id only when the group is live', () => {
    const liveGroupIds = new Set(['g1']);
    expect(
      getEffectiveGroupId(
        makeAccount('A', { account_group_id: 'g1' }),
        liveGroupIds,
      ),
    ).toBe('g1');
    expect(
      getEffectiveGroupId(
        makeAccount('B', { account_group_id: 'deleted' }),
        liveGroupIds,
      ),
    ).toBeNull();
    expect(
      getEffectiveGroupId(
        makeAccount('C', { account_group_id: null }),
        liveGroupIds,
      ),
    ).toBeNull();
  });
});

describe('buildAccountSide', () => {
  it('buckets ungrouped and dangling-ref accounts first, then groups in order', () => {
    const groups = [makeGroup('g1', 'Savings'), makeGroup('g2', 'Cards')];
    const accounts = [
      makeAccount('Loose'),
      makeAccount('Dangling', { account_group_id: 'deleted' }),
      makeAccount('Saver', { account_group_id: 'g1' }),
      makeAccount('Amex', { account_group_id: 'g2' }),
    ];

    const side = buildAccountSide(accounts, groups);

    expect(side.buckets.map(bucket => bucket.group?.id ?? null)).toEqual([
      null,
      'g1',
      'g2',
    ]);
    expect(side.buckets[0].accounts.map(account => account.name)).toEqual([
      'Loose',
      'Dangling',
    ]);
  });

  it('omits empty buckets', () => {
    const groups = [makeGroup('g1', 'Savings'), makeGroup('g2', 'Empty')];
    const side = buildAccountSide(
      [
        makeAccount('Fine', { account_group_id: 'g1' }),
        makeAccount('Also fine', { account_group_id: 'g1' }),
      ],
      groups,
    );

    expect(side.buckets.map(bucket => bucket.group?.id)).toEqual(['g1']);
  });

  it('keeps empty groups on a side that has accounts', () => {
    const groups = [makeGroup('g1', 'Savings'), makeGroup('g2', 'Empty')];
    const emptyGroupIds = new Set(['g2']);

    expect(
      buildAccountSide(
        [makeAccount('Fine', { account_group_id: 'g1' })],
        groups,
        emptyGroupIds,
      ).buckets.map(bucket => bucket.group?.id),
    ).toEqual(['g1', 'g2']);
    expect(buildAccountSide([], groups, emptyGroupIds).buckets).toEqual([]);
  });
});

describe('getEmptyGroupIds', () => {
  it('lists groups no open account belongs to', () => {
    const groups = [
      makeGroup('g1', 'On'),
      makeGroup('g2', 'Off'),
      makeGroup('g3', 'Empty'),
    ];
    expect([
      ...getEmptyGroupIds(groups, [
        makeAccount('A', { account_group_id: 'g1' }),
        makeAccount('B', { offbudget: 1, account_group_id: 'g2' }),
        makeAccount('Loose'),
      ]),
    ]).toEqual(['g3']);
  });
});

describe('sortAccountsLikeSidebar', () => {
  it('lists on-budget, then off-budget, then closed, by group', () => {
    const groupA = makeGroup('a', 'A');
    const groupB = makeGroup('b', 'B');
    const accounts = [
      makeAccount('On B', { account_group_id: 'b' }),
      makeAccount('Off A', { offbudget: 1, account_group_id: 'a' }),
      makeAccount('Closed', { closed: 1 }),
      makeAccount('On A', { account_group_id: 'a' }),
      makeAccount('Off ungrouped', { offbudget: 1 }),
      makeAccount('On ungrouped'),
    ];

    expect(
      sortAccountsLikeSidebar(accounts, [groupA, groupB]).map(
        account => account.name,
      ),
    ).toEqual([
      'On ungrouped',
      'On A',
      'On B',
      'Off ungrouped',
      'Off A',
      'Closed',
    ]);
  });
});
