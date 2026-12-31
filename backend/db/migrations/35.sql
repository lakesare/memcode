-- [claude comment] Migration 35: test drives (/courses/:id/review/simulated) - one row per run through a course, updated as flashcards are answered; visitor_id is the analytics id of page_view
CREATE TABLE simulated_review (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  visitor_id TEXT NOT NULL,
  user_id INTEGER REFERENCES "user" (id) ON DELETE SET NULL,
  course_id INTEGER REFERENCES course (id) ON DELETE CASCADE NOT NULL,
  n_of_flashcards INTEGER NOT NULL,
  n_answered INTEGER NOT NULL DEFAULT 0,
  if_finished BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX simulated_review_started_at ON simulated_review (started_at);
CREATE INDEX simulated_review_visitor_id ON simulated_review (visitor_id);
