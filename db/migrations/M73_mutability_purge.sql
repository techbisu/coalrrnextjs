-- ══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M73: MUTABILITY PURGE (Workflow Simplification-by-Deletion Phase 2)
-- ══════════════════════════════════════════════════════════════════════════════
-- Author: Lead Workflow Architect & Lead Engineer
-- Date: 2026-10-14
-- Classification: Mutability Authority Consolidation (Formula Collapse)
-- Invariants: BR-21 (fail loud on resolve paths, zero ??/|| defaults),
--             BR-9 (in-file assertions, idempotent guards),
--             BR-30 (single spine & single-writer invariant),
--             DEC-4 (DB-driven workflow states as Single Source of Truth)
--
-- MOTIVATION:
-- Prior to M73, editability of proposals was decided by a 10-line, 6-source,
-- fail-open OR expression checking:
--   - acq_proposal.plots_locked (ad-hoc boolean column)
--   - entity_flag('plots_locked') (redundant key-value store)
--   - acq_proposal.is_limit_breached (ad-hoc boolean column)
--   - isDraftingState(overall_status) (static typescript Set)
--   - isDraftingState(current_stage_cd) (stale dropped column)
--   - workflowStateService.allowsEdit()
--
-- M73 purges all secondary boolean mutability columns (plots_locked, is_limit_breached),
-- instantiates 'LimitBreached' as a canonical, first-class remedial FSM state on all
-- LAND_SCHEDULE workflow machines with allows_edit = true, wires remedial transitions
-- in and out, and asserts that the canonical workflow state machine alone governs mutability.
--
-- EXECUTION INSTRUCTION:
--   Review manually and execute via psql:
--   psql -d coalrr -f db/migrations/M73_mutability_purge.sql
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. PRE-FLIGHT ASSERTIONS ──────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'workflow_states'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.workflow_states does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'workflow_transitions'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.workflow_transitions does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'process_step_group'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.process_step_group does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: acquisition.acq_proposal does not exist';
  END IF;

  -- Ensure capability columns exist on workflow_states (from M70)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_states' AND column_name = 'allows_edit'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.workflow_states.allows_edit missing (run M70 first)';
  END IF;
END $$;

-- ── 2. SEED CANONICAL 'LimitBreached' STATE ON LAND_SCHEDULE MACHINES ─────────
-- Machines: LAND_SCHEDULE_CBA, LAND_SCHEDULE_RFCTLARR, LAND_SCHEDULE_DP
INSERT INTO public.workflow_states (
  state_id,
  workflow_code,
  state_code,
  label,
  description,
  color,
  icon,
  step_order,
  is_terminal,
  is_active,
  allows_edit,
  is_initial,
  phase_category,
  entry_by
)
VALUES
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_CBA',
    'LimitBreached',
    'Limit Breached',
    'Proposal exceeded statutory or financial threshold during vetting; remedial plot and cost adjustments enabled.',
    'amber',
    'AlertTriangle',
    4.50,
    false,
    true,
    true,
    false,
    'REMEDIAL',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_RFCTLARR',
    'LimitBreached',
    'Limit Breached',
    'Proposal exceeded statutory or financial threshold during vetting; remedial plot and cost adjustments enabled.',
    'amber',
    'AlertTriangle',
    4.50,
    false,
    true,
    true,
    false,
    'REMEDIAL',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_DP',
    'LimitBreached',
    'Limit Breached',
    'Proposal exceeded statutory or financial threshold during vetting; remedial plot and cost adjustments enabled.',
    'amber',
    'AlertTriangle',
    4.50,
    false,
    true,
    true,
    false,
    'REMEDIAL',
    'M73_migration'
  )
ON CONFLICT (workflow_code, state_code) DO UPDATE
SET
  label = EXCLUDED.label,
  allows_edit = true,
  is_initial = false,
  phase_category = 'REMEDIAL',
  is_active = true,
  updt_ts = now();

