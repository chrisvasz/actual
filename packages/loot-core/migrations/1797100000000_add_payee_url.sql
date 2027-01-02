BEGIN TRANSACTION;

-- The payee's web page, such as a store's order history, as an http(s) URL.
ALTER TABLE payees ADD COLUMN url TEXT DEFAULT NULL;

COMMIT;
