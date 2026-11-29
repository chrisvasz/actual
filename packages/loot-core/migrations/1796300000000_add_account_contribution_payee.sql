BEGIN TRANSACTION;

-- The payee a 401(k)'s own contributions come from, like an employer's
-- payroll, so an employer match paid by another payee isn't counted toward
-- the limit. Null counts every deposit.
ALTER TABLE accounts ADD COLUMN contribution_payee TEXT DEFAULT NULL;

COMMIT;