-- ── 3. SEED REMEDIAL STEP GROUPS ──────────────────────────────────────────────
-- Connects the active process step tracking engine to the LimitBreached state
INSERT INTO public.process_step_group (
  id,
  process_code,
  group_code,
  group_label,
  required_for_transition,
  description,
  display_order,
  is_active,
  entry_by,
  workflow_state_code
)
VALUES
  (
    gen_random_uuid(),
    'LAND_SCHEDULE',
    'CBA_LIMIT_BREACHED',
    'Limit Breached Remediation',
    'AreaVetting',
    'Plot schedule and cost adjustments for proposal exceeding limits',
    45,
    true,
    'M73_migration',
    'LimitBreached'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE',
    'DP_LIMIT_BREACHED',
    'Limit Breached Remediation',
    'AreaVetting',
    'Plot schedule and cost adjustments for proposal exceeding limits',
    45,
    true,
    'M73_migration',
    'LimitBreached'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE',
    'RFCTLARR_LIMIT_BREACHED',
    'Limit Breached Remediation',
    'AreaVetting',
    'Plot schedule and cost adjustments for proposal exceeding limits',
    45,
    true,
    'M73_migration',
    'LimitBreached'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE',
    'LimitBreached',
    'Limit Breached Remediation',
    'AreaVetting',
    'Canonical fallback group for remedial adjustments',
    46,
    true,
    'M73_migration',
    'LimitBreached'
  )
ON CONFLICT (process_code, group_code) DO UPDATE
SET
  workflow_state_code = 'LimitBreached',
  is_active = true,
  updt_ts = now();

