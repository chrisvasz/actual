BEGIN TRANSACTION;

-- The payee a 401(k)'s or investment account's fees are charged under, and
-- the yearly fee rate its projection takes off the return, as a percentage
-- like 0.25. A null rate follows the fees charged over the last 12 months.
ALTER TABLE accounts ADD COLUMN fee_payee TEXT DEFAULT NULL;
ALTER TABLE accounts ADD COLUMN fee_rate REAL DEFAULT NULL;

COMMIT;
