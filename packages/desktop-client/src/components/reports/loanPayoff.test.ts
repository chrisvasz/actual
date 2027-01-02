import {
  asOfMonth,
  computeLoanPayoff,
  enterPrincipal,
  extraForTarget,
  interestSavedOf,
  loanPrincipalOf,
  owedAtMonthEnds,
  payoffProblemOf,
  projectPayoff,
  unpaidInterestAt,
} from './loanPayoff';

describe('owedAtMonthEnds', () => {
  it('turns cumulative balances into positive amounts owed', () => {
    const sums = [
      { month: '2026-01', amount: -100000 },
      { month: '2026-02', amount: 1000 },
      { month: '2026-04', amount: 1000 },
    ];
    expect(
      owedAtMonthEnds(sums, ['2025-12', '2026-01', '2026-03', '2026-04']),
    ).toEqual([0, 100000, 99000, 98000]);
  });
});

describe('projectPayoff', () => {
  it('charges interest before principal', () => {
    const projection = projectPayoff({
      owed: 10000,
      currentMonth: '2026-11',
      annualRate: 12,
      payment: 5100,
    });
    // 100 interest on 10,000, then 50 on the 5,000 left
    expect(projection).toEqual({
      months: ['2026-12', '2027-01'],
      owed: [5000, 0],
      payoffMonth: '2027-01',
      coversInterest: true,
      totalInterest: 100 + 50,
      interest: [100, 150],
    });
  });

  it('pays principal down evenly at a 0% rate', () => {
    const projection = projectPayoff({
      owed: 2500,
      currentMonth: '2026-11',
      annualRate: 0,
      payment: 1000,
    });
    expect(projection.owed).toEqual([1500, 500, 0]);
    expect(projection.totalInterest).toBe(0);
  });

  it('adds a lump sum to the first payment only', () => {
    const projection = projectPayoff({
      owed: 10000,
      currentMonth: '2026-11',
      annualRate: 12,
      payment: 1100,
      extra: 6000,
      extraKind: 'lump-sum',
    });
    // 100 interest on 10,000 leaves 7,000 for principal, then the regular
    // payment covers 30, 19 and 8 interest on the rest
    expect(projection.owed).toEqual([3000, 1930, 849, 0]);
    expect(projection.totalInterest).toBe(100 + 30 + 19 + 8);
  });

  it('pays unpaid interest before principal, without charging interest on it', () => {
    const projection = projectPayoff({
      owed: 11000,
      unpaidInterest: 1000,
      currentMonth: '2026-11',
      annualRate: 12,
      payment: 600,
    });
    // 100 interest on 10,000 each month leaves 500 for unpaid interest, then
    // principal starts to fall
    expect(projection.owed.slice(0, 3)).toEqual([10500, 10000, 9500]);
    expect(projection.interest.slice(0, 3)).toEqual([600, 1200, 1300]);
  });

  it('never pays off when the payment only covers interest', () => {
    const projection = projectPayoff({
      owed: 10000,
      currentMonth: '2026-11',
      annualRate: 12,
      payment: 100,
    });
    expect(projection.payoffMonth).toBeNull();
    expect(projection.totalInterest).toBeNull();
    expect(projection.months).toEqual([]);
  });
});

