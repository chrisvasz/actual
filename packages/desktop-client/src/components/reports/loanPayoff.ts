import * as monthUtils from '@actual-app/core/shared/months';
import type { AccountEntity } from '@actual-app/core/types/models';

/** A loan account's cleared transactions in one `yyyy-MM` month, summed. */
export type MonthlySum = {
  month: string;
  amount: number;
};

/** How extra is paid on top of the regular payment: every month, or once */
export type ExtraKind = 'monthly' | 'lump-sum';

/**
 * How much of what's owed was principal at the end of a month, the rest being
 * unpaid interest
 */
export type LoanPrincipal = {
  amount: number;
  /** `yyyy-MM` */
  month: string;
};

export type LoanProjection = {
  /** Months after the current one, up to the payoff month */
  months: string[];
  /** Amount owed at the end of each projected month */
  owed: number[];
  /** How much of `owed` is principal, without unpaid interest */
  principal: number[];
  /** Null when the payment never pays the loan off */
  payoffMonth: string | null;
  /**
   * Whether the payment covers each month's interest. A payment that does
   * can still leave the loan unpaid when the projection stops, 50 years out.
   */
  coversInterest: boolean;
  /**
   * Interest still to pay, unpaid interest included, or null when it's never
   * paid off
   */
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
  /** How much of `owed` is interest that built up without being paid */
  unpaidInterest: number;
  /**
   * Principal paid down over `months`. New borrowing, like the loan being
   * opened, doesn't count against it.
   */
  paidInRange: number;
  /**
   * Net principal paid down from `start` through the end of each month in
   * `months`, negative where more was borrowed than paid
   */
  historyPrincipalPaid: number[];
  /** The same through `currentMonth`, where projections begin */
  netPrincipalPaid: number;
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
   * was, and how much of that was principal. Null when nothing ever was.
   */
  start: { month: string; owed: number; principal: number } | null;
  /**
   * The schedule from `start` at the regular payment alone, as if no extra
   * principal had ever been paid. Null without loan terms.
   */
  original: LoanProjection | null;
  /**
   * Interest paid from `start` through the end of each month in `months`,
   * estimated from the rate, less any that was left unpaid. Null for months before `start`, or without a rate.
   */
  historyInterest: Array<number | null>;
  /** The same estimate through `currentMonth`, where projections begin */
  interestToDate: number | null;
};

/** Projections stop here, so a payment that barely covers interest ends */
const MAX_PROJECTED_MONTHS = 50 * 12;

/**
 * The split between principal and unpaid interest entered for a loan, or null
 * when there isn't one. Mortgages don't have one.
 */
export function loanPrincipalOf(
  account: Pick<
    AccountEntity,
    'kind' | 'loan_principal' | 'loan_principal_month'
  >,
): LoanPrincipal | null {
  return account.kind === 'loan' &&
    account.loan_principal != null &&
    account.loan_principal_month != null
    ? { amount: account.loan_principal, month: account.loan_principal_month }
    : null;
}

/**
 * Month-end amounts owed on a loan, and when it's paid off at its minimum
 * payment, plus any extra, paid each month or as a lump sum with the next
 * payment. Amounts are owed, so positive is debt. `sums` must
 * hold only cleared transactions, which keeps valuations entered as uncleared
 * out of the loan. `annualRate` is a percentage like 6.25, and
 * `minimumPayment` is principal and interest due each month; projecting needs
 * both, since without the rate there's no telling how much of a payment is
 * principal. `principal` splits unpaid interest out of what's owed: payments
 * go to it first, and interest is only charged on principal.
 */
