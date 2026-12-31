-- [claude comment] Migration 33: memcode's own analytics - one row per page view; visitor_id is a random id kept in the visitor's browser (no ip address, no cookies), user_id is set while they're signed in; referrer and utm_source are only set on the first page of a visit (if_visit_start)
CREATE TABLE page_view (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  user_id INTEGER REFERENCES "user" (id) ON DELETE SET NULL,
  path TEXT NOT NULL,
  if_visit_start BOOLEAN NOT NULL DEFAULT false,
  referrer TEXT,
  utm_source TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX page_view_created_at ON page_view (created_at);
CREATE INDEX page_view_visitor_id ON page_view (visitor_id);
