BEGIN TRANSACTION;

-- What a 401(k)'s or HSA's balance is projected to: the yearly return after
-- inflation as a percentage, the year it's projected to, and what's planned
-- to go in each year in integer cents. Null leaves each unset.
ALTER TABLE accounts ADD COLUMN expected_return REAL DEFAULT NULL;
ALTER TABLE accounts ADD COLUMN target_year INTEGER DEFAULT NULL;
ALTER TABLE accounts ADD COLUMN planned_contribution INTEGER DEFAULT NULL;

COMMIT;
