/**
 * An amount in integer cents, rounded the way an estimate reads:
 * whole dollars under a thousand, a tenth of a thousand like `4.4k` under
 * ten thousand, whole thousands like `117k` under a million, a hundredth of
 * a million like `2.62M` under ten million, then a tenth of a million like
 * `10.8M`.
 */
export function formatEstimate(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const dollars = Math.abs(amount) / 100;
  const thousands = Math.round(dollars / 1000);
  if (Math.round(dollars) < 1000) {
    return `${sign}${Math.round(dollars)}`;
  }
  const tenthsOfThousands = Math.round(dollars / 100) / 10;
  if (tenthsOfThousands < 10) {
    return `${sign}${tenthsOfThousands.toLocaleString('en-US', { maximumFractionDigits: 1 })}k`;
  }
  if (thousands < 1000) {
    return `${sign}${thousands}k`;
  }
  const hundredths = Math.round(dollars / 10_000) / 100;
  if (hundredths < 10) {
    return `${sign}${hundredths.toLocaleString('en-US', { maximumFractionDigits: 2 })}M`;
  }
  const millions = Math.round(dollars / 100_000) / 10;
  return `${sign}${millions.toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
}
