BEGIN TRANSACTION;

-- The payee a 401(k)'s employer match is deposited from, so the match the
-- projection starts from counts only that payee's deposits. Null leaves it
-- unset, with no match found.
ALTER TABLE accounts ADD COLUMN match_payee TEXT DEFAULT NULL;

COMMIT;
