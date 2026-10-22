-- [claude comment] Migration 28: epub marks and the reading position are stored against the book's text (chapter + character offsets), so they survive laying the book out for another screen or text size
ALTER TABLE pdf_highlight ADD COLUMN anchor JSONB;
ALTER TABLE pdf_bookmark ADD COLUMN anchor JSONB;
ALTER TABLE pdf ADD COLUMN current_anchor JSONB;
-- [claude comment] the page a book was made from, for books added by link
ALTER TABLE pdf ADD COLUMN source_url TEXT;
-- [claude comment] the page last looked at (of n_of_pages, both from the same layout), for the progress shown in the library
ALTER TABLE pdf ADD COLUMN viewed_page INTEGER NOT NULL DEFAULT 1;
UPDATE pdf SET viewed_page = current_page;
-- [claude comment] the name format a book's title was made in ('manual' once edited by hand), and the format a user wants books named in
ALTER TABLE pdf ADD COLUMN named_format TEXT;
ALTER TABLE "user" ADD COLUMN book_name_format TEXT;
