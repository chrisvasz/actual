BEGIN TRANSACTION;

-- What an employer adds to a 401(k) for each dollar contributed, as a
-- percentage like 50 for 50 cents on the dollar. Null leaves it unset, no
-- match.
ALTER TABLE accounts ADD COLUMN employer_match REAL DEFAULT NULL;

COMMIT;