export function computeLoanPayoff({
  sums,
  start,
  end,
  currentMonth,
  annualRate,
  minimumPayment,
  principal = null,
  extra = 0,
  extraKind = 'monthly',
}: {
  sums: readonly MonthlySum[];
  start: string;
  end: string;
  currentMonth: string;
  annualRate: number | null;
  minimumPayment: number | null;
  principal?: LoanPrincipal | null;
  extra?: number;
  extraKind?: ExtraKind;
}): LoanPayoffData {
  const months = monthUtils.rangeInclusive(start, end);
  const history = owedAtMonthEnds(sums, months);
  const owed = owedAtMonthEnds(sums, [currentMonth])[0];
  const loanStart = firstMonthOwed(sums);
  const splitAt = (at: readonly string[]) =>
    splitOwed({ sums, months: at, loanStart, currentMonth, principal });
  const split = splitAt(months);
  const splitBeforeRange = splitAt([monthUtils.prevMonth(start)])[0];
  const splitNow = splitAt([currentMonth])[0];
  const splitAtStart = loanStart ? splitAt([loanStart.month])[0] : null;
  const unpaidInterest = Math.max(0, owed - splitNow.principal);

  const project = (payment: number, extraPaid: number) =>
    annualRate != null && owed > 0
      ? projectPayoff({
          owed,
          unpaidInterest,
          currentMonth,
          annualRate,
          payment,
          extra: extraPaid,
          extraKind,
        })
      : null;
  const interestThrough =
    loanStart && annualRate != null
      ? estimateInterest(
          splitAt,
          loanStart.month,
          end > currentMonth ? end : currentMonth,
          annualRate,
        )
      : null;
  const minimum =
    minimumPayment != null && minimumPayment > 0 ? minimumPayment : null;
  const sinceStart = loanStart
    ? splitAt(
        monthUtils.rangeInclusive(
          loanStart.month,
          currentMonth > loanStart.month ? currentMonth : loanStart.month,
        ),
      ).map(({ tracked }) => tracked)
    : [];
  const startPrincipal = splitAtStart?.tracked ?? 0;

  return {
    months,
    history,
    owed,
    unpaidInterest,
    paidInRange: split.reduce(
      (total, { tracked }, i) =>
        total +
        Math.max(
          0,
          (i === 0 ? splitBeforeRange : split[i - 1]).tracked - tracked,
        ),
      0,
    ),
    historyPrincipalPaid: split.map(({ tracked }) => startPrincipal - tracked),
    netPrincipalPaid: startPrincipal - splitNow.tracked,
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
    start: loanStart && { ...loanStart, principal: startPrincipal },
    original:
      loanStart && annualRate != null && minimum != null
        ? projectPayoff({
            owed: loanStart.owed,
            unpaidInterest: loanStart.owed - startPrincipal,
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

type OwedSplit = {
  owed: number;
  /** How much of `owed` is principal; the rest is unpaid interest */
  principal: number;
  /**
   * Principal, but still counting interest that was already unpaid when it
   * was first split out. That only relabels part of the balance, so changes
   * in this are principal really paid or borrowed.
   */
  tracked: number;
};

/**
 * Splits what's owed at the end of each of `months` into principal and unpaid
 * interest. Payments go to unpaid interest first, so from the month
 * `principal` is as of, principal only falls once less than it is owed, and
 * anything that adds to the balance is taken as interest. Before then, all
 * of it counts as principal.
 */
function splitOwed({
  sums,
  months,
  loanStart,
  currentMonth,
  principal,
}: {
  sums: readonly MonthlySum[];
  months: readonly string[];
  loanStart: { month: string } | null;
  currentMonth: string;
  principal: LoanPrincipal | null;
}): OwedSplit[] {
  const owedAtEnds = owedAtMonthEnds(sums, months);
  if (!principal || !loanStart) {
    return owedAtEnds.map(owed => ({ owed, principal: owed, tracked: owed }));
  }
  // Within the loan's life, even if transactions were moved or removed since
  const capped =
    principal.month < currentMonth ? principal.month : currentMonth;
  const splitMonth = capped > loanStart.month ? capped : loanStart.month;
  const changeMonths = [
    splitMonth,
    ...sums.map(({ month }) => month).filter(month => month > splitMonth),
  ];
  const owedAtChanges = owedAtMonthEnds(sums, changeMonths);
  const alreadyUnpaid =
    splitMonth > loanStart.month
      ? Math.max(0, owedAtChanges[0] - principal.amount)
      : 0;
  return months.map((month, i) => {
    const owed = owedAtEnds[i];
    if (month < splitMonth) {
      return { owed, principal: owed, tracked: owed };
    }
    const remaining = Math.min(
      principal.amount,
      ...owedAtChanges.filter((_, j) => changeMonths[j] <= month),
    );
    return {
      owed,
      principal: remaining,
      tracked: remaining + alreadyUnpaid,
    };
  });
}

/**
 * Interest paid from `startMonth` through each month up to `endMonth`: each
 * month's interest on the principal owed going into it, less what was added
 * to unpaid interest, or plus what was paid off it
 */
function estimateInterest(
  splitAt: (months: readonly string[]) => OwedSplit[],
  startMonth: string,
  endMonth: string,
  annualRate: number,
): Map<string, number> {
  const months = monthUtils.rangeInclusive(startMonth, endMonth);
  const split = splitAt(months);
  const unpaid = split.map(({ owed, tracked }) => owed - tracked);
  const interest = new Map<string, number>([[startMonth, 0]]);
  let total = 0;
  for (let i = 1; i < months.length; i++) {
    const charged = monthlyInterest(
      Math.max(0, split[i - 1].principal),
      annualRate,
    );
    total += Math.max(0, charged + unpaid[i - 1] - unpaid[i]);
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
 * each payment covering that month's interest, then unpaid interest, before
 * principal. Extra goes on top of every payment, or only the first when it's a lump sum.
 */
export function projectPayoff({
  owed,
  unpaidInterest = 0,
  currentMonth,
  annualRate,
  payment,
  extra = 0,
  extraKind = 'monthly',
}: {
  owed: number;
  /** How much of `owed` is unpaid interest, which isn't charged interest */
  unpaidInterest?: number;
  currentMonth: string;
  annualRate: number;
  payment: number;
  extra?: number;
  extraKind?: ExtraKind;
}): LoanProjection {
  const months: string[] = [];
  const projected: number[] = [];
  const projectedPrincipal: number[] = [];
  const interestPaid: number[] = [];
  let principal = owed - unpaidInterest;
  let unpaid = unpaidInterest;
  let totalInterest = 0;
  let month = currentMonth;
  let coversInterest = true;
  while (principal + unpaid > 0 && months.length < MAX_PROJECTED_MONTHS) {
    const interest = monthlyInterest(principal, annualRate);
    const paysExtra = extraKind === 'monthly' || months.length === 0;
    const paid = payment + (paysExtra ? extra : 0);
    const afterInterest = paid - interest;
    if (afterInterest <= 0) {
      coversInterest = false;
      break;
    }
    const unpaidCovered = Math.min(unpaid, afterInterest);
    totalInterest += interest + unpaidCovered;
    unpaid -= unpaidCovered;
    principal -= Math.min(principal, afterInterest - unpaidCovered);
    month = monthUtils.nextMonth(month);
    months.push(month);
    projected.push(principal + unpaid);
    projectedPrincipal.push(principal);
    interestPaid.push(totalInterest);
  }
  const isPaidOff = principal + unpaid <= 0;
  return {
    months,
    owed: projected,
    principal: projectedPrincipal,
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
  unpaidInterest = 0,
  currentMonth,
  annualRate,
  payment,
  targetMonth,
  extraKind = 'monthly',
}: {
  owed: number;
  unpaidInterest?: number;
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
      unpaidInterest,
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
