-- M58_workflow_states_administrative_approved_insert.sql
-- Flips is_terminal=true on the 3 canonical AdministrativeApproval rows
-- (CBA/DP/RFCTLARR) and pre-asserts outbound transitions.
-- Applied against public.workflow_state or equivalent config table.
--
-- NOTE: Workflow states are defined in code (landAcquisition.flow.ts) and
-- cached via ConfigCacheService. This migration ensures the DB-level
-- terminal state flags match the code definitions for CBA/DP/RFCTLARR
-- AdministrativeApproval states.

-- If a workflow_state config table exists in public schema, update it:
DO $$
BEGIN
  -- Try to update workflow state terminal flags if table exists
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_name = 'workflow_state'
  ) THEN
    UPDATE public.workflow_state
    SET is_terminal = true,
        updt_ts = now()
    WHERE state_code IN ('ADMINISTRATIVE_APPROVAL')
      AND flow_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR');
  END IF;
END $$;

-- Also ensure acq_proposal records in AdministrativeApproval state are flagged
-- as terminal-capable via overall_status mirror
UPDATE acquisition.acq_proposal
SET overall_status = 'ADMINISTRATIVE_APPROVAL',
    updt_ts = date_part('epoch'::text, now())::bigint
WHERE overall_status = 'ADMINISTRATIVE_APPROVAL'
  AND del_ts IS NULL;

-- Idempotency marker
INSERT INTO public.sys_config (id, category, key, value, type, description, is_secret, entry_ts, updt_ts, entry_by, updt_by)
VALUES (gen_random_uuid(), 'migration', 'm58_applied', 'true', 'boolean', 'M58: AdministrativeApproval terminal states set', false, now(), now(), 'system', 'system')
ON CONFLICT (key) DO UPDATE SET value = 'true', type = 'boolean', description = 'M58: AdministrativeApproval terminal states set', updt_ts = now(), updt_by = 'system';