-- ── 4. SEED REMEDIAL TRANSITIONS (IN & OUT) ───────────────────────────────────
-- Inbound: AreaVetting -> LimitBreached, HqVetting -> LimitBreached
-- Outbound: LimitBreached -> AreaVetting (rectified), LimitBreached -> HqVetting, LimitBreached -> Drafting
INSERT INTO public.workflow_transitions (
  transition_id,
  workflow_code,
  transition_name,
  label,
  from_state,
  to_state,
  required_role,
  guard_key,
  is_active,
  sort_order,
  routing_type,
  required_permission,
  entry_by
)
VALUES
  -- ── CBA Act Machine ──
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_CBA',
    'cba_flag_limit_breach_from_area',
    'Flag Limit Breached (Enable Remedial Revision)',
    'AreaVetting',
    'LimitBreached',
    'area_office',
    'BaselineBreached',
    true,
    42,
    'FORCED',
    'proposal.escalate',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_CBA',
    'cba_flag_limit_breach_from_hq',
    'Flag Limit Breached (Return for Rectification)',
    'HqVetting',
    'LimitBreached',
    'hq_office',
    'BaselineBreached',
    true,
    43,
    'FORCED',
    'proposal.escalate',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_CBA',
    'cba_resubmit_from_limit_breached_to_area',
    'Resubmit Rectified Proposal to Area Vetting',
    'LimitBreached',
    'AreaVetting',
    'unit_office',
    NULL,
    true,
    44,
    'FORCED',
    'proposal.submit',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_CBA',
    'cba_resubmit_from_limit_breached_to_hq',
    'Resubmit Rectified Proposal to HQ Vetting',
    'LimitBreached',
    'HqVetting',
    'area_office',
    NULL,
    true,
    45,
    'FORCED',
    'proposal.submit',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_CBA',
    'cba_return_from_limit_breached_to_drafting',
    'Return to Initial Drafting',
    'LimitBreached',
    'Drafting',
    'unit_office',
    NULL,
    true,
    46,
    'FORCED',
    'proposal.return',
    'M73_migration'
  ),

  -- ── Direct Purchase Machine ──
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_DP',
    'dp_flag_limit_breach_from_area',
    'Flag Limit Breached (Enable Remedial Revision)',
    'AreaVetting',
    'LimitBreached',
    'area_office',
    'BaselineBreached',
    true,
    42,
    'FORCED',
    'proposal.escalate',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_DP',
    'dp_flag_limit_breach_from_hq',
    'Flag Limit Breached (Return for Rectification)',
    'HqVetting',
    'LimitBreached',
    'hq_office',
    'BaselineBreached',
    true,
    43,
    'FORCED',
    'proposal.escalate',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_DP',
    'dp_resubmit_from_limit_breached_to_area',
    'Resubmit Rectified Proposal to Area Vetting',
    'LimitBreached',
    'AreaVetting',
    'unit_office',
    NULL,
    true,
    44,
    'FORCED',
    'proposal.submit',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_DP',
    'dp_resubmit_from_limit_breached_to_hq',
    'Resubmit Rectified Proposal to HQ Vetting',
    'LimitBreached',
    'HqVetting',
    'area_office',
    NULL,
    true,
    45,
    'FORCED',
    'proposal.submit',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_DP',
    'dp_return_from_limit_breached_to_drafting',
    'Return to Initial Drafting',
    'LimitBreached',
    'Drafting',
    'unit_office',
    NULL,
    true,
    46,
    'FORCED',
    'proposal.return',
    'M73_migration'
  ),

  -- ── RFCTLARR Machine ──
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_RFCTLARR',
    'rfctlarr_flag_limit_breach_from_area',
    'Flag Limit Breached (Enable Remedial Revision)',
    'AreaVetting',
    'LimitBreached',
    'area_office',
    'BaselineBreached',
    true,
    42,
    'FORCED',
    'proposal.escalate',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_RFCTLARR',
    'rfctlarr_flag_limit_breach_from_hq',
    'Flag Limit Breached (Return for Rectification)',
    'HqVetting',
    'LimitBreached',
    'hq_office',
    'BaselineBreached',
    true,
    43,
    'FORCED',
    'proposal.escalate',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_RFCTLARR',
    'rfctlarr_resubmit_from_limit_breached_to_area',
    'Resubmit Rectified Proposal to Area Vetting',
    'LimitBreached',
    'AreaVetting',
    'unit_office',
    NULL,
    true,
    44,
    'FORCED',
    'proposal.submit',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_RFCTLARR',
    'rfctlarr_resubmit_from_limit_breached_to_hq',
    'Resubmit Rectified Proposal to HQ Vetting',
    'LimitBreached',
    'HqVetting',
    'area_office',
    NULL,
    true,
    45,
    'FORCED',
    'proposal.submit',
    'M73_migration'
  ),
  (
    gen_random_uuid()::text,
    'LAND_SCHEDULE_RFCTLARR',
    'rfctlarr_return_from_limit_breached_to_drafting',
    'Return to Initial Drafting',
    'LimitBreached',
    'Drafting',
    'unit_office',
    NULL,
    true,
    46,
    'FORCED',
    'proposal.return',
    'M73_migration'
  )
ON CONFLICT (workflow_code, transition_name) DO NOTHING;

-- ── 5. BACKFILL: RECONCILE PROPOSALS RELYING ON LEGACY BOOLEAN FLAGS ──────────
-- If any proposal is tagged is_limit_breached in physical DB or entity_flag, elevate overall_status to LimitBreached
DO $$
BEGIN
  -- Backfill from physical column if exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal' AND column_name = 'is_limit_breached'
  ) THEN
    EXECUTE 'UPDATE acquisition.acq_proposal SET overall_status = ''LimitBreached'' WHERE is_limit_breached = true AND overall_status NOT IN (''Published'', ''Rejected'', ''Cancelled'')';
  END IF;

  -- Backfill from entity_flag if any exists
  UPDATE acquisition.acq_proposal p
  SET overall_status = 'LimitBreached'
  FROM public.entity_flag f
  WHERE f.entity_type = 'acq_land_schedule'
    AND f.entity_id = p.proposal_id::text
    AND f.flag_code = 'is_limit_breached'
    AND (f.flag_value = 'true'::jsonb OR f.flag_value = '"true"'::jsonb)
    AND p.overall_status NOT IN ('Published', 'Rejected', 'Cancelled');

  -- Synchronize process_instance.current_phase to match
  UPDATE public.process_instance pi
  SET current_phase = 'LimitBreached', updt_ts = now()
  FROM acquisition.acq_proposal p
  WHERE pi.entity_type = 'acq_land_schedule'
    AND pi.entity_id = p.proposal_id::text
    AND p.overall_status = 'LimitBreached'
    AND pi.status = 'ACTIVE';
