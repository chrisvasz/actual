import { aqlQuery } from '#server/aql';
import * as db from '#server/db';

import {
  cashOutflowSumsQuery,
  contributionsFilter,
  contributionsQuery,
  flowSumsQuery,
  paycheckSumsQuery,
  taxSumsQuery,
} from './reportQueries';

beforeEach(global.emptyDatabase());

type Sum = {
  category: string | null;
  payee: string | null;
  month: string;
  amount: number;
};

function sums(taxPayees: string[] = []): Sum[] {
  return aqlQuery(flowSumsQuery('2026-01', '2026-02', taxPayees)).data as Sum[];
}

function setUpBudget() {
  db.insertAccount({ id: 'checking', name: 'Checking', offbudget: 0 });
  db.insertAccount({ id: 'savings', name: 'Savings', offbudget: 0 });
  db.insertAccount({ id: 'payroll', name: 'Payroll', offbudget: 1 });
  db.insertAccount({ id: 'mortgage', name: 'Mortgage', offbudget: 1 });
  db.insertPayee({ id: 'to-savings', name: '', transfer_acct: 'savings' });
  db.insertPayee({ id: 'to-payroll', name: '', transfer_acct: 'payroll' });
  db.insertPayee({ id: 'to-mortgage', name: '', transfer_acct: 'mortgage' });
  db.insertPayee({ id: 'store', name: 'Store' });
  db.insertPayee({ id: 'irs', name: 'IRS' });
  db.insertPayee({ id: 'employer', name: 'Employer' });
  db.insertCategoryGroup({ id: 'bills', name: 'Bills', is_income: 0 });
  db.insertCategory({ id: 'rent', name: 'Rent', cat_group: 'bills' });
}

describe('flowSumsQuery', () => {
  it('sums categorized money and uncategorized money going out by payee', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-05',
      amount: -2000,
      category: 'rent',
      payee: 'store',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-06',
      amount: -300,
      payee: 'store',
    });

    expect(sums()).toEqual(
      expect.arrayContaining([
        { category: 'rent', payee: 'store', month: '2026-01', amount: -2000 },
        { category: null, payee: 'store', month: '2026-01', amount: -300 },
      ]),
    );
  });

  it('leaves out uncategorized money coming in, like net pay from Payroll', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-15',
      amount: 5000,
      payee: 'to-payroll',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-16',
      amount: 250,
      payee: 'store',
    });

    expect(sums()).toEqual([]);
  });

  it('leaves out uncategorized transfers between on-budget accounts', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-15',
      amount: -1000,
      payee: 'to-savings',
    });

    expect(sums()).toEqual([]);
  });

  it('leaves out tax payees and transfers with off-budget accounts', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-10',
      amount: -900,
      category: 'rent',
      payee: 'irs',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-15',
      amount: 5000,
      category: 'rent',
      payee: 'to-payroll',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-18',
      amount: -1500,
      category: 'rent',
      payee: 'to-mortgage',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-18',
      amount: -700,
      payee: 'to-mortgage',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-19',
      amount: -40,
      category: 'rent',
      payee: 'to-savings',
    });

    // A categorized transfer between on-budget accounts still counts
    expect(sums(['irs'])).toEqual([
      { category: 'rent', payee: 'to-savings', month: '2026-01', amount: -40 },
    ]);
  });

  it('leaves out starting balances and off-budget accounts', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-01',
      amount: 2000000,
      category: 'rent',
      starting_balance_flag: true,
    });
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: -800,
      category: 'rent',
    });

    expect(sums()).toEqual([]);
  });
});

describe('taxSumsQuery', () => {
  it('sums the tax payees in any account, net of refunds', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: -1200,
      payee: 'irs',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-20',
      amount: 200,
      category: 'rent',
      payee: 'irs',
    });

    expect(taxSumsQuery('2026-01', '2026-01', [])).toBeNull();
    expect(aqlQuery(taxSumsQuery('2026-01', '2026-01', ['irs'])!).data).toEqual(
      [{ month: '2026-01', amount: -1000 }],
    );
  });
});

