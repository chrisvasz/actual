import {
  asOfMonth,
  computeLoanPayoff,
  extraForTarget,
  owedAtMonthEnds,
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
      payoffMonth: '2027-01',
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

  it('schedules from the start at the regular payment alone', () => {
    const data = computeLoanPayoff({
      sums,
      ...range,
      annualRate: 0,
      minimumPayment: 500,
    });
    // 12,000 owed at the end of January, paid down 500 a month with no extra
    expect(data.start).toEqual({ month: '2026-01', owed: 12000 });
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
    expect(data.start).toEqual({ month: '2026-01', owed: 12000 });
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
