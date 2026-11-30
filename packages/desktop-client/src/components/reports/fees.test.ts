import { generateAccount } from '@actual-app/core/mocks';
import type { AccountEntity } from '@actual-app/core/types/models';

import { feeRateFrom, feeRateOf } from './fees';

function account(fields: Partial<AccountEntity>): AccountEntity {
  return { ...generateAccount('401(k)'), ...fields };
}

describe('feeRateFrom', () => {
  it('measures fees against the average balance', () => {
    // 250 of fees on a balance going from 90,000 to 110,000
    expect(
      feeRateFrom({
        fees: 250_00,
        startBalance: 90_000_00,
        endBalance: 110_000_00,
      }),
    ).toBe(0.25);
  });

  it('rounds to a hundredth of a percent', () => {
    expect(
      feeRateFrom({ fees: 123_00, startBalance: 0, endBalance: 100_000_00 }),
    ).toBe(0.25);
  });

  it('is 0 without fees or a positive balance', () => {
    expect(feeRateFrom({ fees: 0, startBalance: 1, endBalance: 1 })).toBe(0);
    expect(feeRateFrom({ fees: 100, startBalance: 0, endBalance: 0 })).toBe(0);
  });
});

describe('feeRateOf', () => {
  it('prefers a set rate', () => {
    expect(feeRateOf(account({ fee_rate: 0.5, fee_payee: 'fees' }), 0.2)).toBe(
      0.5,
    );
  });

  it('follows the recent rate with a fee payee', () => {
    expect(feeRateOf(account({ fee_payee: 'fees' }), 0.2)).toBe(0.2);
  });

  it('is 0 without a fee payee or a set rate', () => {
    expect(feeRateOf(account({}), 0.2)).toBe(0);
  });
});
