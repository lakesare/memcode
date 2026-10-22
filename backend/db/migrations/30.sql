-- [claude comment] Migration 30: the order of books in the library, set by dragging them - higher is nearer the top; a new book gets the current time, so it lands on top
ALTER TABLE pdf ADD COLUMN position DOUBLE PRECISION NOT NULL DEFAULT extract(epoch from now());
-- [claude comment] books keep the order they had (most recently opened first)
UPDATE pdf SET position = extract(epoch from last_opened_at);
-- [claude comment] the library opens on the leftmost folder now, there's no default folder to choose
ALTER TABLE pdf_folder DROP COLUMN is_default;