describe('computeLoanPayoff', () => {
  const sums = [
    { month: '2026-01', amount: -12000 },
    ...['02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map(
      month => ({ month: `2026-${month}`, amount: 1000 }),
    ),
  ];
  const range = { start: '2026-09', end: '2026-11', currentMonth: '2026-11' };

  it('reports history and principal paid without loan terms', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: null,
      minimumPayment: null,
    });
    expect(data.history).toEqual([4000, 3000, 2000]);
    expect(data.owed).toBe(2000);
    expect(data.base).toBeNull();
    expect(data.withExtra).toBeNull();
  });

  it('projects from the minimum payment, whatever was paid recently', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: 12,
      minimumPayment: 520,
    });
    // 20 interest on 2,000 leaves 500 for principal; as interest shrinks, more
    // of each payment goes to principal
    expect(data.base?.owed).toEqual([1500, 995, 485, 0]);
    expect(data.base?.payoffMonth).toBe('2027-03');
  });

  it('needs both a rate and a minimum payment to project', () => {
    for (const terms of [
      { annualRate: null, minimumPayment: 520 },
      { annualRate: 12, minimumPayment: null },
      { annualRate: 12, minimumPayment: 0 },
    ]) {
      expect(computeLoanPayoff({ sums, ...range, ...terms }).base).toBeNull();
    }
  });

  it('projects a second payoff with an extra payment', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: 12,
      minimumPayment: 520,
      extra: 1500,
    });
    expect(data.withExtra?.payoffMonth).toBe('2026-12');
  });

  it('projects a second payoff with a lump sum', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: 0,
      minimumPayment: 500,
      extra: 800,
      extraKind: 'lump-sum',
    });
    expect(data.base?.owed).toEqual([1500, 1000, 500, 0]);
    expect(data.withExtra?.owed).toEqual([700, 200, 0]);
  });

  it('schedules from the start at the regular payment alone', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: 0,
      minimumPayment: 500,
    });
    // 12,000 owed at the end of January, paid down 500 a month with no extra
    expect(data.start).toEqual({
      month: '2026-01',
      owed: 12000,
      principal: 12000,
    });
    expect(data.original?.months[0]).toBe('2026-02');
    expect(data.original?.payoffMonth).toBe('2028-01');
  });

  it('has no original schedule without loan terms', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: null,
      minimumPayment: null,
    });
    expect(data.start).toEqual({
      month: '2026-01',
      owed: 12000,
      principal: 12000,
    });
    expect(data.original).toBeNull();
  });

  it('estimates interest paid from the start of the loan', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: 12,
      minimumPayment: 520,
    });
    // 1% a month on what was owed going in: 120 on the 12,000 going into
    // February, down to 50 going into September (680 in all), then 40, 30
    expect(data.historyInterest).toEqual([680, 720, 750]);
    expect(data.interestToDate).toBe(750);
  });

  it('has no projection once the loan is paid off', () => {
    const data = computeLoanPayoff({
      sums: [...sums, { month: '2026-11', amount: 2000 }],
      ...range,
      annualRate: 5,
      minimumPayment: 520,
    });
    expect(data.owed).toBe(0);
    expect(data.base).toBeNull();
  });
});

describe('asOfMonth', () => {
  it('moves past the current month for later cleared transactions', () => {
    const sums = [
      { month: '2026-01', amount: -1000 },
      { month: '2027-03', amount: 500 },
    ];
    expect(asOfMonth(sums, '2026-11')).toBe('2027-03');
    expect(asOfMonth(sums.slice(0, 1), '2026-11')).toBe('2026-11');
  });
});

describe('extraForTarget', () => {
  const loan = {
    owed: 100000,
    currentMonth: '2026-11',
    annualRate: 6,
    payment: 2000,
  };

  it('finds the smallest extra that reaches the target', () => {
    const extra = extraForTarget({ ...loan, targetMonth: '2027-12' });
    const payoffAt = (amount: number) =>
      projectPayoff({ ...loan, payment: loan.payment + amount }).payoffMonth;
    expect(payoffAt(extra)! <= '2027-12').toBe(true);
    expect(payoffAt(extra - 1)! > '2027-12').toBe(true);
  });

  it('finds the smallest lump sum that reaches the target', () => {
    const extra = extraForTarget({
      ...loan,
      targetMonth: '2027-12',
      extraKind: 'lump-sum',
    });
    const payoffAt = (amount: number) =>
      projectPayoff({ ...loan, extra: amount, extraKind: 'lump-sum' })
        .payoffMonth;
    expect(payoffAt(extra)! <= '2027-12').toBe(true);
    expect(payoffAt(extra - 1)! > '2027-12').toBe(true);
  });

  it('is 0 when the payment already reaches the target', () => {
    const { payoffMonth } = projectPayoff(loan);
    expect(extraForTarget({ ...loan, targetMonth: payoffMonth! })).toBe(0);
  });

  it('pays everything next month for a target that has passed', () => {
    const extra = extraForTarget({ ...loan, targetMonth: '2026-06' });
    expect(
      projectPayoff({ ...loan, payment: loan.payment + extra }).payoffMonth,
    ).toBe('2026-12');
  });
});

