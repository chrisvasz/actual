import * as monthUtils from '@actual-app/core/shared/months';

/** A loan account's cleared transactions in one `yyyy-MM` month, summed. */
export type MonthlySum = {
  month: string;
  amount: number;
};

/** How extra is paid on top of the regular payment: every month, or once */
export type ExtraKind = 'monthly' | 'lump-sum';

export type LoanProjection = {
  /** Months after the current one, up to the payoff month */
  months: string[];
  /** Amount owed at the end of each projected month */
  owed: number[];
  /** Null when the payment never pays the loan off */
  payoffMonth: string | null;
  /**
   * Whether the payment covers each month's interest. A payment that does
   * can still leave the loan unpaid when the projection stops, 50 years out.
   */
  coversInterest: boolean;
  /** Interest still to pay, or null when it's never paid off */
  totalInterest: number | null;
  /** Interest paid from the projection's start through each month */
  interest: number[];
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
   * Principal paid down from `start` through the current month, leaving out
   * new borrowing like a second draw on the loan
   */
  paidToDate: number;
  /**
   * Whether more was borrowed after `start`, which the original schedule,
   * built from what was first owed, knows nothing about
   */
  borrowedAgain: boolean;
  /**
   * The projection at the minimum payment. Null until the loan has both an
   * interest rate and a minimum payment, or once nothing is owed.
   */
  base: LoanProjection | null;
  /** The projection with `extra` on top of the minimum, when there's extra */
  withExtra: LoanProjection | null;
  /**
   * When and how much was first owed: the end of the first month anything
   * was. Null when nothing ever was.
   */
  start: { month: string; owed: number } | null;
  /**
   * The schedule from `start` at the regular payment alone, as if no extra
   * principal had ever been paid. Null without loan terms.
   */
  original: LoanProjection | null;
  /**
   * Interest paid from `start` through the end of each month in `months`,
   * estimated from the rate since the cleared balance tracks principal
   * alone. Null for months before `start`, or without a rate.
   */
  historyInterest: Array<number | null>;
  /** The same estimate through `currentMonth`, where projections begin */
  interestToDate: number | null;
};

/** Projections stop here, so a payment that barely covers interest ends */
const MAX_PROJECTED_MONTHS = 50 * 12;

/**
 * Month-end amounts owed on a loan, and when it's paid off at its minimum
 * payment, plus any extra, paid each month or as a lump sum with the next
 * payment. Amounts are owed, so positive is debt. `sums` must
 * hold only cleared transactions, which keeps valuations entered as uncleared
 * out of the loan. `annualRate` is a percentage like 6.25, and
 * `minimumPayment` is principal and interest due each month; projecting needs
 * both, since without the rate there's no telling how much of a payment is
 * principal.
 */
export function computeLoanPayoff({
  sums,
  start,
  end,
  currentMonth,
  annualRate,
  minimumPayment,
  extra = 0,
  extraKind = 'monthly',
}: {
  sums: readonly MonthlySum[];
  start: string;
  end: string;
  currentMonth: string;
  annualRate: number | null;
  minimumPayment: number | null;
  extra?: number;
  extraKind?: ExtraKind;
}): LoanPayoffData {
  const months = monthUtils.rangeInclusive(start, end);
  const history = owedAtMonthEnds(sums, months);
  const owedBeforeRange = owedAtMonthEnds(sums, [
    monthUtils.prevMonth(start),
  ])[0];
  const owed = owedAtMonthEnds(sums, [currentMonth])[0];

  const project = (payment: number, extraPaid: number) =>
    annualRate != null && owed > 0
      ? projectPayoff({
          owed,
          currentMonth,
          annualRate,
          payment,
          extra: extraPaid,
          extraKind,
        })
      : null;
  const loanStart = firstMonthOwed(sums);
  const interestThrough =
    loanStart && annualRate != null
      ? estimateInterest(
          sums,
          loanStart.month,
          end > currentMonth ? end : currentMonth,
          annualRate,
        )
      : null;
  const minimum =
    minimumPayment != null && minimumPayment > 0 ? minimumPayment : null;
  const sinceStart = loanStart
    ? owedAtMonthEnds(
        sums,
        monthUtils.rangeInclusive(
          loanStart.month,
          currentMonth > loanStart.month ? currentMonth : loanStart.month,
        ),
      )
    : [];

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
    paidToDate: sinceStart.reduce(
      (total, value, i) =>
        i === 0 ? total : total + Math.max(0, sinceStart[i - 1] - value),
      0,
    ),
    borrowedAgain: sinceStart.some(
      (value, i) => i > 0 && value > sinceStart[i - 1],
    ),
    base: minimum != null ? project(minimum, 0) : null,
    withExtra: minimum != null && extra > 0 ? project(minimum, extra) : null,
    start: loanStart,
    original:
      loanStart && annualRate != null && minimum != null
        ? projectPayoff({
            owed: loanStart.owed,
            currentMonth: loanStart.month,
            annualRate,
            payment: minimum,
          })
        : null,
    historyInterest: months.map(month => interestThrough?.get(month) ?? null),
    interestToDate: interestThrough?.get(currentMonth) ?? null,
  };
}

/**
 * The month projections start after: the current one, or the last month
 * with a cleared transaction when some are dated later, so future
 * transactions entered to try out a plan count as paid.
 */
