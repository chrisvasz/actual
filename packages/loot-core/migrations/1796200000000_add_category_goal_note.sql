BEGIN TRANSACTION;

-- A free-text note on a category's goal, such as what it's saving for.
-- Null when not set.
ALTER TABLE categories ADD COLUMN goal_note TEXT DEFAULT NULL;

COMMIT;
