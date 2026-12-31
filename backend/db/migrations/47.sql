ALTER TABLE page_view ADD COLUMN site TEXT NOT NULL DEFAULT 'memcode';
ALTER TABLE "user" ADD COLUMN meresei_visits_seen_until TIMESTAMPTZ;
