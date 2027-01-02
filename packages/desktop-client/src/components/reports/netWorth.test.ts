import type {
  AccountEntity,
  AccountGroupEntity,
} from '@actual-app/core/types/models';

import {
  balanceChange,
  computeNetWorth,
  netWorthChange,
  startingBalance,
  UNGROUPED_OFF_BUDGET_ID,
  UNGROUPED_ON_BUDGET_ID,
} from './netWorth';

function account(
  id: string,
  groupId: string | null = null,
  extra: Partial<AccountEntity> = {},
): AccountEntity {
  return {
    id,
    name: id,
    offbudget: 0,
    closed: 0,
    sort_order: 0,
    last_reconciled: null,
    tombstone: 0,
    account_group_id: groupId,
    kind: null,
    interest_rate: null,
    minimum_payment: null,
    loan_principal: null,
    loan_principal_month: null,
    contribution_limit: null,
    contribution_payee: null,
    expected_return: null,
    target_year: null,
    planned_contribution: null,
    withdrawal_rate: null,
    roth_share: null,
    withdrawal_tax_rate: null,
    employer_match: null,
    match_payee: null,
    fee_payee: null,
    fee_rate: null,
    ...extra,
  };
}

const groups: AccountGroupEntity[] = [
  { id: 'cash', name: 'Cash', sort_order: 1 },
  { id: 'debt', name: 'Loans', sort_order: 2 },
];

describe('computeNetWorth', () => {
  it('accumulates month-end balances and measures change from before the range', () => {
    const data = computeNetWorth({
      months: ['2026-02', '2026-03'],
      sums: [
        { account: 'checking', month: '2026-01', amount: 1000 },
        { account: 'checking', month: '2026-02', amount: 100 },
        { account: 'checking', month: '2026-03', amount: 400 },
        { account: 'loan', month: '2026-01', amount: -2000 },
        { account: 'loan', month: '2026-03', amount: 500 },
      ],
      accounts: [account('checking', 'cash'), account('loan', 'debt')],
      groups,
    });

    expect(data.baselineMonth).toBe('2026-01');
    expect(data.total.history).toEqual([-900, 0]);
    expect(data.total.balance).toBe(0);
    // Net worth started below zero
    expect(data.total.change).toBeNull();

    const [cash, loans] = data.groups;
    expect(cash).toMatchObject({
      id: 'cash',
      history: [1100, 1500],
      balance: 1500,
      changeAmount: 500,
    });
    expect(loans).toMatchObject({
      id: 'debt',
      balance: -1500,
      changeAmount: 500,
    });
  });

  it('measures from the first month when nothing predates the range', () => {
    const data = computeNetWorth({
      months: ['2026-01', '2026-02'],
      sums: [
        { account: 'checking', month: '2026-01', amount: 1000 },
        { account: 'checking', month: '2026-02', amount: 500 },
      ],
      accounts: [account('checking', 'cash')],
      groups,
    });

    expect(data.baselineMonth).toBe('2026-01');
    expect(data.total.change).toBe(0.5);
    expect(data.groups[0].changeAmount).toBe(500);
  });

  it('splits accounts without a known group by budget side and hides empty ones', () => {
    const data = computeNetWorth({
      months: ['2026-01'],
      sums: [
        { account: 'a', month: '2026-01', amount: 10 },
        { account: 'b', month: '2026-01', amount: 20 },
        { account: 'c', month: '2026-01', amount: 5 },
        { account: 'deleted', month: '2026-01', amount: 999 },
      ],
      accounts: [
        account('a'),
        account('b', 'missing-group'),
        account('c', null, { offbudget: 1 }),
        account('empty', 'cash'),
      ],
      groups,
    });

    expect(
      data.groups.map(group => [group.id, group.name, group.balance]),
    ).toEqual([
      [UNGROUPED_ON_BUDGET_ID, 'Cash', 30],
      [UNGROUPED_OFF_BUDGET_ID, 'Off budget', 5],
    ]);
    expect(data.total.balance).toBe(35);
  });

  it('keeps closed accounts for the months they had a balance', () => {
    const data = computeNetWorth({
      months: ['2026-01', '2026-02'],
      sums: [
        { account: 'old', month: '2025-12', amount: 300 },
        { account: 'old', month: '2026-02', amount: -300 },
      ],
      accounts: [account('old', 'cash', { closed: 1 })],
      groups,
    });

    expect(data.total.history).toEqual([300, 0]);
    expect(data.groups[0].changeAmount).toBe(-300);
  });

  it('sorts assets largest first, then debts largest first', () => {
    const data = computeNetWorth({
      months: ['2026-01'],
      sums: [
        { account: 'small', month: '2026-01', amount: 10 },
        { account: 'big', month: '2026-01', amount: 100 },
        { account: 'card', month: '2026-01', amount: -5 },
        { account: 'mortgage', month: '2026-01', amount: -500 },
      ],
      accounts: [
        account('small', 'g1'),
        account('big', 'g2'),
        account('card', 'g3'),
        account('mortgage', 'g4'),
      ],
      groups: ['g1', 'g2', 'g3', 'g4'].map((id, i) => ({
        id,
        name: id,
        sort_order: i,
      })),
    });

    expect(data.groups.map(group => group.id)).toEqual([
      'g2',
      'g1',
      'g4',
      'g3',
    ]);
  });
  it('leaves excluded sums out of the range but keeps them in the baseline', () => {
    const data = computeNetWorth({
      months: ['2026-02', '2026-03'],
      sums: [
        { account: '401k', month: '2026-01', amount: 10000 },
        { account: '401k', month: '2026-02', amount: 1500 },
        { account: '401k', month: '2026-03', amount: -200 },
      ],
      // Market changes: one before the range, two in it
      excludedSums: [
        { account: '401k', month: '2026-01', amount: 3000 },
        { account: '401k', month: '2026-02', amount: 1000 },
        { account: '401k', month: '2026-03', amount: -700 },
      ],
      accounts: [account('401k', 'cash')],
      groups,
    });

    // 10000 to start, then only the 500 contributed each month
    expect(data.total.history).toEqual([10500, 11000]);
    expect(data.total.changeAmount).toBe(1000);
    expect(data.total.change).toBe(0.1);
  });
});

