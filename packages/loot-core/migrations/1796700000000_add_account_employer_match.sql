BEGIN TRANSACTION;

-- What an employer is expected to put into a 401(k) each year, in integer
-- cents. Null follows the match deposited over the last 12 months.
ALTER TABLE accounts ADD COLUMN employer_match INTEGER DEFAULT NULL;

COMMIT;