describe('interestSavedOf', () => {
  const terms = { annualRate: 12, minimumPayment: 100_000 };

  it('counts what paying ahead of the original schedule saved', () => {
    const sums = [
      { month: '2026-01', amount: -1_000_000 },
      // A large extra payment of principal
      { month: '2026-02', amount: 500_000 },
    ];
    const data = computeLoanPayoff({
      sums,
      start: '2026-01',
      end: '2026-02',
      currentMonth: '2026-02',
      ...terms,
    });
    expect(interestSavedOf(data)).toBeGreaterThan(0);
  });

  it('shows nothing when the loan fell behind its schedule', () => {
    // Twelve months without any principal paid, like forbearance
    const sums = [{ month: '2025-01', amount: -1_000_000 }];
    const data = computeLoanPayoff({
      sums,
      start: '2025-01',
      end: '2026-01',
      currentMonth: '2026-01',
      ...terms,
    });
    expect(
      data.original!.totalInterest! -
        (data.interestToDate! + data.base!.totalInterest!),
    ).toBeLessThan(0);
    expect(interestSavedOf(data)).toBeNull();
  });

  it('shows nothing once more was borrowed', () => {
    const sums = [
      { month: '2026-01', amount: -1_000_000 },
      { month: '2026-02', amount: 20_000 },
      { month: '2026-03', amount: -1_000_000 },
    ];
    const data = computeLoanPayoff({
      sums,
      start: '2026-01',
      end: '2026-04',
      currentMonth: '2026-04',
      ...terms,
    });
    expect(data.borrowedAgain).toBe(true);
    expect(interestSavedOf(data)).toBeNull();
  });

  it('compares the extra with the regular payment when there is extra', () => {
    const data = computeLoanPayoff({
      sums: [{ month: '2026-01', amount: -1_000_000 }],
      start: '2026-01',
      end: '2026-01',
      currentMonth: '2026-01',
      ...terms,
      extra: 50_000,
    });
    expect(interestSavedOf(data)).toBe(
      data.base!.totalInterest! - data.withExtra!.totalInterest!,
    );
  });
});

describe('paidToDate', () => {
  it('counts principal paid since the loan began, not new borrowing', () => {
    // A student loan drawn twice, with a payment after each draw
    const sums = [
      { month: '2026-01', amount: -1_000_000 },
      { month: '2026-02', amount: 20_000 },
      { month: '2026-09', amount: -1_000_000 },
      { month: '2026-10', amount: 20_000 },
    ];
    const data = computeLoanPayoff({
      sums,
      start: '2026-06',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: 5,
      minimumPayment: 20_000,
    });
    expect(data.paidToDate).toBe(40_000);
    expect(data.borrowedAgain).toBe(true);
  });

  it("is 0 in the loan's first month", () => {
    const data = computeLoanPayoff({
      sums: [{ month: '2026-01', amount: -1_000_000 }],
      start: '2026-01',
      end: '2026-01',
      currentMonth: '2026-01',
      annualRate: 5,
      minimumPayment: 20_000,
    });
    expect(data.paidToDate).toBe(0);
    expect(data.borrowedAgain).toBe(false);
  });
});

