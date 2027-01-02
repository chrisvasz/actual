import {
  asOfMonth,
  computeLoanPayoff,
  extraForTarget,
  interestSavedOf,
  loanPrincipalOf,
  owedAtMonthEnds,
  payoffProblemOf,
  projectPayoff,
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
      principal: [5000, 0],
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
    expect(projection.principal.slice(0, 3)).toEqual([10000, 10000, 9500]);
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
    expect(data.paidInRange).toBe(3000);
    expect(data.base).toBeNull();
    expect(data.withExtra).toBeNull();
  });

  it('leaves new borrowing out of principal paid', () => {
    const data = computeLoanPayoff({
      sums,
      start: '2025-12',
      end: '2026-03',
      currentMonth: '2026-11',
      annualRate: null,
      minimumPayment: null,
    });
    expect(data.history).toEqual([0, 12000, 11000, 10000]);
    expect(data.paidInRange).toBe(2000);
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
      principal: { amount: 1_000_000, month: '2026-01' },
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
      principal: { amount: 1_000_000, month: '2026-01' },
      ...terms,
    });
    expect(data.unpaidInterest).toBe(15_000);
    expect(data.base?.principal[0]).toBe(1_000_000 - 25_000);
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
      principal: { amount: 870_000, month: '2026-03' },
      ...terms,
    });
    // 30,000 of April's 50,000 went to unpaid interest
    expect(data.paidToDate).toBe(120_000);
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
      principal: { amount: 1_050_000, month: '2026-02' },
      ...terms,
    });
    expect(data.unpaidInterest).toBe(0);
  });

  it('is only split out for loans, not mortgages', () => {
    const split = { loan_principal: 5, loan_principal_month: '2026-01' };
    expect(loanPrincipalOf({ kind: 'loan', ...split })).toEqual({
      amount: 5,
      month: '2026-01',
    });
    expect(loanPrincipalOf({ kind: 'mortgage', ...split })).toBeNull();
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
