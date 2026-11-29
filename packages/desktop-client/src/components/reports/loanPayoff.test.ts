import {
  computeLoanPayoff,
  estimatePayment,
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

describe('estimatePayment', () => {
  it('takes the median principal, ignoring a lump sum and a skipped month', () => {
    expect(estimatePayment([10000, 9000, 9000, 8000, 3000, 2000], null)).toBe(
      1000,
    );
  });

  it('adds back interest on what was owed going in', () => {
    // 12% a year is 1% a month: 100 interest on 10,000
    expect(estimatePayment([10000, 9000], 12)).toBe(1100);
  });

  it('is null without any principal paid down', () => {
    expect(estimatePayment([10000, 10000, 11000], 5)).toBeNull();
    expect(estimatePayment([], null)).toBeNull();
  });
});

describe('projectPayoff', () => {
  it('pays principal down linearly without a rate', () => {
    const projection = projectPayoff({
      owed: 2500,
      currentMonth: '2026-11',
      annualRate: null,
      payment: 1000,
    });
    expect(projection).toEqual({
      months: ['2026-12', '2027-01', '2027-02'],
      owed: [1500, 500, 0],
      payoffMonth: '2027-02',
      totalInterest: null,
    });
  });

  it('charges interest before principal with a rate', () => {
    const projection = projectPayoff({
      owed: 10000,
      currentMonth: '2026-11',
      annualRate: 12,
      payment: 5100,
    });
    // 100 interest on 10,000, then 50 on the 5,000 left
    expect(projection.owed).toEqual([5000, 0]);
    expect(projection.payoffMonth).toBe('2027-01');
    expect(projection.totalInterest).toBe(100 + 50);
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

  it('reports history, principal paid and the payoff month', () => {
    const data = computeLoanPayoff({
      sums,
      start: '2026-09',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: null,
    });
    expect(data.history).toEqual([4000, 3000, 2000]);
    expect(data.owed).toBe(2000);
    expect(data.paidInRange).toBe(3000);
    expect(data.payment).toBe(1000);
    expect(data.base?.payoffMonth).toBe('2027-01');
    expect(data.withExtra).toBeNull();
  });

  it('leaves new borrowing out of principal paid', () => {
    const data = computeLoanPayoff({
      sums,
      start: '2025-12',
      end: '2026-03',
      currentMonth: '2026-11',
      annualRate: null,
    });
    expect(data.history).toEqual([0, 12000, 11000, 10000]);
    expect(data.paidInRange).toBe(2000);
  });

  it('projects at the minimum payment when recent payments are above it', () => {
    const data = computeLoanPayoff({
      sums,
      start: '2026-09',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: 12,
      minimumPayment: 500,
    });
    expect(data.paymentSource).toBe('recent');
    // 1,000 principal plus 1% interest on 9,000 down to 4,000 owed going in;
    // the median of 1,090 … 1,040
    expect(data.payment).toBe(1065);
    expect(data.atMinimum?.months.length).toBeGreaterThan(
      data.base!.months.length,
    );
  });

  it('falls back to the minimum payment without recent payments', () => {
    const data = computeLoanPayoff({
      sums: [{ month: '2026-01', amount: -10000 }],
      start: '2026-09',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: 12,
      minimumPayment: 5100,
    });
    expect(data.paymentSource).toBe('minimum');
    expect(data.base?.payoffMonth).toBe('2027-01');
    expect(data.atMinimum).toBeNull();
  });

  it('ignores the minimum payment without a rate', () => {
    const data = computeLoanPayoff({
      sums: [{ month: '2026-01', amount: -10000 }],
      start: '2026-09',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: null,
      minimumPayment: 5100,
    });
    expect(data.payment).toBeNull();
    expect(data.base).toBeNull();
  });

  it('projects a second payoff with an extra payment', () => {
    const data = computeLoanPayoff({
      sums,
      start: '2026-09',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: null,
      extra: 1000,
    });
    expect(data.withExtra?.payoffMonth).toBe('2026-12');
  });

  it('has no projection once the loan is paid off', () => {
    const data = computeLoanPayoff({
      sums: [...sums, { month: '2026-11', amount: 2000 }],
      start: '2026-09',
      end: '2026-11',
      currentMonth: '2026-11',
      annualRate: 5,
    });
    expect(data.owed).toBe(0);
    expect(data.base).toBeNull();
  });
});
