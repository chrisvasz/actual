BEGIN TRANSACTION;

-- How much of a 401(k) is Roth money, whose withdrawals in retirement are
-- tax-free, as a percentage like 39, and the share of each withdrawal from
-- the rest, the traditional money, expected to go to income tax, as a
-- percentage like 15. Null leaves each unset, a Roth share of none.
ALTER TABLE accounts ADD COLUMN roth_share REAL DEFAULT NULL;
ALTER TABLE accounts ADD COLUMN withdrawal_tax_rate REAL DEFAULT NULL;

COMMIT;
