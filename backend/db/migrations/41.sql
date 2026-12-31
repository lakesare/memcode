-- [claude comment] Migration 41: web pages saved by link go into "All" now, as everything new does - the "Articles" folder they used to go into is deleted, which moves its books into "All" (pdf.folder_id is ON DELETE SET NULL)
DELETE FROM pdf_folder WHERE parent_id IS NULL AND lower(trim(name)) = 'articles';
