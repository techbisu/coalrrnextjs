-- M89_outbox_tenant_column_migration.sql
-- Outbox Tenant Context Column - Enables tenant-scoped event processing
-- Applied: 2026-11-13

-- 1. Add proper tenant_id column (extracted from tenant_context JSON for efficient querying)
ALTER TABLE public.outbox_events
  ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64);

-- 2. Add user_id for audit trail
ALTER TABLE public.outbox_events
  ADD COLUMN IF NOT EXISTS user_id VARCHAR(64);

-- 3. Add access_mode to distinguish user/worker/admin contexts
ALTER TABLE public.outbox_events
  ADD COLUMN IF NOT EXISTS access_mode VARCHAR(20) DEFAULT 'user';

-- 4. Backfill tenant_id from tenant_context JSON where present
UPDATE public.outbox_events
SET tenant_id = (tenant_context->>'tenant_id')::varchar(64),
    user_id = (tenant_context->>'user_id')::varchar(64),
    access_mode = COALESCE((tenant_context->>'access_mode')::varchar(20), 'user')
WHERE tenant_context IS NOT NULL
  AND tenant_context->>'tenant_id' IS NOT NULL
  AND tenant_id IS NULL;

-- 5. Index for efficient tenant-scoped polling
CREATE INDEX IF NOT EXISTS idx_outbox_events_tenant_id 
ON public.outbox_events (tenant_id) 
WHERE status = 'PENDING';

-- 6. Composite index for worker polling (tenant + status + created_at)
CREATE INDEX IF NOT EXISTS idx_outbox_events_tenant_status_created 
ON public.outbox_events (tenant_id, status, created_at) 
WHERE status = 'PENDING';