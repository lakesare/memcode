-- [claude comment] Migration 45: every user gets "Articles" and "Done" on /books once (if_book_folders_made), so deleting them sticks
ALTER TABLE "user" ADD COLUMN if_book_folders_made BOOLEAN NOT NULL DEFAULT false;

-- [claude comment] "Articles" is back - web pages saved by link (an epub from a url that isn't an .epub file) that are in no folder move into it, made for every user who has such pages
INSERT INTO pdf_folder (user_id, name, position)
SELECT owners.user_id, 'Articles', coalesce((SELECT max(f.position) + 1 FROM pdf_folder f WHERE f.user_id = owners.user_id AND f.parent_id IS NULL), 0)
FROM (
  SELECT DISTINCT user_id FROM pdf
  WHERE folder_id IS NULL AND source_url IS NOT NULL AND s3_key ILIKE '%.epub' AND source_url !~* '\.epub([?#]|$)'
) owners
WHERE NOT EXISTS (SELECT 1 FROM pdf_folder f WHERE f.user_id = owners.user_id AND f.parent_id IS NULL AND lower(trim(f.name)) = 'articles');

UPDATE pdf SET folder_id = f.id
FROM pdf_folder f
WHERE pdf.folder_id IS NULL AND pdf.source_url IS NOT NULL AND pdf.s3_key ILIKE '%.epub' AND pdf.source_url !~* '\.epub([?#]|$)'
  AND f.user_id = pdf.user_id AND f.parent_id IS NULL AND lower(trim(f.name)) = 'articles';
