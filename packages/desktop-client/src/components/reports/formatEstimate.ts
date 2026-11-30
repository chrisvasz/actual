/**
 * An amount in integer cents, rounded the way an estimate reads:
 * whole dollars under a thousand, whole thousands like `117k` under a
 * million, then a tenth of a million like `1.2M` or `10.8M`.
 */
export function formatEstimate(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const dollars = Math.abs(amount) / 100;
  const thousands = Math.round(dollars / 1000);
  if (Math.round(dollars) < 1000) {
    return `${sign}${Math.round(dollars)}`;
  }
  if (thousands < 1000) {
    return `${sign}${thousands}k`;
  }
  const millions = Math.round(dollars / 100_000) / 10;
  return `${sign}${millions.toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
}
