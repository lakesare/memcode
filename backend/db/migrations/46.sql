-- [claude comment] Migration 46: "done" is a mark on a book (done_at) instead of the top-level "Done" folder - its books are marked done and go back to the folders its subfolders are named after
ALTER TABLE pdf ADD COLUMN done_at TIMESTAMPTZ;

WITH RECURSIVE done_tree AS (
  SELECT id FROM pdf_folder WHERE parent_id IS NULL AND lower(trim(name)) = 'done'
  UNION ALL
  SELECT f.id FROM pdf_folder f JOIN done_tree t ON f.parent_id = t.id
)
UPDATE pdf SET done_at = now() WHERE folder_id IN (SELECT id FROM done_tree);

CREATE TEMP TABLE done_merges ON COMMIT DROP AS
SELECT DISTINCT ON (sub.id) sub.id AS from_id, target.id AS to_id
FROM pdf_folder done
JOIN pdf_folder sub ON sub.parent_id = done.id
JOIN pdf_folder target ON target.user_id = sub.user_id AND target.parent_id IS NULL AND target.id <> done.id AND lower(trim(target.name)) = lower(trim(sub.name))
WHERE done.parent_id IS NULL AND lower(trim(done.name)) = 'done'
ORDER BY sub.id, target.id;

UPDATE pdf SET folder_id = m.to_id FROM done_merges m WHERE pdf.folder_id = m.from_id;
UPDATE pdf_folder SET parent_id = m.to_id FROM done_merges m WHERE pdf_folder.parent_id = m.from_id;
DELETE FROM pdf_folder WHERE id IN (SELECT from_id FROM done_merges);

UPDATE pdf_folder sub
SET parent_id = NULL, position = (SELECT coalesce(max(f.position), 0) + 1 FROM pdf_folder f WHERE f.user_id = sub.user_id AND f.parent_id IS NULL)
FROM pdf_folder done
WHERE sub.parent_id = done.id AND done.parent_id IS NULL AND lower(trim(done.name)) = 'done';

UPDATE pdf SET folder_id = NULL FROM pdf_folder done WHERE pdf.folder_id = done.id AND done.parent_id IS NULL AND lower(trim(done.name)) = 'done';
DELETE FROM pdf_folder WHERE parent_id IS NULL AND lower(trim(name)) = 'done';
