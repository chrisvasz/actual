export type BalanceProjection = {
  /** Months from the end of this one to the end of the target year */
  months: number;
  /** The balance at the end of the target year */
  projected: number;
  /** What's deposited between now and then */
  deposits: number;
  /** What the balance earns between now and then */
  growth: number;
};

/**
 * Where a balance gets to by the end of `targetYear`, growing at
 * `annualReturn` percent a year, compounded monthly, with `yearlyDeposits`
 * spread evenly over each month's end. Today's balance stands for the end of
 * this month. Null when the target year is past.
 */
export function projectBalance({
  balance,
  yearlyDeposits,
  annualReturn,
  targetYear,
  today,
}: {
  /** In integer cents */
  balance: number;
  /** In integer cents */
  yearlyDeposits: number;
  /** A percentage, like 6.5 */
  annualReturn: number;
  targetYear: number;
  /** `yyyy-MM-dd` */
  today: string;
}): BalanceProjection | null {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (targetYear < year) {
    return null;
  }

  const months = (targetYear - year) * 12 + (12 - month);
  // The monthly rate that compounds to the yearly return over twelve months
  const monthlyRate = Math.pow(1 + annualReturn / 100, 1 / 12) - 1;
  const monthlyDeposit = yearlyDeposits / 12;

  let projected = balance;
  for (let i = 0; i < months; i++) {
    projected = projected * (1 + monthlyRate) + monthlyDeposit;
  }

  const deposits = Math.round(monthlyDeposit * months);
  const rounded = Math.round(projected);
  return {
    months,
    projected: rounded,
    deposits,
    growth: rounded - balance - deposits,
  };
}

/** A typed target year, or null unless it's a four-digit year */
export function parseTargetYear(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{4}$/.test(trimmed) ? Number(trimmed) : null;
}

/**
 * A projected amount in integer cents, rounded the way an estimate reads:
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
