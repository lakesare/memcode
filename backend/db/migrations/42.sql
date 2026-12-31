-- [claude comment] Migration 42: the time up to which an admin has seen the visits on /admin/analytics ("Mark as seen")
ALTER TABLE "user" ADD COLUMN visits_seen_until TIMESTAMPTZ;
