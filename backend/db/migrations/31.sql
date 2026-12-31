-- [claude comment] Migration 31: folders for the courses on a user's own page, and which folder each of the user's courses is in (no row, or a null folder, for "All")
CREATE TABLE course_folder (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- [claude comment] the folder this one is nested in (null for a top-level folder); nested folders show as a second row of tabs
  parent_id INTEGER REFERENCES course_folder (id) ON DELETE SET NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX course_folder_user_id ON course_folder (user_id);

CREATE TABLE course_placement (
  user_id INTEGER NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  folder_id INTEGER REFERENCES course_folder (id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, course_id)
);

-- [claude comment] the courses made by "Add as flashcard" in the reader go into a "Books" folder
INSERT INTO course_folder (user_id, name, position)
  SELECT DISTINCT pdf.user_id, 'Books', 1000 FROM pdf WHERE pdf.course_id IS NOT NULL;
INSERT INTO course_placement (user_id, course_id, folder_id)
  SELECT pdf.user_id, pdf.course_id, course_folder.id
  FROM pdf
  JOIN course_folder ON course_folder.user_id = pdf.user_id AND course_folder.name = 'Books'
  WHERE pdf.course_id IS NOT NULL
  ON CONFLICT DO NOTHING;
