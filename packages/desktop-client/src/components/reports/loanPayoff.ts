import * as monthUtils from '@actual-app/core/shared/months';
import type {
  AccountEntity,
  LoanPrincipal,
} from '@actual-app/core/types/models';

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
 * The principal entered for a loan, or null when it's all principal.
 * Mortgages don't split it.
 */
export function loanPrincipalOf(
  account: Pick<AccountEntity, 'kind' | 'loan_principal'>,
): LoanPrincipal[] | null {
  return account.kind === 'loan' ? account.loan_principal : null;
}

/** What's owed at the end of `month`, and how much is unpaid interest */
export function unpaidInterestAt(
  sums: readonly MonthlySum[],
  month: string,
  entries: readonly LoanPrincipal[] | null,
): { owed: number; unpaidInterest: number } {
  const [owed] = owedAtMonthEnds(sums, [month]);
  const [principal] = principalAtMonthEnds(sums, [month], entries);
  return {
    owed: Math.max(0, owed),
    unpaidInterest: Math.max(0, owed - principal),
  };
}

/**
 * `entries` with the principal as of `month` added. Earlier ones are kept, so
 * a correction leaves what was paid before it alone.
 */
export function enterPrincipal(
  entries: readonly LoanPrincipal[] | null,
  entry: LoanPrincipal,
): LoanPrincipal[] {
  return [...(entries ?? []).filter(({ month }) => month < entry.month), entry];
}

/**
 * Month-end amounts owed on a loan, and when it's paid off at its minimum
 * payment, plus any extra, paid each month or as a lump sum with the next
 * payment. Amounts are owed, so positive is debt. `sums` must
 * hold only cleared transactions, which keeps valuations entered as uncleared
 * out of the loan. `annualRate` is a percentage like 6.25, and
 * `minimumPayment` is principal and interest due each month; projecting needs
 * both, since without the rate there's no telling how much of a payment is
 * principal. `principal` splits unpaid interest out of what's owed each time it
 * was entered: payments go to unpaid interest first, and interest is only
 * charged on principal.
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
  principal?: readonly LoanPrincipal[] | null;
  extra?: number;
  extraKind?: ExtraKind;
}): LoanPayoffData {
  const months = monthUtils.rangeInclusive(start, end);
  const history = owedAtMonthEnds(sums, months);
  const owed = owedAtMonthEnds(sums, [currentMonth])[0];
  const loanStart = firstMonthOwed(sums);
  const principalAt = (at: readonly string[]) =>
    principalAtMonthEnds(sums, at, principal);
  const principalNow = principalAt([currentMonth])[0];
  const unpaidInterest = Math.max(0, owed - principalNow);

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
          sums,
          principal,
          loanStart.month,
          end > currentMonth ? end : currentMonth,
          annualRate,
        )
      : null;
  const minimum =
    minimumPayment != null && minimumPayment > 0 ? minimumPayment : null;
  const sinceStart = loanStart
    ? principalAt(
        monthUtils.rangeInclusive(
          loanStart.month,
          currentMonth > loanStart.month ? currentMonth : loanStart.month,
        ),
      )
    : [];
  const startPrincipal = sinceStart[0] ?? 0;

  return {
    months,
    history,
    owed,
    unpaidInterest,
    historyPrincipalPaid: principalAt(months).map(
      value => startPrincipal - value,
    ),
    netPrincipalPaid: startPrincipal - principalNow,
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

/**
 * How much of what's owed at the end of each of `months` is principal, the
 * rest being unpaid interest. Payments go to unpaid interest first, so after
 * each of `entries` principal only falls once less than it is owed, and
 * anything that adds to the balance is taken as interest. The same goes for
 * the months leading up to the first one, back to when no more than its
 * principal was owed. Before that, or without entries, it's all principal.
 */
function principalAtMonthEnds(
  sums: readonly MonthlySum[],
  months: readonly string[],
  entries: readonly LoanPrincipal[] | null,
): number[] {
  const loanStart = firstMonthOwed(sums);
  const owedAtEnds = owedAtMonthEnds(sums, months);
  if (!entries || entries.length === 0 || !loanStart) {
    return owedAtEnds;
  }
  const changeMonths = [...new Set(sums.map(({ month }) => month))].sort();
  const owedAtChanges = owedAtMonthEnds(sums, changeMonths);
  const spans = entries.map(({ month, amount }) => ({
    // The loan can start after an entry if its transactions were moved
    since: month > loanStart.month ? month : loanStart.month,
    amount,
  }));
  const [first] = spans;
  for (let i = changeMonths.length - 1; i >= 0; i--) {
    if (changeMonths[i] <= first.since) {
      if (owedAtChanges[i] <= first.amount) {
        break;
      }
      first.since = changeMonths[i];
    }
  }
  return months.map((month, i) => {
    const span = spans.filter(({ since }) => since <= month).at(-1);
    return span
      ? Math.max(
          0,
          Math.min(
            span.amount,
            ...owedAtMonthEnds(sums, [span.since]),
            ...owedAtChanges.filter(
              (_, j) =>
                changeMonths[j] > span.since && changeMonths[j] <= month,
            ),
          ),
        )
      : owedAtEnds[i];
  });
}

/**
 * Interest paid from `startMonth` through each month up to `endMonth`: each
 * month's interest on the principal owed going into it, less what was added
 * to unpaid interest, or plus what was paid off it
 */
function estimateInterest(
  sums: readonly MonthlySum[],
  entries: readonly LoanPrincipal[] | null,
  startMonth: string,
  endMonth: string,
  annualRate: number,
): Map<string, number> {
  const months = monthUtils.rangeInclusive(startMonth, endMonth);
  const principal = principalAtMonthEnds(sums, months, entries);
  const unpaid = owedAtMonthEnds(sums, months).map((owed, i) =>
    Math.max(0, owed - principal[i]),
  );
  const interest = new Map<string, number>([[startMonth, 0]]);
  let total = 0;
  for (let i = 1; i < months.length; i++) {
    const charged = monthlyInterest(Math.max(0, principal[i - 1]), annualRate);
    // After the first entry, principal only rises when unpaid interest is
    // added to it, which doesn't pay it
    const addedToPrincipal =
      entries && entries.length > 0 && months[i] > entries[0].month
        ? Math.max(0, principal[i] - principal[i - 1])
        : 0;
    // Interest entered late takes back what was counted as paid until then
    total += charged + unpaid[i - 1] - unpaid[i] - addedToPrincipal;
    interest.set(months[i], Math.max(0, total));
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
  const interestPaid: number[] = [];
  const startingPrincipal = owed - unpaidInterest;
  let remaining = owed;
  let totalInterest = 0;
  let month = currentMonth;
  let coversInterest = true;
  while (remaining > 0 && months.length < MAX_PROJECTED_MONTHS) {
    // Principal stays put until the unpaid interest on top of it is paid
    const principal = Math.min(startingPrincipal, remaining);
    const interest = monthlyInterest(principal, annualRate);
    const paysExtra = extraKind === 'monthly' || months.length === 0;
    const paid = payment + (paysExtra ? extra : 0);
    const afterInterest = paid - interest;
    if (afterInterest <= 0) {
      coversInterest = false;
      break;
    }
    const owedBefore = remaining;
    remaining -= Math.min(remaining, afterInterest);
    const principalPaid = principal - Math.min(principal, remaining);
    totalInterest += interest + (owedBefore - remaining) - principalPaid;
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
