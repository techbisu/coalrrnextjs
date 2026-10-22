-- =============================================================================
-- Migration: M76_m1_m2_production_data_cleanup.sql
-- Module: Module 1 (Project Master) & Module 2 (Land Acquisition & FSM Engine)
-- Target: COALRR PostgreSQL Database (coalrrnextjs)
-- Invariants: BR-6 (audit/immutability), BR-9 (sequential migration, idempotent guards,
--             in-file assertions), DEC-16 (single workflow_task table).
-- Purpose:
--   1. Purge orphaned foreign references from mock/deleted projects and proposals
--      (checklist_submission, plot_schedule_history, entity_flag, file_attachment).
--   2. Truncate deprecated legacy table public.workflow_review_task.
--   3. Purge synthetic E2E test walk messages from public.timeline_event and reset
--      synthetic walk remarks on public.workflow_task.
--   4. Harmonize process_instance.current_phase to canonical 'Drafting' for active proposals.
--   5. Sanitize Mugma Project Master parameters (sanctioned employees = 140, land budget = 42000000).
--   6. Sanitize proposal purpose_justifications from UI instructions to statutory text.
--   7. Execute fail-visible verification assertions.
-- =============================================================================

BEGIN;

-- ── SECTION 1: PURGE ORPHANED CHECKLIST SUBMISSIONS ─────────────────────────
-- Purge checklist submissions pointing to non-existent project codes (e.g. '204999M9990001')
DELETE FROM public.checklist_submission
WHERE checkable_type = 'project'
  AND checkable_id NOT IN (SELECT proj_cd FROM master.project);

-- ── SECTION 2: PURGE ORPHANED PLOT SCHEDULE HISTORY ─────────────────────────
-- Purge plot schedule history rows pointing to deleted proposals
DELETE FROM acquisition.plot_schedule_history
WHERE proposal_id NOT IN (SELECT proposal_id FROM acquisition.acq_proposal);

-- ── SECTION 3: PURGE ORPHANED ENTITY FLAGS ──────────────────────────────────
-- Purge entity flags pointing to deleted proposal UUIDs
DELETE FROM public.entity_flag
WHERE entity_type = 'acq_land_schedule'
  AND entity_id NOT IN (SELECT proposal_id::text FROM acquisition.acq_proposal);

-- ── SECTION 4: PURGE ORPHANED FILE ATTACHMENTS ──────────────────────────────
-- Purge file attachments pointing to mock/deleted project codes or deleted proposals
DELETE FROM public.file_attachment
WHERE (entity_type IN ('project', 'project-master', 'mst_project') 
       AND entity_id NOT IN (SELECT proj_cd FROM master.project))
   OR (entity_type IN ('proposal', 'acq_land_schedule', 'land_schedule') 
       AND entity_id NOT IN (SELECT proposal_id::text FROM acquisition.acq_proposal));

-- ── SECTION 5: TRUNCATE DEPRECATED WORKFLOW REVIEW TASK TABLE ────────────────
-- Superseded by public.workflow_task per DEC-16
TRUNCATE TABLE public.workflow_review_task;

-- ── SECTION 6: PURGE SYNTHETIC E2E WALK LOGS ─────────────────────────────────
-- Remove automated test walk events from timeline_event
DELETE FROM public.timeline_event
WHERE message LIKE 'E2E:%' OR message LIKE 'Auto-completed:%';

-- ── SECTION 7: RESET SYNTHETIC REMARKS ON WORKFLOW TASKS ─────────────────────
-- Reset synthetic walk completion justification on active workflow tasks
UPDATE public.workflow_task
SET justification = NULL
WHERE justification LIKE 'E2E:%' OR justification LIKE 'Auto-completed:%';

-- ── SECTION 8: HARMONIZE FSM CURRENT_PHASE TO CANONICAL 'Drafting' ───────────
-- Harmonize non-canonical step group codes ('DP_PREPARATION', 'RFCTLARR_PREPARATION')
-- and misspelled 'AdministrativeApproved' to canonical 'Drafting'
UPDATE public.process_instance
SET current_phase = 'Drafting'
WHERE entity_type = 'acq_land_schedule'
  AND current_phase IN ('DP_PREPARATION', 'RFCTLARR_PREPARATION', 'AdministrativeApproved');

-- ── SECTION 9: SANITIZE MUGMA PROJECT MASTER PARAMETERS ─────────────────────
-- Reset Mugma OCP project parameters from stress-test values to realistic values
UPDATE master.project
SET 
  proj_nm = 'Mugma Open Cast Project (Phase-I)',
  total_emp_sanctioned = 140,
  land_budget = 42000000.00,  -- ₹4.20 Crore
  rr_budget = 18000000.00     -- ₹1.80 Crore
WHERE proj_cd = '20460146240001';

-- ── SECTION 10: REPLACE UI PLACEHOLDER TEXT IN PROPOSAL JUSTIFICATIONS ───────
-- Replace copy-pasted UI instruction text with authentic statutory descriptions
UPDATE acquisition.acq_proposal
SET purpose_justification = 'Acquisition of tenancy and private land parcels for Mugma Colliery expansion and haul-road connectivity under direct purchase negotiation.'
WHERE proposal_id = '4507c604-5534-45f5-a2e1-1b00edd387a6'
  AND (purpose_justification LIKE '%Techno-Economic Parameters%' OR purpose_justification IS NULL);

