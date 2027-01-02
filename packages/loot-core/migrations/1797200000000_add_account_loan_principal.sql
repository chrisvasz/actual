BEGIN TRANSACTION;

-- How much of what's owed on a loan was principal at the end of a month, the
-- rest being unpaid interest, each time it was entered, oldest first: a JSON
-- array like [{"month":"2027-01","amount":2000000}], in integer cents. Null
-- when it was never entered, and the whole balance is principal.
ALTER TABLE accounts ADD COLUMN loan_principal TEXT DEFAULT NULL;

COMMIT;
