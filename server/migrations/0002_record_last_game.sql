-- The last game counted in each record. A result that is written a second time
-- (because the first write was not heard to succeed) is recognised by it and
-- counted once.
ALTER TABLE records ADD COLUMN last TEXT;
