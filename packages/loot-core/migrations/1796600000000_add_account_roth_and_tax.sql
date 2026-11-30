BEGIN TRANSACTION;

-- Whether a 401(k) is a Roth one, whose withdrawals in retirement are
-- tax-free, and for a traditional one the share of each withdrawal expected
-- to go to income tax, as a percentage like 15. Null leaves the rate unset.
ALTER TABLE accounts ADD COLUMN roth INTEGER DEFAULT 0;
ALTER TABLE accounts ADD COLUMN withdrawal_tax_rate REAL DEFAULT NULL;

COMMIT;
