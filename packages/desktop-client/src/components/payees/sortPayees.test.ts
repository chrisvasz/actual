import type { PayeeEntity } from '@actual-app/core/types/models';

import { nextPayeeSort, sortPayees } from './sortPayees';

const payee = (
  id: string,
  name: string,
  transferAcct: string | null = null,
): PayeeEntity => ({ id, name, transfer_acct: transferAcct }) as PayeeEntity;

const payees = [
  payee('t', 'Transfer', 'acct'),
  payee('b', 'beta'),
  payee('a', 'Alpha'),
  payee('c', 'Gamma'),
];
const lastUsed = new Map([
  ['a', '2026-01-05'],
  ['b', '2026-03-01'],
  ['t', '2026-12-01'],
]);

const ids = (list: PayeeEntity[]) => list.map(p => p.id);

describe('sortPayees', () => {
  it('sorts by name ignoring case, transfer payees last', () => {
    expect(
      ids(sortPayees(payees, { field: 'name', direction: 'asc' }, lastUsed)),
    ).toEqual(['a', 'b', 'c', 't']);
    expect(
      ids(sortPayees(payees, { field: 'name', direction: 'desc' }, lastUsed)),
    ).toEqual(['c', 'b', 'a', 't']);
  });

  it('sorts by last use, counting never-used payees as oldest', () => {
    expect(
      ids(
        sortPayees(payees, { field: 'last-used', direction: 'desc' }, lastUsed),
      ),
    ).toEqual(['b', 'a', 'c', 't']);
    expect(
      ids(
        sortPayees(payees, { field: 'last-used', direction: 'asc' }, lastUsed),
      ),
    ).toEqual(['c', 'a', 'b', 't']);
  });
});

describe('nextPayeeSort', () => {
  it('flips the direction of the same column', () => {
    expect(nextPayeeSort({ field: 'name', direction: 'asc' }, 'name')).toEqual({
      field: 'name',
      direction: 'desc',
    });
  });

  it('starts Last used with the most recent', () => {
    expect(
      nextPayeeSort({ field: 'name', direction: 'asc' }, 'last-used'),
    ).toEqual({ field: 'last-used', direction: 'desc' });
  });
});
