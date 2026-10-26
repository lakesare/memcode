-- [claude comment] Migration 32: folders on /books can be nested, like the course folders - the folder this one is in (null for a top-level folder); nested folders show as a second row of tabs
ALTER TABLE pdf_folder ADD COLUMN parent_id INTEGER REFERENCES pdf_folder (id) ON DELETE SET NULL;