describe('balanceChange', () => {
  it('measures growth by size, so shrinking debt is negative', () => {
    expect(balanceChange(100, 110)).toBeCloseTo(0.1);
    expect(balanceChange(-200, -150)).toBeCloseTo(-0.25);
    expect(balanceChange(-200, 0)).toBe(-1);
  });

  it('is null from zero or across zero', () => {
    expect(balanceChange(0, 100)).toBeNull();
    expect(balanceChange(100, -50)).toBeNull();
  });
});

describe('netWorthChange', () => {
  it('measures growth from a positive start, even into debt', () => {
    expect(netWorthChange(100, 110)).toBeCloseTo(0.1);
    expect(netWorthChange(100, -50)).toBeCloseTo(-1.5);
  });

  it('is null from zero or below', () => {
    expect(netWorthChange(0, 100)).toBeNull();
    expect(netWorthChange(-100, 50)).toBeNull();
  });
});

describe('startingBalance', () => {
  it('is the previous month-end, or the baseline for the first month', () => {
    const { total } = computeNetWorth({
      months: ['2026-02', '2026-03'],
      sums: [
        { account: 'checking', month: '2026-01', amount: 1000 },
        { account: 'checking', month: '2026-02', amount: 100 },
        { account: 'checking', month: '2026-03', amount: 400 },
      ],
      accounts: [account('checking', 'cash')],
      groups,
    });

    expect(startingBalance(total, 0)).toBe(1000);
    expect(startingBalance(total, 1)).toBe(1100);
  });
});
