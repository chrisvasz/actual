import { NO_PAYEE_ID, UNCATEGORIZED_ID } from './spendingFlows';
import { spendingLink } from './spendingLinks';

const range = { firstMonth: '2026-01', lastMonth: '2026-03' };
const dates = {
  field: 'date',
  op: 'isbetween',
  value: { num1: '2026-01-01', num2: '2026-03-31' },
  type: 'date',
};
const notTransfers = {
  field: 'transfer',
  op: 'is',
  value: false,
  type: 'boolean',
};

describe('spendingLink', () => {
  it('opens a category on budget, without transfers or tax payees', () => {
    expect(
      spendingLink({
        ...range,
        category: 'food',
        payee: null,
        notCounted: ['salary'],
        taxPayees: ['irs'],
      }),
    ).toEqual({
      path: '/accounts/onbudget',
      filterConditions: [
        dates,
        { field: 'category', op: 'is', value: 'food', type: 'id' },
        { field: 'payee', op: 'notOneOf', value: ['irs'], type: 'id' },
        notTransfers,
      ],
    });
  });

  it('leaves out the tax payees only when there are some', () => {
    const link = spendingLink({
      ...range,
      category: 'food',
      payee: null,
      notCounted: [],
      taxPayees: [],
    });
    expect(link?.filterConditions.map(c => c.field)).toEqual([
      'date',
      'category',
      'transfer',
    ]);
  });

  it('opens a payee without the categories that are not spending', () => {
    expect(
      spendingLink({
        ...range,
        category: null,
        payee: 'grocer',
        notCounted: ['salary', 'church'],
        taxPayees: ['irs'],
      }),
    ).toEqual({
      path: '/accounts/onbudget',
      filterConditions: [
        dates,
        { field: 'payee', op: 'is', value: 'grocer', type: 'id' },
        {
          field: 'category',
          op: 'notOneOf',
          value: ['salary', 'church'],
          type: 'id',
        },
      ],
    });
  });

  it('opens a payee within a category', () => {
    const link = spendingLink({
      ...range,
      category: 'food',
      payee: 'grocer',
      notCounted: ['salary'],
      taxPayees: ['irs'],
    });
    expect(link?.filterConditions).toEqual([
      dates,
      { field: 'category', op: 'is', value: 'food', type: 'id' },
      { field: 'payee', op: 'is', value: 'grocer', type: 'id' },
    ]);
  });

  it('opens uncategorized spending as money going out', () => {
    expect(
      spendingLink({
        ...range,
        category: UNCATEGORIZED_ID,
        payee: 'grocer',
        notCounted: [],
        taxPayees: [],
      }),
    ).toEqual({
      path: '/accounts/uncategorized',
      filterConditions: [
        dates,
        { field: 'payee', op: 'is', value: 'grocer', type: 'id' },
        {
          field: 'amount',
          op: 'gt',
          value: 0,
          options: { outflow: true },
          type: 'number',
        },
        notTransfers,
      ],
    });
  });

  it('has no link for spending without a payee', () => {
    expect(
      spendingLink({
        ...range,
        category: 'food',
        payee: NO_PAYEE_ID,
        notCounted: [],
        taxPayees: [],
      }),
    ).toBeNull();
  });
});
