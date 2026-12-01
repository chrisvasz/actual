import type { AccountEntity } from '@actual-app/core/types/models';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_RETURN,
  fiAccountOf,
  formatSpan,
  isInvestedByDefault,
  projectFi,
  weightedByBalance,
  withOverrides,
  yearlyMatchOf,
} from './financialIndependence';
import type { FiAccount } from './financialIndependence';

const pooled: FiAccount = {
  balance: 41_200_000,
  monthlyDeposit: 300_000,
  annualReturn: 6,
  withdrawalRate: 4,
  afterTax: 1,
  feeRate: 0,
};

const base = {
  accounts: [pooled],
  yearlySpending: 5_880_000,
  currentMonth: '2026-11',
};

const half = {
  ...pooled,
  balance: pooled.balance / 2,
  monthlyDeposit: pooled.monthlyDeposit / 2,
};

describe('projectFi', () => {
  it('divides yearly spending by the withdrawal rate', () => {
    expect(projectFi(base).fiNumber).toBe(147_000_000);
    expect(
      projectFi({ ...base, accounts: [{ ...pooled, withdrawalRate: 3 }] })
        .fiNumber,
    ).toBe(196_000_000);
  });

  it('finds the first month the withdrawals cover the spending', () => {
    const fi = projectFi(base);
    expect(fi.months).toBe(146);
    expect(fi.month).toBe('2039-01');
    expect(fi.path[fi.months! - 1]).toBeLessThan(fi.fiNumber);
    expect(fi.path[fi.months!]).toBeGreaterThanOrEqual(fi.fiNumber);
  });

  it('gives the same date for one account split in two', () => {
    expect(projectFi({ ...base, accounts: [half, half] }).months).toBe(146);
  });

  it('grows each account at its own return', () => {
    const apart = projectFi({
      ...base,
      accounts: [
        { ...half, annualReturn: 2 },
        { ...half, annualReturn: 10 },
      ],
    });
    // 2% and 10% apart compound to more than both at 6%
    expect(apart.months!).toBeLessThan(146);
  });

  it('needs more invested when withdrawals are taxed', () => {
    const taxed = projectFi({
      ...base,
      accounts: [{ ...pooled, afterTax: 0.8 }],
    });
    expect(taxed.fiNumber).toBe(183_750_000);
    expect(taxed.effectiveRate).toBeCloseTo(3.2);
    expect(taxed.months!).toBeGreaterThan(146);
  });

  it('runs the path a fifth past the FI month', () => {
    const fi = projectFi(base);
    expect(fi.path).toHaveLength(Math.ceil(146 * 1.2) + 1);
    expect(fi.path[0]).toBe(pooled.balance);
  });

  it('runs the path at least as far as asked', () => {
    expect(projectFi({ ...base, minMonths: 400 }).path).toHaveLength(401);
  });

  it('is reached now when the balance already covers it', () => {
    const fi = projectFi({
      ...base,
      accounts: [{ ...pooled, balance: 200_000_000 }],
    });
    expect(fi.months).toBe(0);
    expect(fi.month).toBe('2026-11');
  });

  it('finds months past the chart without growing the path', () => {
    // $1,058,000 short at $1,000 a month with no growth
    const far = projectFi({
      ...base,
      accounts: [{ ...pooled, annualReturn: 0, monthlyDeposit: 100_000 }],
    });
    expect(far.months).toBe(1058);
    expect(far.path.length).toBeLessThanOrEqual(601);
  });

  it('never gets there without saving or growth', () => {
    const fi = projectFi({
      ...base,
      accounts: [{ ...pooled, annualReturn: 0, monthlyDeposit: 0 }],
    });
    expect(fi.months).toBeNull();
    expect(fi.month).toBeNull();
    expect(fi.path).toHaveLength(601);
  });

  it('never gets there without accounts', () => {
    const fi = projectFi({ ...base, accounts: [] });
    expect(fi.months).toBeNull();
    expect(fi.fiNumber).toBe(0);
  });
});

describe('fiAccountOf', () => {
  it("reads the account's Projected settings", () => {
    const account = {
      kind: '401k',
      planned_contribution: 2_400_000,
      contribution_limit: 2_350_000,
      expected_return: 7,
      withdrawal_rate: 3.5,
      roth_share: 25,
      withdrawal_tax_rate: 20,
    } as AccountEntity;
    expect(fiAccountOf(account, 100)).toEqual({
      balance: 100,
      monthlyDeposit: 200_000,
      annualReturn: 7,
      withdrawalRate: 3.5,
      afterTax: 0.85,
      feeRate: 0,
    });
  });

  it('falls back to defaults for what it leaves unset', () => {
    const account = {
      kind: 'investment',
      planned_contribution: null,
      contribution_limit: null,
      expected_return: null,
      withdrawal_rate: null,
      roth_share: null,
      withdrawal_tax_rate: null,
    } as AccountEntity;
    expect(fiAccountOf(account, 0)).toEqual({
      balance: 0,
      monthlyDeposit: 0,
      annualReturn: DEFAULT_RETURN,
      withdrawalRate: 4,
      afterTax: 1,
      feeRate: 0,
    });
  });
});