describe('unpaid interest', () => {
  const terms = { annualRate: 12, minimumPayment: 50_000 };

  it('grows with interest and is paid before principal', () => {
    // 1,000,000 of principal and 20,000 of unpaid interest
    const data = computeLoanPayoff({
      sums: [
        { month: '2026-01', amount: -1_020_000 },
        // Interest charged with nothing paid
        { month: '2026-02', amount: -10_000 },
        // 25,000 and then 35,000 paid, less 10,000 interest each
        { month: '2026-03', amount: 15_000 },
        { month: '2026-04', amount: 25_000 },
      ],
      start: '2026-01',
      end: '2026-04',
      currentMonth: '2026-04',
      principal: [{ amount: 1_000_000, month: '2026-01' }],
      ...terms,
    });
    expect(data.owed).toBe(990_000);
    expect(data.unpaidInterest).toBe(0);
    expect(data.historyPrincipalPaid).toEqual([0, 0, 0, 10_000]);
    expect(data.paidToDate).toBe(10_000);
    expect(data.borrowedAgain).toBe(false);
    // Everything paid that wasn't principal: 60,000 - 10,000
    expect(data.historyInterest).toEqual([0, 0, 25_000, 50_000]);
  });

  it('is right when a payment lands in the month it was entered', () => {
    const data = computeLoanPayoff({
      sums: [{ month: '2026-01', amount: -1_015_000 }],
      start: '2026-01',
      end: '2026-01',
      currentMonth: '2026-01',
      principal: [{ amount: 1_000_000, month: '2026-01' }],
      ...terms,
    });
    expect(data.unpaidInterest).toBe(15_000);
    // 10,000 of the 50,000 is interest on principal alone
    expect(data.base?.owed[0]).toBe(1_015_000 - 40_000);
  });

  it("doesn't count as principal paid when it's split out later", () => {
    const data = computeLoanPayoff({
      sums: [
        { month: '2026-01', amount: -1_000_000 },
        { month: '2026-02', amount: 100_000 },
        { month: '2026-04', amount: 50_000 },
      ],
      start: '2026-01',
      end: '2026-04',
      currentMonth: '2026-04',
      principal: [{ amount: 870_000, month: '2026-03' }],
      ...terms,
    });
    // 30,000 of April's 50,000 went to unpaid interest, and all of
    // February's, since interest was still unpaid after it
    expect(data.paidToDate).toBe(20_000);
    expect(data.unpaidInterest).toBe(0);
  });

  it('can be added to principal after the balance was once lower', () => {
    const data = computeLoanPayoff({
      sums: [
        { month: '2026-01', amount: -1_000_000 },
        { month: '2026-02', amount: -50_000 },
      ],
      start: '2026-01',
      end: '2026-02',
      currentMonth: '2026-02',
      principal: [{ amount: 1_050_000, month: '2026-02' }],
      ...terms,
    });
    expect(data.unpaidInterest).toBe(0);
  });

  it('keeps what was paid before when it is corrected', () => {
    const sums = [
      { month: '2026-01', amount: -1_020_000 },
      { month: '2026-02', amount: 50_000 },
      { month: '2026-03', amount: -10_000 },
    ];
    const entered = [{ month: '2026-01', amount: 1_000_000 }];
    const range = { start: '2026-01', end: '2026-03', currentMonth: '2026-03' };
    const before = computeLoanPayoff({
      sums,
      ...range,
      principal: entered,
      ...terms,
    });
    expect(before.paidToDate).toBe(30_000);
    expect(before.unpaidInterest).toBe(10_000);

    // 100 more is unpaid than thought, then all of it is added to principal
    for (const [unpaid, netPaid] of [
      [10_100, 30_100],
      [0, 20_000],
    ]) {
      const after = computeLoanPayoff({
        sums,
        ...range,
        principal: enterPrincipal(entered, {
          month: '2026-03',
          amount: 980_000 - unpaid,
        }),
        ...terms,
      });
      expect(after.unpaidInterest).toBe(unpaid);
      expect(after.netPrincipalPaid).toBe(netPaid);
      expect(after.historyPrincipalPaid.slice(0, 2)).toEqual(
        before.historyPrincipalPaid.slice(0, 2),
      );
      // February's interest and 20,000 unpaid; none was paid in March
      expect(after.historyInterest[1]).toBe(before.historyInterest[1]);
      expect(after.interestToDate).toBeLessThanOrEqual(before.interestToDate!);
    }
  });

  it('replaces an entry made earlier in the same month', () => {
    expect(
      enterPrincipal(
        [
          { month: '2026-01', amount: 1 },
          { month: '2026-02', amount: 2 },
        ],
        { month: '2026-02', amount: 3 },
      ),
    ).toEqual([
      { month: '2026-01', amount: 1 },
      { month: '2026-02', amount: 3 },
    ]);
  });

  it("doesn't count interest as paid when it's entered late", () => {
    const data = computeLoanPayoff({
      sums: [
        { month: '2026-01', amount: -1_000_000 },
        // A year's interest at once, with nothing paid
        { month: '2027-01', amount: -120_000 },
      ],
      start: '2026-01',
      end: '2027-01',
      currentMonth: '2027-01',
      principal: [{ month: '2026-01', amount: 1_000_000 }],
      ...terms,
    });
    expect(data.interestToDate).toBe(0);
  });

  it('is never more than what is owed after overpaying', () => {
    expect(
      unpaidInterestAt(
        [
          { month: '2026-01', amount: -100_000 },
          { month: '2026-02', amount: 105_000 },
          { month: '2026-03', amount: -15_000 },
        ],
        '2026-03',
        [{ month: '2026-01', amount: 100_000 }],
      ),
    ).toEqual({ owed: 10_000, unpaidInterest: 10_000 });
  });

  it('matches a loan paid interest first, entered any time before it caught up', () => {
    // Interest is posted each month; payments miss some months
    const payments = [0, 0, 30_000, 0, 45_000, 60_000, 0, 50_000, 70_000];
    let principal = 1_000_000;
    let unpaid = 40_000;
    let interestPaid = 0;
    const sums = [{ month: '2026-01', amount: -1_040_000 }];
    const ledger = [{ month: '2026-01', principal, unpaid, interestPaid }];
    payments.forEach((payment, i) => {
      const interest = Math.round(principal / 100);
      const toInterest = Math.min(payment, unpaid + interest);
      unpaid += interest - toInterest;
      principal -= payment - toInterest;
      interestPaid += toInterest;
      const month = `2026-${String(i + 2).padStart(2, '0')}`;
      sums.push({ month, amount: payment - interest });
      ledger.push({ month, principal, unpaid, interestPaid });
    });
    const last = ledger.at(-1)!;
    for (const entry of ledger.filter(row => row.principal === 1_000_000)) {
      const data = computeLoanPayoff({
        sums,
        start: '2026-01',
        end: last.month,
        currentMonth: last.month,
        principal: [{ month: entry.month, amount: entry.principal }],
        ...terms,
      });
      expect(data.unpaidInterest).toBe(last.unpaid);
      expect(data.historyPrincipalPaid).toEqual(
        ledger.map(row => 1_000_000 - row.principal),
      );
      expect(data.historyInterest).toEqual(ledger.map(row => row.interestPaid));
    }
  });

  it('is only split out for loans, not mortgages', () => {
    const loan_principal = [{ month: '2026-01', amount: 5 }];
    expect(loanPrincipalOf({ kind: 'loan', loan_principal })).toBe(
      loan_principal,
    );
    expect(loanPrincipalOf({ kind: 'mortgage', loan_principal })).toBeNull();
  });
});

describe('payoffProblemOf', () => {
  const loan = { owed: 30_000_000, currentMonth: '2026-11', annualRate: 6 };

  it("says the payment doesn't cover the interest when it doesn't", () => {
    // 6% of 300,000 is 1,500 a month in interest
    const base = projectPayoff({ ...loan, payment: 150_000 });
    expect(base.coversInterest).toBe(false);
    expect(payoffProblemOf(base)).toBe(
      "Your payment doesn't cover the interest.",
    );
  });

  it('says it runs past 50 years when the payment barely covers interest', () => {
    const base = projectPayoff({ ...loan, payment: 150_100 });
    expect(base.payoffMonth).toBeNull();
    expect(base.coversInterest).toBe(true);
    expect(base.months).toHaveLength(600);
    expect(payoffProblemOf(base)).toBe(
      "At this payment it won't be paid off within 50 years.",
    );
  });

  it('has no problem when the loan gets paid off', () => {
    expect(payoffProblemOf(projectPayoff({ ...loan, payment: 200_000 }))).toBe(
      null,
    );
    expect(payoffProblemOf(null)).toBeNull();
  });
});
