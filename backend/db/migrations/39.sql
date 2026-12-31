-- [claude comment] Migration 39: a page saved from the browser extension gets its row (and its /books/:id link) at once, before the server has made it into a book - s3_key and size_bytes stay empty until then
ALTER TABLE pdf ALTER COLUMN s3_key DROP NOT NULL;
ALTER TABLE pdf ALTER COLUMN size_bytes DROP NOT NULL;
