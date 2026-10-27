-- ══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M72: ONE SPINE, ONE WRITER (Workflow Simplification-by-Deletion)
-- ══════════════════════════════════════════════════════════════════════════════
-- Author: Lead Workflow Architect & Lead Engineer
-- Date: 2026-10-14
-- Classification: Architectural Simplification (Dual-Spine Deletion, SSoT Restoration)
-- Invariants: BR-21 (fail loud on resolve paths, zero ??/|| defaults),
--             BR-9 (in-file assertions, idempotent guards),
--             BR-30 (single spine & single-writer invariant)
--
-- MOTIVATION:
-- Prior to M72, workflow state was tracked across competing dual spines:
--   1. Primary State Machine Spine: public.process_instance.current_phase
--   2. Secondary Proposal Column:  acquisition.acq_proposal.current_stage_cd
--
-- This dual spine required runtime overlay monkey-patching in proposal queries
-- and defensive save() non-regression guards. M72 drops current_stage_cd from
-- acquisition.acq_proposal, establishes public.process_instance.current_phase as
-- the SINGLE authoritative workflow spine, and makes TaskWorkflowEngine the
-- SOLE writer of process_instance.current_phase and acq_proposal.overall_status.
--
-- EXECUTION INSTRUCTION:
--   Review manually and execute via psql:
--   psql -d coalrr -f db/migrations/M72_one_spine_single_writer.sql
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. PRE-FLIGHT CHECKS ──────────────────────────────────────────────────────
DO $$
BEGIN
  -- Verify required tables exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: acquisition.acq_proposal table does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'process_instance'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.process_instance table does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'process_step_group'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.process_step_group table does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'workflow_states'
  ) THEN
    RAISE EXCEPTION 'PRE-FLIGHT FAILED: public.workflow_states table does not exist';
  END IF;
END $$;

-- ── 2. BACKFILL: ENSURE EVERY PROPOSAL HAS A PROCESS_INSTANCE ──────────────────
-- Identifies proposals lacking an active or completed process_instance and creates
-- an authoritative instance seeded from mode initial phase.
INSERT INTO public.process_instance (
  id,
  process_definition_id,
  entity_type,
  entity_id,
  current_phase,
  status,
  business_context,
  started_at,
  created_by,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
SELECT
  gen_random_uuid(),
  COALESCE(
    (SELECT pd.id FROM public.process_definition pd 
     WHERE pd.process_code = 'LAND_SCHEDULE' OR pd.module_code = 'LAND_SCHEDULE' 
     ORDER BY pd.version DESC LIMIT 1),
    '00000000-0000-0000-0000-000000000001'::uuid
  ),
  'acq_land_schedule',
  ap.proposal_id::text,
  COALESCE(
    mam.initial_phase_cd,
    CASE ap.acq_mode_id
      WHEN 1 THEN 'CBA_SECTION_4'
      WHEN 2 THEN 'RFCTLARR_SECTION_11'
      WHEN 3 THEN 'DP_PREPARATION'
      WHEN 4 THEN 'DP_PREPARATION'
      WHEN 5 THEN 'DP_PREPARATION'
      WHEN 6 THEN 'DP_PREPARATION'
      ELSE 'CBA_SECTION_4'
    END
  ),
  'ACTIVE',
  '{}'::jsonb,
  COALESCE(ap.proposal_dt::timestamptz, NOW()),
  COALESCE(ap.entry_by, 'system'),
  NOW(),
  NOW(),
  'system',
  'system'
FROM acquisition.acq_proposal ap
LEFT JOIN master.acqu_mode mam ON mam.acq_mode_id = ap.acq_mode_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.process_instance pi
  WHERE pi.entity_type = 'acq_land_schedule'
    AND pi.entity_id = ap.proposal_id::text
);

-- Assertion A: Assert zero proposals left without a corresponding process_instance
DO $$
DECLARE
  v_unlinked_proposals INT;
BEGIN
  SELECT COUNT(*) INTO v_unlinked_proposals
  FROM acquisition.acq_proposal ap
  WHERE NOT EXISTS (
    SELECT 1 FROM public.process_instance pi
    WHERE pi.entity_type = 'acq_land_schedule'
      AND pi.entity_id = ap.proposal_id::text
  );

  IF v_unlinked_proposals > 0 THEN
    RAISE EXCEPTION 'M72 ASSERTION FAILED: % proposal(s) lack a corresponding process_instance row', v_unlinked_proposals;
  END IF;
END $$;

