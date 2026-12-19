import type { PayeeEntity } from '@actual-app/core/types/models';

import { findMatchingPayee } from './findMatchingPayee';

function payee(name: string, transfer_acct?: string): PayeeEntity {
  return { id: name, name, transfer_acct } as PayeeEntity;
}

const payees = [
  payee('Blue Bottle'),
  payee("Joe's Coffee Roasters"),
  payee('Gift'),
  payee('Coffee'),
  payee('Checking', 'acct-1'),
];

describe('findMatchingPayee', () => {
  it('matches the same name ignoring case, accents and punctuation', () => {
    expect(findMatchingPayee('joes coffee roasters', payees)).toEqual({
      payee: payees[1],
      isExact: true,
    });
    expect(findMatchingPayee('BLUE BOTTLE', payees)?.isExact).toBe(true);
  });

  it('matches when one name starts with the words of the other', () => {
    expect(findMatchingPayee('Blue Bottle Coffee', payees)).toEqual({
      payee: payees[0],
      isExact: false,
    });
    expect(findMatchingPayee("Joe's Coffee", payees)?.payee).toBe(payees[1]);
  });

  it('does not match on a later word or a part of a word', () => {
    expect(findMatchingPayee('Corner Coffee', payees)).toBeNull();
    expect(findMatchingPayee('Blue Bottles', payees)).toBeNull();
  });

  it('ignores short one-word names and transfer payees', () => {
    expect(findMatchingPayee('Gift Shop', payees)).toBeNull();
    expect(findMatchingPayee('Checking', payees)).toBeNull();
  });

  it('prefers an exact match, then the most shared words', () => {
    const list = [
      payee('Blue'),
      payee('Blue Bottle Coffee'),
      payee('Blue Bottle'),
    ];
    expect(findMatchingPayee('Blue Bottle', list)?.payee).toBe(list[2]);
    expect(findMatchingPayee('Blue Bottle Coffee Oakland', list)?.payee).toBe(
      list[1],
    );
  });
});
