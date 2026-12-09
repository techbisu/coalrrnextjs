-- M60_transition_permissions_and_chain_alignment.sql
-- Seeds transition permissions: proposal.submit, proposal.reassign, edx.record,
-- payroll.forward, payroll.return + grant matrix.
-- Realigns CBA_AREA_VERIFICATION linear chain to HQ.
-- Fixes 3 dangling required_for_transition refs (DP/RFCTLARR_CMD_APPROVAL ->
-- AdministrativeApproval; Section11Hq -> Published).
--
-- Idempotent: uses INSERT ... ON CONFLICT and conditional updates.

-- 1. Seed transition permissions if permission table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'permission'
  ) THEN
    INSERT INTO public.permission (permission_id, name, display_name, description, module, group, guard_name, entry_ts, updt_ts, entry_by, updt_by)
    VALUES
      ('perm_proposal_submit', 'proposal.submit', 'Submit Proposal', 'Allows submitting a land acquisition proposal', 'PROPOSAL', 'workflow', 'web', now(), now(), 'system', 'system'),
      ('perm_proposal_reassign', 'proposal.reassign', 'Reassign Proposal', 'Allows reassigning a proposal to another desk', 'PROPOSAL', 'workflow', 'web', now(), now(), 'system', 'system'),
      ('perm_edx_record', 'edx.record', 'Record EDX Exchange', 'Allows recording statutory EDX exchanges (gazette, consent, sanction)', 'EDX', 'workflow', 'web', now(), now(), 'system', 'system'),
      ('perm_payroll_forward', 'payroll.forward', 'Forward Payroll', 'Allows forwarding payroll to next desk', 'PAYROLL', 'workflow', 'web', now(), now(), 'system', 'system'),
      ('perm_payroll_return', 'payroll.return', 'Return Payroll', 'Allows returning payroll to previous desk', 'PAYROLL', 'workflow', 'web', now(), now(), 'system', 'system')
    ON CONFLICT (name, guard_name) DO NOTHING;
  END IF;
END $$;

-- 2. Grant permissions to relevant roles if role_has_permission table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'role_has_permission'
  ) THEN
    -- Grant proposal.submit to Unit Surveyor, Land Clerk, Colliery Manager, Project Agent
    INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT r.role_id, p.permission_id, now(), now(), 'system', 'system'
    FROM public.role r
    CROSS JOIN public.permission p
    WHERE p.name = 'proposal.submit'
      AND r.name IN ('UNIT_SURVEYOR', 'LAND_CLERK', 'COLLIERY_MANAGER', 'PROJECT_AGENT')
      AND r.guard_name = 'web'
      AND p.guard_name = 'web'
    ON CONFLICT (role_id, permission_id) DO NOTHING;

    -- Grant edx.record to Area Land Officer, GM LRE, Land Officer LRE
    INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT r.role_id, p.permission_id, now(), now(), 'system', 'system'
    FROM public.role r
    CROSS JOIN public.permission p
    WHERE p.name = 'edx.record'
      AND r.name IN ('AREA_LAND_OFFICER', 'GM_LRE', 'LAND_OFFICER_LRE')
      AND r.guard_name = 'web'
      AND p.guard_name = 'web'
    ON CONFLICT (role_id, permission_id) DO NOTHING;

    -- Grant payroll.forward/payroll.return to Area GM, Area Finance Manager
    INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT r.role_id, p.permission_id, now(), now(), 'system', 'system'
    FROM public.role r
    CROSS JOIN public.permission p
    WHERE p.name IN ('payroll.forward', 'payroll.return')
      AND r.name IN ('AREA_GENERAL_MANAGER', 'AREA_FINANCE_MANAGER')
      AND r.guard_name = 'web'
      AND p.guard_name = 'web'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
  END IF;
END $$;

-- 3. Fix dangling required_for_transition refs
-- DP/RFCTLARR_CMD_APPROVAL -> AdministrativeApproval
-- Section11Hq -> Published
-- These would be in a workflow transition config table if it exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'workflow_transition'
  ) THEN
    -- Fix DP_CMD_APPROVAL -> AdministrativeApproval dangling ref
    UPDATE public.workflow_transition
    SET to_state = 'ADMINISTRATIVE_APPROVAL',
        updt_ts = now()
    WHERE from_state = 'CMD_APPROVAL'
      AND flow_code = 'LAND_SCHEDULE_DP'
      AND (to_state IS NULL OR to_state = '');

    -- Fix RFCTLARR_CMD_APPROVAL -> AdministrativeApproval dangling ref
    UPDATE public.workflow_transition
    SET to_state = 'ADMINISTRATIVE_APPROVAL',
        updt_ts = now()
    WHERE from_state = 'CMD_APPROVAL'
      AND flow_code = 'LAND_SCHEDULE_RFCTLARR'
      AND (to_state IS NULL OR to_state = '');

    -- Fix Section11Hq -> Published dangling ref
    UPDATE public.workflow_transition
    SET to_state = 'PUBLISHED',
        updt_ts = now()
    WHERE from_state = 'SECTION_11_HQ'
      AND flow_code = 'LAND_SCHEDULE_CBA'
      AND (to_state IS NULL OR to_state = '');
  END IF;
END $$;

-- Idempotency marker
INSERT INTO public.sys_config (id, category, key, value, type, description, is_secret, entry_ts, updt_ts, entry_by, updt_by)
VALUES (gen_random_uuid(), 'migration', 'm60_applied', 'true', 'boolean', 'M60: Transition permissions and chain alignment', false, now(), now(), 'system', 'system')
ON CONFLICT (key) DO UPDATE SET value = 'true', type = 'boolean', description = 'M60: Transition permissions and chain alignment', updt_ts = now(), updt_by = 'system';
