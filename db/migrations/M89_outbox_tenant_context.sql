-- ============================================================
-- M89_outbox_tenant_context.sql
-- Add tenant_context column to outbox_events for durable trusted metadata
-- ============================================================

BEGIN;

-- Add tenant_context column to store trusted tenant metadata
ALTER TABLE public.outbox_events
ADD COLUMN IF NOT EXISTS tenant_context JSONB;

COMMENT ON COLUMN public.outbox_events.tenant_context IS
'Trusted tenant metadata from dispatch envelope: { tenant_id, user_id, access_mode }. Populated by EventBus at publish time, stripped before handler delivery.';

-- Backfill existing rows: extract __tenant_context from payload if present
UPDATE public.outbox_events
SET tenant_context = payload->'__tenant_context'
WHERE tenant_context IS NULL
  AND payload ? '__tenant_context';

-- Index for tenant-scoped queries
CREATE INDEX IF NOT EXISTS idx_outbox_events_tenant_context
  ON public.outbox_events (tenant_context);

COMMIT;

-- ============================================================
-- ROLLBACK (for reference; not auto-executed)
-- ============================================================
-- ALTER TABLE public.outbox_events DROP COLUMN IF EXISTS tenant_context;
-- DROP INDEX IF EXISTS idx_outbox_events_tenant_context;