-- =============================================================================
-- Migration: M81_drop_legacy_workflow_tables.sql
-- Module: Workflow Spine (Phase 7 Wave 6 - Legacy Decommissioning)
-- Invariants: DEC-1 (No DB wipe; reviewed manual SQL migrations),
--             DEC-40 (Code-Defined Typed Workflow Spine with Derived Projections),
--             DEC-6 (Universal Foreign Key & Primary Key Naming Convention),
--             BR-29 (>= 20 non-whitespace justification DDL check constraint).
--
-- PURPOSE:
--   Permanently decommission and drop all 11 obsolete legacy workflow tables:
--     1. public.workflow_routing_action
--     2. public.workflow_review_task
--     3. public.workflow_task
--     4. public.workflow_transitions
--     5. public.workflow_states
--     6. public.process_step_tracking
--     7. public.process_step_definition
--     8. public.process_step_group
--     9. public.process_instance
--    10. public.process_definition
--    11. public.workflow_action_history
--
-- PRE-FLIGHT VERIFICATION:
--   Assures that public.process and public.workflow_action exist before legacy
--   tables can be dropped.
-- =============================================================================

BEGIN;

-- ── 1. Pre-flight Verification ──────────────────────────────────────────────
DO $$
DECLARE
  v_process_exists BOOLEAN;
  v_action_exists BOOLEAN;
  v_process_count INT;
  v_action_count INT;
BEGIN
  -- Verify public.process exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'process'
  ) INTO v_process_exists;

  IF NOT v_process_exists THEN
    RAISE EXCEPTION 'M81_ABORT: Required table public.process does not exist. Ensure M80_workflow_spine.sql has been applied.';
  END IF;

  -- Verify public.workflow_action exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'workflow_action'
  ) INTO v_action_exists;

  IF NOT v_action_exists THEN
    RAISE EXCEPTION 'M81_ABORT: Required table public.workflow_action does not exist. Ensure M80_workflow_spine.sql has been applied.';
  END IF;

  -- Inspect record counts for operational visibility
  SELECT count(*) INTO v_process_count FROM public.process;
  SELECT count(*) INTO v_action_count FROM public.workflow_action;

  RAISE NOTICE 'M81_PREFLIGHT_PASS: Workflow spine active. public.process count: %, public.workflow_action count: %',
    v_process_count, v_action_count;
END $$;

-- ── 2. Drop Obsolete Workflow Tables (in safe dependency order) ─────────────
-- Drop leaf/dependent tables first, followed by root/definition tables.
-- CASCADE guarantees any lingering view bindings or foreign key constraints
-- are cleanly severed without leaving orphaned catalog references.

DROP TABLE IF EXISTS public.workflow_routing_action CASCADE;
DROP TABLE IF EXISTS public.workflow_review_task CASCADE;
DROP TABLE IF EXISTS public.workflow_task CASCADE;
DROP TABLE IF EXISTS public.workflow_transitions CASCADE;
DROP TABLE IF EXISTS public.workflow_states CASCADE;
DROP TABLE IF EXISTS public.process_step_tracking CASCADE;
DROP TABLE IF EXISTS public.process_step_definition CASCADE;
DROP TABLE IF EXISTS public.process_step_group CASCADE;
DROP TABLE IF EXISTS public.process_instance CASCADE;
DROP TABLE IF EXISTS public.process_definition CASCADE;
DROP TABLE IF EXISTS public.workflow_action_history CASCADE;

-- ── 3. Post-Drop Verification ───────────────────────────────────────────────
DO $$
DECLARE
  v_remaining_legacy_count INT;
BEGIN
  SELECT count(*) INTO v_remaining_legacy_count
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name IN (
      'workflow_routing_action',
      'workflow_review_task',
      'workflow_task',
      'workflow_transitions',
      'workflow_states',
      'process_step_tracking',
      'process_step_definition',
      'process_step_group',
      'process_instance',
      'process_definition',
      'workflow_action_history'
    );

  IF v_remaining_legacy_count > 0 THEN
    RAISE EXCEPTION 'M81_POST_VERIFY_FAILED: % legacy workflow tables still exist in public schema.', v_remaining_legacy_count;
  END IF;

  RAISE NOTICE 'M81_SUCCESS: All 11 legacy workflow tables cleanly decommissioned and dropped.';
END $$;

COMMIT;
