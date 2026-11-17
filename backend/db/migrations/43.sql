-- [claude comment] Migration 43: things visitors and users do that no other table records (searches, settings, opening notifications, sharing, Anki imports), and when a flashcard was learned
CREATE TABLE event (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  user_id INTEGER REFERENCES "user" (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX event_visitor_id ON event (visitor_id);
CREATE INDEX event_user_id_created_at ON event (user_id, created_at);
CREATE INDEX event_created_at ON event (created_at);

ALTER TABLE problem_user_is_learning ADD COLUMN created_at TIMESTAMPTZ;
ALTER TABLE problem_user_is_learning ALTER COLUMN created_at SET DEFAULT now();
