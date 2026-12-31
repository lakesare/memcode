-- [claude comment] Migration 34: public folders - a public folder (and the folders nested in it) has a page at /folders/:id that shows its public courses to anyone
ALTER TABLE course_folder ADD COLUMN if_public BOOLEAN NOT NULL DEFAULT false;
-- [claude comment] courses are private until made public in Edit → Sharing (existing courses keep what they have)
ALTER TABLE course ALTER COLUMN if_public SET DEFAULT false;
