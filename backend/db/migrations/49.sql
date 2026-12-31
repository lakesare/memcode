CREATE TABLE IF NOT EXISTS meresei_login (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES meresei_user (id) ON DELETE CASCADE,
  visitor_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE page_view ADD COLUMN IF NOT EXISTS meresei_user_id INTEGER REFERENCES meresei_user (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS page_view_meresei_user_id ON page_view (meresei_user_id);
