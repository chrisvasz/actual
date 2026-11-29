BEGIN TRANSACTION;

-- What kind of account it is, which picks the panel its page shows: 'loan',
-- '401k' or 'hsa'. Null for a standard account.
ALTER TABLE accounts ADD COLUMN kind TEXT DEFAULT NULL;

-- The yearly limit on contributions to a 401(k) or HSA, in integer cents.
-- Null when not set.
ALTER TABLE accounts ADD COLUMN contribution_limit INTEGER DEFAULT NULL;

-- Accounts already given loan terms are loans
UPDATE accounts SET kind = 'loan'
  WHERE interest_rate IS NOT NULL OR minimum_payment IS NOT NULL;

COMMIT;
