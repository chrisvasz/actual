import * as nativeFs from 'fs';
import * as path from 'path';

import SQL from 'better-sqlite3';

const MIGRATION = path.join(
  __dirname,
  '../../../migrations/1796100000000_add_account_kind.sql',
);

describe('1796100000000_add_account_kind', () => {
  it('makes accounts already given loan terms loans, and leaves others standard', () => {
    const db = new SQL(':memory:');
    // The accounts table as the migration before it leaves it
    db.exec(
      `CREATE TABLE accounts (id TEXT PRIMARY KEY, interest_rate REAL, minimum_payment INTEGER);
       INSERT INTO accounts VALUES ('both', 6.5, 150000);
       INSERT INTO accounts VALUES ('rate-only', 4, NULL);
       INSERT INTO accounts VALUES ('payment-only', NULL, 20000);
       INSERT INTO accounts VALUES ('checking', NULL, NULL);`,
    );

    db.exec(nativeFs.readFileSync(MIGRATION, 'utf8'));

    expect(
      db.prepare('SELECT id, kind FROM accounts ORDER BY id').all(),
    ).toEqual([
      { id: 'both', kind: 'loan' },
      { id: 'checking', kind: null },
      { id: 'payment-only', kind: 'loan' },
      { id: 'rate-only', kind: 'loan' },
    ]);
    db.close();
  });
});
