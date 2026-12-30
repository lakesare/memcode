CREATE TABLE IF NOT EXISTS meresei_user (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meresei_settings (
  user_id INTEGER PRIMARY KEY REFERENCES meresei_user (id) ON DELETE CASCADE,
  settings JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meresei_wake_up (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES meresei_user (id) ON DELETE CASCADE,
  woke_up_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, woke_up_at)
);

CREATE TABLE IF NOT EXISTS meresei_shared_calendar (
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES meresei_user (id) ON DELETE CASCADE,
  calendar JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
