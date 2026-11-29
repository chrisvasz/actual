import * as monthUtils from '@actual-app/core/shared/months';

/** A loan account's cleared transactions in one `yyyy-MM` month, summed. */
export type MonthlySum = {
  month: string;
  amount: number;
};

export type LoanProjection = {
  /** Months after the current one, up to the payoff month */
  months: string[];
  /** Amount owed at the end of each projected month */
  owed: number[];
  /** Null when the payment never pays the loan off */
  payoffMonth: string | null;
  /** Interest still to pay, or null without an interest rate */
  totalInterest: number | null;
};

export type LoanPayoffData = {
  /** Months shown in the history */
  months: string[];
  /** Amount owed at the end of each month in `months`, positive */
  history: number[];
  /** Amount owed now */
  owed: number;
  /**
   * Principal paid down over `months`. New borrowing, like the loan being
   * opened, doesn't count against it.
   */
  paidInRange: number;
  /**
   * The monthly payment projections start from: principal and interest with
   * an interest rate, or principal alone without one. Null when there's
   * nothing to go on.
   */
  payment: number | null;
  /**
   * Where `payment` came from: the median of recent payments, or the loan's
   * minimum payment when nothing was paid recently
   */
  paymentSource: 'recent' | 'minimum' | null;
  base: LoanProjection | null;
  /**
   * The projection at the minimum payment, when that's set and recent
   * payments differ from it
   */
  atMinimum: LoanProjection | null;
  /** The projection with `extra` added to each payment, when there's extra */
  withExtra: LoanProjection | null;
};

/** How many complete months a typical payment is read from */
const PAYMENT_LOOKBACK = 6;
/** Projections stop here, so a payment that barely covers interest ends */
const MAX_PROJECTED_MONTHS = 50 * 12;
/**
 * Recent payments within this fraction of the minimum count as paying the
 * minimum, so rounding in the estimate doesn't draw a second line
 */
const MINIMUM_TOLERANCE = 0.01;

/**
 * Month-end amounts owed on a loan, its typical payment, and when it's paid
 * off. Amounts are owed, so positive is debt. `sums` must hold only cleared
 * transactions, which keeps valuations entered as uncleared out of the loan.
 * The payment is the median of the last few complete months, which shrugs
 * off a lump sum or a skipped month. `annualRate` is a percentage like 6.25.
 */
export function computeLoanPayoff({
  sums,
  start,
  end,
  currentMonth,
  annualRate,
  minimumPayment = null,
  extra = 0,
}: {
  sums: readonly MonthlySum[];
  start: string;
  end: string;
  currentMonth: string;
  annualRate: number | null;
  /**
   * Principal and interest due each month. Only used with `annualRate`,
   * since without one there's no telling how much of it is principal.
   */
  minimumPayment?: number | null;
  extra?: number;
}): LoanPayoffData {
  const months = monthUtils.rangeInclusive(start, end);
  const history = owedAtMonthEnds(sums, months);
  const owedBeforeRange = owedAtMonthEnds(sums, [
    monthUtils.prevMonth(start),
  ])[0];
  const owed = owedAtMonthEnds(sums, [currentMonth])[0];

  const lookback = monthUtils.rangeInclusive(
    monthUtils.subMonths(currentMonth, PAYMENT_LOOKBACK + 1),
    monthUtils.prevMonth(currentMonth),
  );
  const recent = estimatePayment(owedAtMonthEnds(sums, lookback), annualRate);
  const minimum = annualRate && minimumPayment ? minimumPayment : null;
  const payment = recent ?? minimum;

  const project = (amount: number | null) =>
    amount != null && owed > 0
      ? projectPayoff({ owed, currentMonth, annualRate, payment: amount })
      : null;

  return {
    months,
    history,
    owed,
    paidInRange: history.reduce(
      (total, value, i) =>
        total +
        Math.max(0, (i === 0 ? owedBeforeRange : history[i - 1]) - value),
      0,
    ),
    payment,
    paymentSource:
      recent != null ? 'recent' : minimum != null ? 'minimum' : null,
    base: project(payment),
    atMinimum:
      recent != null &&
      minimum != null &&
      Math.abs(recent - minimum) > minimum * MINIMUM_TOLERANCE
        ? project(minimum)
        : null,
    withExtra: payment != null && extra > 0 ? project(payment + extra) : null,
  };
}

/** The amount owed at the end of each of `months`, from monthly sums */
export function owedAtMonthEnds(
  sums: readonly MonthlySum[],
  months: readonly string[],
): number[] {
  return months.map(
    month =>
      0 -
      sums
        .filter(sum => sum.month <= month)
        .reduce((total, sum) => total + sum.amount, 0),
  );
}

/**
 * The median monthly payment over consecutive month-end amounts owed,
 * counting only months that paid principal down. With a rate, each month's
 * interest on what was owed going in is added back.
 */
export function estimatePayment(
  owed: readonly number[],
  annualRate: number | null,
): number | null {
  const payments: number[] = [];
  for (let i = 1; i < owed.length; i++) {
    const principal = owed[i - 1] - owed[i];
    if (principal > 0) {
      payments.push(
        principal + (annualRate ? monthlyInterest(owed[i - 1], annualRate) : 0),
      );
    }
  }
  return payments.length > 0 ? median(payments) : null;
}

/**
 * Month by month from the month after `currentMonth` until nothing is owed.
 * With a rate, each payment covers that month's interest first; without
 * one, it all goes to principal, so the payoff comes later than it will.
 */
export function projectPayoff({
  owed,
  currentMonth,
  annualRate,
  payment,
}: {
  owed: number;
  currentMonth: string;
  annualRate: number | null;
  payment: number;
}): LoanProjection {
  const months: string[] = [];
  const projected: number[] = [];
  let remaining = owed;
  let totalInterest = 0;
  let month = currentMonth;
  while (remaining > 0 && months.length < MAX_PROJECTED_MONTHS) {
    const interest = annualRate ? monthlyInterest(remaining, annualRate) : 0;
    const principal = Math.min(remaining, payment - interest);
    if (principal <= 0) {
      break;
    }
    totalInterest += interest;
    remaining -= principal;
    month = monthUtils.nextMonth(month);
    months.push(month);
    projected.push(remaining);
  }
  return {
    months,
    owed: projected,
    payoffMonth: remaining <= 0 ? month : null,
    totalInterest: annualRate && remaining <= 0 ? totalInterest : null,
  };
}

function monthlyInterest(owed: number, annualRate: number) {
  return Math.round((owed * annualRate) / 100 / 12);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}
