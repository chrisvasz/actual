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
