-- [claude comment] Migration 40: how many flashcards a signed-out visitor marked as learned on a course's test drive learn page (/courses/:id/test-drive/learn)
CREATE TABLE test_drive_learning (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  course_id INTEGER NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  n_learned INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (visitor_id, course_id)
);
CREATE INDEX test_drive_learning_started_at ON test_drive_learning (started_at);
