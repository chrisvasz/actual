BEGIN TRANSACTION;

-- A loan's annual interest rate as a percentage (6.25 for 6.25%), and its
-- required monthly payment in integer cents. Both are null when not set.
ALTER TABLE accounts ADD COLUMN interest_rate REAL DEFAULT NULL;
ALTER TABLE accounts ADD COLUMN minimum_payment INTEGER DEFAULT NULL;

COMMIT;
