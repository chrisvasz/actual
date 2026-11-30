BEGIN TRANSACTION;

-- The yearly share of a 401(k)'s, HSA's or investment account's projected
-- balance it's planned to draw in retirement, as a percentage like 4. Null
-- falls back to the 4% rule.
ALTER TABLE accounts ADD COLUMN withdrawal_rate REAL DEFAULT NULL;

COMMIT;