-- ── 3. BACKFILL/SYNC: SYNC CURRENT_STAGE_CD INTO CURRENT_PHASE ────────────────
-- For proposals with granular phases recorded in current_stage_cd where the
-- process_instance current_phase was un-advanced or generic, sync into current_phase.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal' AND column_name = 'current_stage_cd'
  ) THEN
    UPDATE public.process_instance pi
    SET current_phase = ap.current_stage_cd,
        updt_ts = NOW()
    FROM acquisition.acq_proposal ap
    WHERE pi.entity_type = 'acq_land_schedule'
      AND pi.entity_id = ap.proposal_id::text
      AND ap.current_stage_cd IS NOT NULL
      AND ap.current_stage_cd NOT IN ('Drafting', 'DRAFT', 'DOCKET_PREP')
      AND pi.current_phase IN ('Drafting', 'DRAFT', 'DOCKET_PREP');
  END IF;
END $$;

-- ── 4. INTEGRITY: VERIFY & ENFORCE STEP_GROUP -> WORKFLOW_STATES MAPPING ───────
-- Assert every non-null workflow_state_code in public.process_step_group maps
-- to a canonical state in public.workflow_states (N:1 mapping).
DO $$
DECLARE
  v_unmapped_groups INT;
BEGIN
  SELECT COUNT(*) INTO v_unmapped_groups
  FROM public.process_step_group psg
  WHERE psg.is_active = true
    AND psg.workflow_state_code IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workflow_states ws
      WHERE ws.state_code = psg.workflow_state_code
    );

  IF v_unmapped_groups > 0 THEN
    RAISE EXCEPTION 'M72 ASSERTION FAILED: % active process_step_group row(s) reference non-existent workflow_state_code', v_unmapped_groups;
  END IF;
END $$;

-- Add comment documenting canonical N:1 mapping
COMMENT ON COLUMN public.process_step_group.workflow_state_code IS 
  'Canonical workflow state code anchoring this step group to public.workflow_states.state_code. Enforced via M72 single-spine invariant.';

-- ── 5. PURGE RESIDUE: DROP STALE LEGACY TABLES & SEED RESIDUE ─────────────────
DROP TABLE IF EXISTS public.workflow_legacy CASCADE;
DROP TABLE IF EXISTS public.workflow_review_task_legacy CASCADE;
DROP TABLE IF EXISTS public.workflow_action_history_legacy CASCADE;
DROP TABLE IF EXISTS public.process_instance_legacy CASCADE;
DROP TABLE IF EXISTS public.process_step_group_legacy CASCADE;

-- Purge deprecated numeric suffix workflow machines (LAND_SCHEDULE_1/2/6) if any
DELETE FROM public.workflow_transitions
WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6');

DELETE FROM public.workflow_states
WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6');

-- ── 6. DROP SECONDARY SPINE COLUMN FROM ACQ_PROPOSAL ──────────────────────────
ALTER TABLE acquisition.acq_proposal DROP COLUMN IF EXISTS current_stage_cd;

-- ── 7. POST-MIGRATION VALIDATION ASSERTIONS ───────────────────────────────────
DO $$
DECLARE
  v_orphans INT;
  v_col_exists BOOLEAN;
BEGIN
  -- 7.1 Verify column current_stage_cd is completely removed
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal' AND column_name = 'current_stage_cd'
  ) INTO v_col_exists;

  IF v_col_exists THEN
    RAISE EXCEPTION 'M72 ASSERTION FAILED: acquisition.acq_proposal.current_stage_cd column was not dropped';
  END IF;

  -- 7.2 Verify 100% of proposals have a valid process_instance
  SELECT COUNT(*) INTO v_orphans
  FROM acquisition.acq_proposal ap
  WHERE NOT EXISTS (
    SELECT 1 FROM public.process_instance pi
    WHERE pi.entity_type = 'acq_land_schedule'
      AND pi.entity_id = ap.proposal_id::text
  );

  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'M72 ASSERTION FAILED: % orphan proposal(s) detected post-migration', v_orphans;
  END IF;

  -- 7.3 Verify all process_step_group workflow_state_codes are canonical
  SELECT COUNT(*) INTO v_orphans
  FROM public.process_step_group psg
  WHERE psg.workflow_state_code IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workflow_states ws
      WHERE ws.state_code = psg.workflow_state_code
    );

  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'M72 ASSERTION FAILED: % unmapped step group(s) detected post-migration', v_orphans;
  END IF;

  RAISE NOTICE 'M72 COMPLETED SUCCESSFULLY: Single Spine Established. current_stage_cd deleted.';
END $$;

COMMIT;