export function asOfMonth(
  sums: readonly MonthlySum[],
  currentMonth: string,
): string {
  return sums.reduce(
    (latest, { month }) => (month > latest ? month : latest),
    currentMonth,
  );
}

/**
 * Interest paid from `startMonth` through each month up to `endMonth`: each
 * month's interest on what was owed going into it
 */
function estimateInterest(
  sums: readonly MonthlySum[],
  startMonth: string,
  endMonth: string,
  annualRate: number,
): Map<string, number> {
  const months = monthUtils.rangeInclusive(startMonth, endMonth);
  const owed = owedAtMonthEnds(sums, months);
  const interest = new Map<string, number>([[startMonth, 0]]);
  let total = 0;
  for (let i = 1; i < months.length; i++) {
    total += monthlyInterest(Math.max(0, owed[i - 1]), annualRate);
    interest.set(months[i], total);
  }
  return interest;
}

/** The end of the first month anything was owed, and how much */
function firstMonthOwed(
  sums: readonly MonthlySum[],
): { month: string; owed: number } | null {
  const months = [...new Set(sums.map(sum => sum.month))].sort();
  const owedByMonth = owedAtMonthEnds(sums, months);
  const index = owedByMonth.findIndex(owed => owed > 0);
  return index === -1
    ? null
    : { month: months[index], owed: owedByMonth[index] };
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
 * Month by month from the month after `currentMonth` until nothing is owed,
 * each payment covering that month's interest before principal. Extra goes on
 * top of every payment, or only the first when it's a lump sum.
 */
export function projectPayoff({
  owed,
  currentMonth,
  annualRate,
  payment,
  extra = 0,
  extraKind = 'monthly',
}: {
  owed: number;
  currentMonth: string;
  annualRate: number;
  payment: number;
  extra?: number;
  extraKind?: ExtraKind;
}): LoanProjection {
  const months: string[] = [];
  const projected: number[] = [];
  const interestPaid: number[] = [];
  let remaining = owed;
  let totalInterest = 0;
  let month = currentMonth;
  let coversInterest = true;
  while (remaining > 0 && months.length < MAX_PROJECTED_MONTHS) {
    const interest = monthlyInterest(remaining, annualRate);
    const paysExtra = extraKind === 'monthly' || months.length === 0;
    const paid = payment + (paysExtra ? extra : 0);
    const principal = Math.min(remaining, paid - interest);
    if (principal <= 0) {
      coversInterest = false;
      break;
    }
    totalInterest += interest;
    remaining -= principal;
    month = monthUtils.nextMonth(month);
    months.push(month);
    projected.push(remaining);
    interestPaid.push(totalInterest);
  }
  const isPaidOff = remaining <= 0;
  return {
    months,
    owed: projected,
    payoffMonth: isPaidOff ? month : null,
    coversInterest,
    totalInterest: isPaidOff ? totalInterest : null,
    interest: interestPaid,
  };
}

function monthlyInterest(owed: number, annualRate: number) {
  return Math.round((owed * annualRate) / 100 / 12);
}

/**
 * The smallest extra, in whole cents, that pays the loan off by the end of `targetMonth`. It's 0 when `payment` already does, and a target
 * before the first projected month is treated as that month.
 */
export function extraForTarget({
  owed,
  currentMonth,
  annualRate,
  payment,
  targetMonth,
  extraKind = 'monthly',
}: {
  owed: number;
  currentMonth: string;
  annualRate: number;
  payment: number;
  targetMonth: string;
  extraKind?: ExtraKind;
}): number {
  const target =
    targetMonth > currentMonth
      ? targetMonth
      : monthUtils.nextMonth(currentMonth);
  const paysOffByTarget = (extra: number) => {
    const { payoffMonth } = projectPayoff({
      owed,
      currentMonth,
      annualRate,
      payment,
      extra,
      extraKind,
    });
    return payoffMonth != null && payoffMonth <= target;
  };
  if (paysOffByTarget(0)) {
    return 0;
  }
  // Paying everything owed plus a month's interest at once always pays it
  // off in the first projected month, so the answer lies in between
  let low = 0;
  let high = Math.max(0, owed + monthlyInterest(owed, annualRate) - payment);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (paysOffByTarget(middle)) {
      high = middle;
    } else {
      low = middle;
    }
  }
  return high;
}

/**
 * Interest saved, in integer cents. With extra, what the extra saves over the
 * regular payment. Without, what's been saved so far over the original
 * schedule by paying ahead of it: null when the loan is behind that schedule,
 * like after forbearance, or when more was borrowed later, since the schedule
 * can't tell either from a different loan.
 */
export function interestSavedOf(data: LoanPayoffData): number | null {
  if (data.withExtra) {
    return data.base?.totalInterest != null &&
      data.withExtra.totalInterest != null
      ? data.base.totalInterest - data.withExtra.totalInterest
      : null;
  }
  if (
    data.borrowedAgain ||
    data.original?.totalInterest == null ||
    data.interestToDate == null ||
    data.base?.totalInterest == null
  ) {
    return null;
  }
  const saved =
    data.original.totalInterest -
    (data.interestToDate + data.base.totalInterest);
  return saved >= 0 ? saved : null;
}

/** Why a loan's projection doesn't pay it off, or null when it does */
export function payoffProblemOf(base: LoanProjection | null): string | null {
  if (!base || base.payoffMonth) {
    return null;
  }
  return base.coversInterest
    ? "At this payment it won't be paid off within 50 years."
    : "Your payment doesn't cover the interest.";
}
