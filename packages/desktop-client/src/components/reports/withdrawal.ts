import type { AccountEntity } from '@actual-app/core/types/models';

/** The 4% rule, used until an account has its own withdrawal rate */
export const DEFAULT_WITHDRAWAL_RATE = 4;

export type ProjectedWithdrawal = {
  /** What could come out each year after tax, in integer cents */
  yearly: number;
  /** The share of the balance drawn in the first year, as a percentage */
  withdrawalRate: number;
  /** How much of a 401(k) is Roth money, as a percentage; 0 for others */
  rothShare: number;
  /** How much of the withdrawal is taxed, as a percentage; 0 for others */
  taxedShare: number;
  /** The tax rate on the taxed share, null when there's none or it's unset */
  taxRate: number | null;
};

/**
 * What a projected balance could pay out each year at the account's
 * withdrawal rate, after tax on a 401(k)'s traditional money. A 401(k)'s
 * Roth money comes out tax-free, and other accounts aren't taxed here.
 */
export function projectedWithdrawal(
  account: AccountEntity,
  projected: number,
): ProjectedWithdrawal {
  const withdrawalRate = account.withdrawal_rate ?? DEFAULT_WITHDRAWAL_RATE;
  const is401k = account.kind === '401k';
  const rothShare = is401k ? Math.min(account.roth_share ?? 0, 100) : 0;
  const taxedShare = is401k ? 100 - rothShare : 0;
  const taxRate = taxedShare > 0 ? account.withdrawal_tax_rate : null;
  const beforeTax = (projected * withdrawalRate) / 100;
  return {
    yearly: Math.round(beforeTax * afterTaxShare(account)),
    withdrawalRate,
    rothShare,
    taxedShare,
    taxRate,
  };
}

/**
 * The share of a withdrawal left after tax, from 0 to 1: a 401(k)'s
 * traditional money is taxed at its withdrawal tax rate, and everything else
 * comes out whole.
 */
export function afterTaxShare(account: AccountEntity): number {
  if (account.kind !== '401k') {
    return 1;
  }
  const rothShare = Math.min(account.roth_share ?? 0, 100);
  const taxRate = account.withdrawal_tax_rate ?? 0;
  return 1 - (taxRate / 100) * ((100 - rothShare) / 100);
}