describe('employer match', () => {
  const k401 = {
    id: 'k',
    kind: '401k',
    contribution_payee: 'payroll',
    match_payee: 'employer',
    employer_match: null,
  } as AccountEntity;
  const deposits = [
    { account: 'k', payee: 'payroll', amount: 2_000_000 },
    { account: 'k', payee: 'employer', amount: 500_000 },
    { account: 'k', payee: 'true-up', amount: 100_000 },
    { account: 'other', payee: 'employer', amount: 900_000 },
  ];

  it("counts the match payee's deposits over the last 12 months", () => {
    expect(yearlyMatchOf(k401, deposits)).toBe(500_000);
  });

  it('uses the set match over the deposits', () => {
    expect(yearlyMatchOf({ ...k401, employer_match: 450_000 }, deposits)).toBe(
      450_000,
    );
  });

  it("can't tell the match apart without a match payee", () => {
    expect(yearlyMatchOf({ ...k401, match_payee: null }, deposits)).toBe(0);
  });

  it('is 0 for accounts other than a 401(k)', () => {
    expect(yearlyMatchOf({ ...k401, kind: 'hsa' }, deposits)).toBe(0);
  });

  it('goes in on top of the contribution', () => {
    const account = {
      ...k401,
      planned_contribution: 2_400_000,
      expected_return: null,
      withdrawal_rate: null,
      roth_share: null,
      withdrawal_tax_rate: null,
    } as AccountEntity;
    expect(fiAccountOf(account, 0, 600_000).monthlyDeposit).toBe(250_000);
  });
});

describe('fees', () => {
  it('are kept apart from the return', () => {
    const account = { kind: '401k', expected_return: 6 } as AccountEntity;
    expect(fiAccountOf(account, 0, 0, 0.25)).toMatchObject({
      annualReturn: 6,
      feeRate: 0.25,
    });
  });

  it('still come off a typed return', () => {
    const withFees = { ...pooled, feeRate: 1 };
    const [overridden] = withOverrides([withFees], { annualReturn: 6 });
    const net = projectFi({ ...base, accounts: [overridden] });
    const gross = projectFi({
      ...base,
      accounts: [{ ...overridden, feeRate: 0 }],
    });
    expect(net.path[12]).toBeLessThan(gross.path[12]);
  });
});

describe('withOverrides', () => {
  const a = { ...pooled, monthlyDeposit: 100_000 };
  const b = { ...pooled, monthlyDeposit: 300_000, annualReturn: 8 };

  it('splits a typed saving the way the deposits are', () => {
    const [x, y] = withOverrides([a, b], { monthlySaving: 200_000 });
    expect(x.monthlyDeposit).toBe(50_000);
    expect(y.monthlyDeposit).toBe(150_000);
  });

  it('splits it evenly when nothing is planned', () => {
    const none = { ...pooled, monthlyDeposit: 0 };
    const [x, y] = withOverrides([none, none], { monthlySaving: 200_000 });
    expect(x.monthlyDeposit).toBe(100_000);
    expect(y.monthlyDeposit).toBe(100_000);
  });

  it('sets a typed return and rate on every account', () => {
    const tried = withOverrides([a, b], { annualReturn: 3, withdrawalRate: 5 });
    expect(tried.map(t => [t.annualReturn, t.withdrawalRate])).toEqual([
      [3, 5],
      [3, 5],
    ]);
  });

  it("keeps each account's own without overrides", () => {
    expect(withOverrides([a, b], {})).toEqual([a, b]);
  });
});

describe('weightedByBalance', () => {
  it('weights each value by balance', () => {
    expect(
      weightedByBalance(
        [
          { ...pooled, balance: 30_000_000, annualReturn: 7 },
          { ...pooled, balance: 10_000_000, annualReturn: 3 },
        ],
        a => a.annualReturn,
      ),
    ).toBe(6);
  });

  it('weights evenly without a balance', () => {
    expect(
      weightedByBalance(
        [
          { ...pooled, balance: 0, annualReturn: 7 },
          { ...pooled, balance: 0, annualReturn: 3 },
        ],
        a => a.annualReturn,
      ),
    ).toBe(5);
  });

  it('is null without accounts', () => {
    expect(weightedByBalance([], a => a.annualReturn)).toBeNull();
  });
});

describe('formatSpan', () => {
  it('reads as years and months', () => {
    expect(formatSpan(148)).toBe('12 yrs 4 mo');
    expect(formatSpan(12)).toBe('1 yr');
    expect(formatSpan(5)).toBe('5 mo');
    expect(formatSpan(0)).toBe('0 mo');
  });
});

describe('isInvestedByDefault', () => {
  it('counts the kinds with Projected settings', () => {
    expect(isInvestedByDefault({ kind: '401k' } as AccountEntity)).toBe(true);
    expect(isInvestedByDefault({ kind: 'investment' } as AccountEntity)).toBe(
      true,
    );
  });

  it('leaves out an HSA, which has no Projected settings to plan with', () => {
    expect(isInvestedByDefault({ kind: 'hsa' } as AccountEntity)).toBe(false);
  });

  it('leaves out loans and plain accounts', () => {
    expect(isInvestedByDefault({ kind: 'mortgage' } as AccountEntity)).toBe(
      false,
    );
    expect(isInvestedByDefault({ kind: null } as AccountEntity)).toBe(false);
  });
});