describe('paycheckSumsQuery', () => {
  it('sums each direction by payee, leaving out taxes and transfers', () => {
    setUpBudget();
    db.insertPayee({ id: 'to-checking', name: '', transfer_acct: 'checking' });
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: 8000,
      payee: 'employer',
    });
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: -300,
      payee: 'employer',
    });
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: -1500,
      payee: 'irs',
    });
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: -6200,
      payee: 'to-checking',
    });

    function paycheck(direction: 'in' | 'out') {
      return aqlQuery(
        paycheckSumsQuery(
          '2026-01',
          '2026-01',
          ['payroll'],
          ['irs'],
          direction,
        )!,
      ).data;
    }
    expect(paycheck('in')).toEqual([
      { payee: 'employer', month: '2026-01', amount: 8000 },
    ]);
    expect(paycheck('out')).toEqual([
      { payee: 'employer', month: '2026-01', amount: -300 },
    ]);
    expect(paycheckSumsQuery('2026-01', '2026-01', [], [], 'in')).toBeNull();
  });
});

describe('cashOutflowSumsQuery', () => {
  it('sums on-budget taxes and payments to debt accounts by payee', () => {
    setUpBudget();
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-10',
      amount: -900,
      category: 'rent',
      payee: 'irs',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-18',
      amount: -1500,
      payee: 'to-mortgage',
    });
    // Off-budget taxes, like withholding, and other transfers stay out
    db.insertTransaction({
      account: 'payroll',
      date: '2026-01-15',
      amount: -1200,
      payee: 'irs',
    });
    db.insertTransaction({
      account: 'checking',
      date: '2026-01-19',
      amount: -40,
      payee: 'to-payroll',
    });

    expect(cashOutflowSumsQuery('2026-01', '2026-01', [], [])).toBeNull();
    expect(
      aqlQuery(
        cashOutflowSumsQuery('2026-01', '2026-01', ['irs'], ['mortgage'])!,
      ).data,
    ).toEqual(
      expect.arrayContaining([
        { payee: 'irs', month: '2026-01', amount: -900 },
        { payee: 'to-mortgage', month: '2026-01', amount: -1500 },
      ]),
    );
    expect(
      aqlQuery(
        cashOutflowSumsQuery('2026-01', '2026-01', ['irs'], ['mortgage'])!,
      ).data,
    ).toHaveLength(2);
  });
});

describe('contributionsQuery', () => {
  function contributed(
    account: Parameters<typeof contributionsQuery>[0],
    marketPayee: string | null = null,
  ) {
    const { data } = aqlQuery(
      contributionsQuery(account, '2026-01-01', '2026-12-31', marketPayee),
    );
    return (data as Array<{ amount: number | null }>)[0]?.amount ?? 0;
  }

  function setUp401k() {
    db.insertAccount({ id: 'k', name: '401(k)', offbudget: 1 });
    db.insertPayee({ id: 'payroll', name: 'Payroll' });
    db.insertPayee({ id: 'match', name: 'Employer match' });
    db.insertPayee({ id: 'market', name: 'Market change' });
    const deposit = (amount: number, payee: string | null, extra = {}) =>
      db.insertTransaction({
        account: 'k',
        date: '2026-03-01',
        amount,
        payee,
        ...extra,
      });
    deposit(1000, 'payroll');
    deposit(500, 'match');
    deposit(300, 'market');
    // A reconciliation adjustment has no payee
    deposit(200, null);
    deposit(-50, 'market');
    deposit(9000, null, { starting_balance_flag: true });
  }

  it('counts only the contribution payer when one is set', () => {
    setUp401k();
    const account = {
      id: 'k',
      kind: '401k' as const,
      contribution_payee: 'payroll',
      match_payee: 'match',
    };
    expect(contributed(account, 'market')).toBe(1000);
  });

  it('leaves out the match and market changes without a payer', () => {
    setUp401k();
    const account = {
      id: 'k',
      kind: '401k' as const,
      contribution_payee: null,
      match_payee: 'match',
    };
    // Payroll and the reconciliation adjustment
    expect(contributed(account, 'market')).toBe(1200);
  });

  it("counts an HSA's deposits but its market changes", () => {
    setUp401k();
    const account = {
      id: 'k',
      kind: 'hsa' as const,
      contribution_payee: null,
      // Ignored outside a 401(k)
      match_payee: 'match',
    };
    expect(contributed(account, 'market')).toBe(1700);
    expect(contributed(account)).toBe(2000);
  });
});

describe('contributionsFilter', () => {
  it('adds no condition with nothing to leave out', () => {
    expect(
      contributionsFilter(
        { kind: 'hsa', contribution_payee: null, match_payee: null },
        null,
      ),
    ).toEqual({});
  });
});
