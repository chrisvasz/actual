import type { AccountEntity } from '@actual-app/core/types/models';

/**
 * A yearly fee rate as a percentage rounded to a hundredth, like 0.25: the
 * fees charged over a year against the average of the balance at its start
 * and end, all in integer cents. 0 without fees or a positive balance.
 */
export function feeRateFrom({
  fees,
  startBalance,
  endBalance,
}: {
  fees: number;
  startBalance: number;
  endBalance: number;
}): number {
  const average = (startBalance + endBalance) / 2;
  if (fees <= 0 || average <= 0) {
    return 0;
  }
  return Math.round((fees / average) * 100 * 100) / 100;
}

/**
 * The fees an account's fee payee charged in `recentCharges`, the last 12
 * months, as a yearly rate against its balance then (`startBalance`) and now
 * (`endBalance`)
 */
export function recentFeeRateOf(
  account: AccountEntity,
  recentCharges: readonly { account: string; payee: string; amount: number }[],
  startBalance: number,
  endBalance: number,
): number {
  const fees = recentCharges
    .filter(
      row => row.account === account.id && row.payee === account.fee_payee,
    )
    .reduce((sum, row) => sum + row.amount, 0);
  return feeRateFrom({ fees, startBalance, endBalance });
}

/**
 * An account's yearly fee rate as its projection takes it off the return:
 * its set rate, or else `recentRate`, from the fees charged under its fee
 * payee over the last 12 months. Without a fee payee there's none to find.
 */
export function feeRateOf(account: AccountEntity, recentRate: number): number {
  if (account.fee_rate != null) {
    return account.fee_rate;
  }
  return account.fee_payee ? recentRate : 0;
}
