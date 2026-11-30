import { generateAccount } from '@actual-app/core/mocks';
import type { AccountEntity } from '@actual-app/core/types/models';

import { projectedWithdrawal } from './withdrawal';

function account(fields: Partial<AccountEntity>): AccountEntity {
  return { ...generateAccount('401(k)'), ...fields };
}

describe('projectedWithdrawal', () => {
  it('draws 4% when no rate is set', () => {
    const result = projectedWithdrawal(
      account({ kind: 'investment' }),
      100_000_00,
    );
    expect(result).toEqual({
      yearly: 4_000_00,
      withdrawalRate: 4,
      rothShare: 0,
      taxedShare: 0,
      taxRate: null,
    });
  });

  it('taxes a traditional 401(k) in full', () => {
    const result = projectedWithdrawal(
      account({ kind: '401k', withdrawal_rate: 5, withdrawal_tax_rate: 20 }),
      100_000_00,
    );
    expect(result.yearly).toBe(4_000_00);
  });

  it('taxes only the traditional share of a mixed 401(k)', () => {
    const result = projectedWithdrawal(
      account({ kind: '401k', roth_share: 40, withdrawal_tax_rate: 25 }),
      100_000_00,
    );
    // 4,000 drawn, 15% of it lost to tax (25% on the 60% that's traditional)
    expect(result.yearly).toBe(3_400_00);
    expect(result.taxedShare).toBe(60);
  });

  it("doesn't tax an all-Roth 401(k) or an investment account", () => {
    expect(
      projectedWithdrawal(
        account({ kind: '401k', roth_share: 100, withdrawal_tax_rate: 25 }),
        100_000_00,
      ).yearly,
    ).toBe(4_000_00);
    expect(
      projectedWithdrawal(
        account({ kind: 'investment', withdrawal_tax_rate: 25 }),
        100_000_00,
      ).yearly,
    ).toBe(4_000_00);
  });

  it('draws nothing at a withdrawal rate of 0', () => {
    expect(
      projectedWithdrawal(
        account({ kind: '401k', withdrawal_rate: 0 }),
        100_000_00,
      ).yearly,
    ).toBe(0);
  });
});
