import * as db from '#server/db';

import { app } from './app';

beforeEach(global.emptyDatabase());

describe('accounts-get', () => {
  it('reads the kinds this version knows', async () => {
    for (const kind of ['loan', 'mortgage', '401k', 'hsa', 'investment']) {
      db.insertAccount({ id: kind, name: kind, kind });
    }
    const accounts = await app.handlers['accounts-get']();
    expect(accounts.map(account => account.kind).sort()).toEqual(
      ['401k', 'hsa', 'investment', 'loan', 'mortgage'].sort(),
    );
  });

  it('reads a kind from a newer version, or none, as a standard account', async () => {
    db.insertAccount({ id: 'future', name: 'Future', kind: 'annuity' });
    db.insertAccount({ id: 'plain', name: 'Plain' });

    const accounts = await app.handlers['accounts-get']();
    expect(accounts.map(account => account.kind)).toEqual([null, null]);
  });
});

describe('account-create', () => {
  it('saves the kind and its details with the account', async () => {
    const id = await app.handlers['account-create']({
      name: 'Car Loan',
      offBudget: true,
      details: { kind: 'loan', interest_rate: 6.5, minimum_payment: 45000 },
    });

    const account = (await app.handlers['accounts-get']()).find(
      account => account.id === id,
    );
    expect(account).toMatchObject({
      kind: 'loan',
      interest_rate: 6.5,
      minimum_payment: 45000,
    });
  });
});
