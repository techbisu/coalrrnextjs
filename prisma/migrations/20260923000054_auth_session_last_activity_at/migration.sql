-- M54: Add last_activity_at to auth_session for sliding-window inactivity timeout
-- Per security plan S2: slides window is enforced in application layer (getCurrentUser).
-- Default = now() so all existing rows are treated as currently active.

ALTER TABLE public.auth_session
  ADD COLUMN last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Index: getCurrentUser filters by token (unique lookup) — no extra index needed.
-- Comment for DBA review: after running, run `npx prisma db pull && npx prisma generate`
