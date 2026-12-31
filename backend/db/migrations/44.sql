-- [claude comment] Migration 44: how many times a book's file was replaced by a new version (PdfFileApi's /:id/replace) - devices keep a book's file and its layouts per version, so they fetch the new one
ALTER TABLE pdf ADD COLUMN file_version INTEGER NOT NULL DEFAULT 0;
