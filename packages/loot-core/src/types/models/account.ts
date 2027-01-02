import type { AccountGroupEntity } from './account-group';
import type { PayeeEntity } from './payee';

/**
 * What kind of account it is, which picks the panel its page shows. A
 * standard account has none.
 */
export type AccountKind = 'loan' | 'mortgage' | '401k' | 'hsa' | 'investment';

/**
 * How much of what's owed on a loan was principal at the end of a month, the
 * rest being unpaid interest
 */
export type LoanPrincipal = {
  /** `yyyy-MM` */
  month: string;
  /** In integer cents */
  amount: number;
};

export type AccountEntity = {
  id: string;
  name: string;
  offbudget: 0 | 1;
  closed: 0 | 1;
  sort_order: number;
  last_reconciled: string | null;
  tombstone: 0 | 1;
  account_group_id: AccountGroupEntity['id'] | null;
  /** Null for a standard account */
  kind: AccountKind | null;
  /** Annual interest rate as a percentage, like 6.25; null when not set */
  interest_rate: number | null;
  /** Required monthly payment in integer cents; null when not set */
  minimum_payment: number | null;
  /**
   * How much of what's owed on a loan was principal each time its unpaid
   * interest was entered, oldest first; null when it never was, and it's all
   * principal
   */
  loan_principal: LoanPrincipal[] | null;
  /** Yearly limit on contributions to a 401(k) or HSA, in integer cents; null when not set */
  contribution_limit: number | null;
  /**
   * The payee whose deposits count toward a 401(k)'s limit, like an
   * employer's payroll; null counts every deposit
   */
  contribution_payee: PayeeEntity['id'] | null;
  /**
   * The yearly return a 401(k) or HSA is projected to grow at, after
   * inflation, as a percentage like 6; null when not set
   */
  expected_return: number | null;
  /** The year a 401(k) or HSA is projected to, like 2055; null when not set */
  target_year: number | null;
  /**
   * What's planned to go into a 401(k) or HSA each year, in integer cents;
   * null falls back to the contribution limit
   */
  planned_contribution: number | null;
  /**
   * The yearly share of the projected balance planned to be drawn in
   * retirement, as a percentage like 4; null falls back to the 4% rule
   */
  withdrawal_rate: number | null;
  /**
   * How much of a 401(k) is Roth money, whose withdrawals are tax-free, as a
   * percentage like 39; null when none is
   */
  roth_share: number | null;
  /**
   * The share of withdrawals from a 401(k)'s traditional money expected
   * to go to income tax, as a percentage like 15; null when not set
   */
  withdrawal_tax_rate: number | null;
  /**
   * What an employer is expected to put into a 401(k) each year, in integer
   * cents; null follows the match deposited over the last 12 months
   */
  employer_match: number | null;
  /**
   * The payee a 401(k)'s employer match is deposited from; null when it's
   * not set, leaving no match to find
   */
  match_payee: PayeeEntity['id'] | null;
  /** The payee an account's fees are charged under; null when not set */
  fee_payee: PayeeEntity['id'] | null;
  /**
   * The yearly fee rate a projection takes off the return, as a percentage
   * like 0.25; null follows the fees charged over the last 12 months
   */
  fee_rate: number | null;
};
