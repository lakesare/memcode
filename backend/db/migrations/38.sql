-- [claude comment] Migration 38: a folder is public only by its own switch now, so the folders nested in public folders (public with them until now) get switched on themselves
WITH RECURSIVE tree AS (
  SELECT id FROM course_folder WHERE if_public
  UNION
  SELECT f.id FROM course_folder f JOIN tree ON f.parent_id = tree.id
)
UPDATE course_folder SET if_public = true WHERE id IN (SELECT id FROM tree) AND NOT if_public;
