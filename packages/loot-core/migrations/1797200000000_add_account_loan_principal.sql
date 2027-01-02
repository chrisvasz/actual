BEGIN TRANSACTION;

-- How much of what's owed on a loan was principal, in integer cents, as of
-- the end of a month, like 2027-01. The rest was unpaid interest. Both are
-- null when the whole balance is principal.
ALTER TABLE accounts ADD COLUMN loan_principal INTEGER DEFAULT NULL;
ALTER TABLE accounts ADD COLUMN loan_principal_month TEXT DEFAULT NULL;

COMMIT;