END $$;

-- ── 6. DROP SECONDARY MUTABILITY COLUMNS & PURGE AD-HOC FLAGS ─────────────────
DO $$
BEGIN
  -- Drop plots_locked from acquisition.acq_proposal
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal' AND column_name = 'plots_locked'
  ) THEN
    ALTER TABLE acquisition.acq_proposal DROP COLUMN plots_locked;
  END IF;

  -- Drop is_limit_breached from acquisition.acq_proposal
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal' AND column_name = 'is_limit_breached'
  ) THEN
    ALTER TABLE acquisition.acq_proposal DROP COLUMN is_limit_breached;
  END IF;

  -- Purge ad-hoc mutability flags from public.entity_flag
  DELETE FROM public.entity_flag
  WHERE flag_code IN ('plots_locked', 'is_limit_breached');
END $$;

-- ── 7. POST-MIGRATION VALIDATION ASSERTIONS ───────────────────────────────────
DO $$
DECLARE
  v_cba_lb_edit BOOLEAN;
  v_dp_lb_edit BOOLEAN;
  v_rfctlarr_lb_edit BOOLEAN;
  v_trans_count INT;
BEGIN
  -- Verify LimitBreached state exists and allows edit on all 3 machines
  SELECT allows_edit INTO v_cba_lb_edit
  FROM public.workflow_states
  WHERE workflow_code = 'LAND_SCHEDULE_CBA' AND state_code = 'LimitBreached';

  IF v_cba_lb_edit IS NOT TRUE THEN
    RAISE EXCEPTION 'POST-ASSERTION FAILED: LAND_SCHEDULE_CBA.LimitBreached missing or allows_edit is not true';
  END IF;

  SELECT allows_edit INTO v_dp_lb_edit
  FROM public.workflow_states
  WHERE workflow_code = 'LAND_SCHEDULE_DP' AND state_code = 'LimitBreached';

  IF v_dp_lb_edit IS NOT TRUE THEN
    RAISE EXCEPTION 'POST-ASSERTION FAILED: LAND_SCHEDULE_DP.LimitBreached missing or allows_edit is not true';
  END IF;

  SELECT allows_edit INTO v_rfctlarr_lb_edit
  FROM public.workflow_states
  WHERE workflow_code = 'LAND_SCHEDULE_RFCTLARR' AND state_code = 'LimitBreached';

  IF v_rfctlarr_lb_edit IS NOT TRUE THEN
    RAISE EXCEPTION 'POST-ASSERTION FAILED: LAND_SCHEDULE_RFCTLARR.LimitBreached missing or allows_edit is not true';
  END IF;

  -- Verify transitions exist
  SELECT COUNT(*) INTO v_trans_count
  FROM public.workflow_transitions
  WHERE (to_state = 'LimitBreached' OR from_state = 'LimitBreached')
    AND workflow_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR');

  IF v_trans_count < 9 THEN
    RAISE EXCEPTION 'POST-ASSERTION FAILED: Expected at least 9 transitions for LimitBreached across 3 machines, found %', v_trans_count;
  END IF;

  -- Verify columns are purged from acquisition.acq_proposal
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal'
      AND column_name IN ('plots_locked', 'is_limit_breached')
  ) THEN
    RAISE EXCEPTION 'POST-ASSERTION FAILED: Secondary mutability columns still present in acquisition.acq_proposal';
  END IF;
END $$;

COMMIT;
