import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

/** The highest yearly fee rate a projection takes, as a percentage */
export const MAX_FEE_RATE = 5;

/**
 * A yearly fee rate as a percentage rounded to a hundredth, like 0.25: the
 * fees charged over a year, net of any refunds, against the average of the
 * balance at its start and end, all in integer cents. An account opened
 * during the year has no balance at its start, so it's measured against the
 * end balance alone rather than half of it. 0 without fees or a positive
 * balance; never above `MAX_FEE_RATE`.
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
  const average =
    startBalance > 0 ? (startBalance + endBalance) / 2 : endBalance;
  if (fees <= 0 || average <= 0) {
    return 0;
  }
  const rate = Math.round((fees / average) * 100 * 100) / 100;
  return Math.min(rate, MAX_FEE_RATE);
}

/**
 * The fees an account's fee payee charged over the last year, net of
 * refunds, from `recentFees` (fees by account, positive), as a yearly rate
 * against its balance then (`startBalance`) and now (`endBalance`)
 */
export function recentFeeRateOf(
  account: AccountEntity,
  recentFees: ReadonlyMap<string, number>,
  startBalance: number,
  endBalance: number,
): number {
  const fees = account.fee_payee ? (recentFees.get(account.id) ?? 0) : 0;
  return feeRateFrom({ fees, startBalance, endBalance });
}

/**
 * The first day of the 365 days ending `today`, both `yyyy-MM-dd`, so fees
 * charged once a quarter or once a year are counted once whatever the day
 */
export function feeWindowStart(today: string): string {
  return monthUtils.subDays(today, 364);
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