UPDATE acquisition.acq_proposal
SET purpose_justification = 'Acquisition of agricultural land parcels for Kenda Area colliery infrastructure and overburden dump under RFCTLARR Act 2013.'
WHERE proposal_id = 'b9ce31ac-0d8c-40ad-95de-bd849f918aa2'
  AND (purpose_justification LIKE '%Enter proposed%' OR purpose_justification IS NULL);

-- ── SECTION 11: IN-FILE POST-FLIGHT VERIFICATION ASSERTIONS ──────────────────
DO $$
DECLARE
  v_orphan_submissions INT;
  v_orphan_plot_history INT;
  v_orphan_entity_flags INT;
  v_orphan_file_attachments INT;
  v_review_tasks INT;
  v_synthetic_timeline INT;
  v_synthetic_tasks INT;
  v_non_drafting_processes INT;
  v_project_emp INT;
  v_project_budget NUMERIC;
BEGIN
  -- Assertion 1: Verify 0 orphaned checklist submissions for non-existent projects
  SELECT COUNT(*) INTO v_orphan_submissions
  FROM public.checklist_submission
  WHERE checkable_type = 'project'
    AND checkable_id NOT IN (SELECT proj_cd FROM master.project);
  IF v_orphan_submissions > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % orphaned checklist submissions', v_orphan_submissions;
  END IF;

  -- Assertion 2: Verify 0 orphaned plot schedule history rows
  SELECT COUNT(*) INTO v_orphan_plot_history
  FROM acquisition.plot_schedule_history
  WHERE proposal_id NOT IN (SELECT proposal_id FROM acquisition.acq_proposal);
  IF v_orphan_plot_history > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % orphaned plot schedule history rows', v_orphan_plot_history;
  END IF;

  -- Assertion 3: Verify 0 orphaned entity flags
  SELECT COUNT(*) INTO v_orphan_entity_flags
  FROM public.entity_flag
  WHERE entity_type = 'acq_land_schedule'
    AND entity_id NOT IN (SELECT proposal_id::text FROM acquisition.acq_proposal);
  IF v_orphan_entity_flags > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % orphaned entity flags', v_orphan_entity_flags;
  END IF;

  -- Assertion 4: Verify 0 orphaned file attachments
  SELECT COUNT(*) INTO v_orphan_file_attachments
  FROM public.file_attachment
  WHERE (entity_type IN ('project', 'project-master', 'mst_project') 
         AND entity_id NOT IN (SELECT proj_cd FROM master.project))
     OR (entity_type IN ('proposal', 'acq_land_schedule', 'land_schedule') 
         AND entity_id NOT IN (SELECT proposal_id::text FROM acquisition.acq_proposal));
  IF v_orphan_file_attachments > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % orphaned file attachments', v_orphan_file_attachments;
  END IF;

  -- Assertion 5: Verify 0 rows in public.workflow_review_task
  SELECT COUNT(*) INTO v_review_tasks
  FROM public.workflow_review_task;
  IF v_review_tasks > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % rows in public.workflow_review_task (expected 0)', v_review_tasks;
  END IF;

  -- Assertion 6: Verify 0 synthetic E2E walk messages in timeline_event
  SELECT COUNT(*) INTO v_synthetic_timeline
  FROM public.timeline_event
  WHERE message LIKE 'E2E:%' OR message LIKE 'Auto-completed:%';
  IF v_synthetic_timeline > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % synthetic timeline events', v_synthetic_timeline;
  END IF;

  -- Assertion 7: Verify 0 synthetic remarks in workflow_task
  SELECT COUNT(*) INTO v_synthetic_tasks
  FROM public.workflow_task
  WHERE justification LIKE 'E2E:%' OR justification LIKE 'Auto-completed:%';
  IF v_synthetic_tasks > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % synthetic remarks in workflow_task', v_synthetic_tasks;
  END IF;

  -- Assertion 8: Verify all active process instances have canonical current_phase = 'Drafting'
  SELECT COUNT(*) INTO v_non_drafting_processes
  FROM public.process_instance
  WHERE entity_type = 'acq_land_schedule'
    AND current_phase != 'Drafting';
  IF v_non_drafting_processes > 0 THEN
    RAISE EXCEPTION 'Assertion Failed: Found % process instances not in Drafting phase', v_non_drafting_processes;
  END IF;

  -- Assertion 9: Verify Project 20460146240001 has sanctioned employees = 140, land budget = 42000000
  SELECT total_emp_sanctioned, land_budget INTO v_project_emp, v_project_budget
  FROM master.project
  WHERE proj_cd = '20460146240001';
  IF v_project_emp != 140 OR v_project_budget != 42000000.00 THEN
    RAISE EXCEPTION 'Assertion Failed: Project 20460146240001 values mismatch: emp=%, land_budget=%', v_project_emp, v_project_budget;
  END IF;

  -- Assertion 10: Verify proposal purpose_justifications are cleaned of UI placeholder text
  IF EXISTS (
    SELECT 1 FROM acquisition.acq_proposal
    WHERE purpose_justification LIKE '%Techno-Economic Parameters%'
       OR purpose_justification LIKE '%Enter proposed%'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: Proposal purpose_justification contains un-sanitized placeholder text';
  END IF;

  RAISE NOTICE 'All M76 M1 & M2 Production Data Cleanup assertions PASSED successfully.';
END $$;

COMMIT;
