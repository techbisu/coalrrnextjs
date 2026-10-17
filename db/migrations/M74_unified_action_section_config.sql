-- =============================================================================
-- Migration: M74_unified_action_section_config.sql
-- Module: Workflow Engine & Step Configuration (COALRR M2 Simplification Phase 3)
-- Invariants: BR-9 (next sequential migration, deterministic idempotency),
--             BR-21 (fail-loud in-file assertions), BR-22 (closed enum check),
--             BR-23 (strict permission & configuration validation).
-- =============================================================================

-- ── SECTION 1: ADD TYPED CONFIGURATION COLUMNS TO process_step_definition ────
DO $$
BEGIN
  -- 1.1 completion_source: determines how the step transition is triggered/resolved
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'process_step_definition' 
      AND column_name = 'completion_source'
  ) THEN
    ALTER TABLE public.process_step_definition 
      ADD COLUMN completion_source VARCHAR(20) NOT NULL DEFAULT 'MANUAL';
  END IF;

  -- Ensure check constraint on completion_source exists
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'chk_psd_completion_source'
  ) THEN
    ALTER TABLE public.process_step_definition
      ADD CONSTRAINT chk_psd_completion_source 
      CHECK (completion_source IN ('MANUAL', 'EVENT', 'FACT', 'SECTION'));
  END IF;

  -- 1.2 completion_key: event_name, fact key, or section key
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'process_step_definition' 
      AND column_name = 'completion_key'
  ) THEN
    ALTER TABLE public.process_step_definition 
      ADD COLUMN completion_key VARCHAR(80) NULL;
  END IF;

  -- 1.3 section_key: for SECTION tasks certifying a specific workspace section
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'process_step_definition' 
      AND column_name = 'section_key'
  ) THEN
    ALTER TABLE public.process_step_definition 
      ADD COLUMN section_key VARCHAR(60) NULL;
  END IF;
END $$;

-- ── SECTION 2: BACKFILL CONFIGURATION FROM metadata_json & task_type ─────────

-- 2.1 Backfill EVENT completion source from action_code or event_name
UPDATE public.process_step_definition
SET 
  completion_source = 'EVENT',
  completion_key = COALESCE(metadata_json->>'action_code', metadata_json->>'event_name'),
  section_key = CASE 
    WHEN metadata_json->>'action_code' = 'PLOT_ADDED' THEN 'PLOT_SCHEDULE'
    WHEN metadata_json->>'action_code' = 'COST_CALC_SUBMITTED' THEN 'CALCULATION_SHEET'
    WHEN metadata_json->>'action_code' = 'ADJACENT_MINES_SELECTED' THEN 'ADJACENT_MINES'
    ELSE section_key
  END
WHERE (metadata_json->>'action_code' IS NOT NULL OR metadata_json->>'event_name' IS NOT NULL);

-- 2.2 Backfill MILESTONE tasks to EVENT with milestone_code
UPDATE public.process_step_definition
SET 
  completion_source = 'EVENT',
  completion_key = metadata_json->>'milestone_code'
WHERE task_type = 'MILESTONE' AND metadata_json->>'milestone_code' IS NOT NULL;

-- 2.3 Backfill SECTION tasks
UPDATE public.process_step_definition
SET 
  completion_source = 'SECTION',
  completion_key = COALESCE(metadata_json->>'section_key', step_key),
  section_key = COALESCE(metadata_json->>'section_key', step_key)
WHERE (metadata_json->>'section_key' IS NOT NULL OR task_type = 'SECTION');

-- 2.4 Backfill SIGNATURE / DOCUMENT_SIGNATURE tasks
UPDATE public.process_step_definition
SET 
  completion_source = 'MANUAL',
  completion_key = COALESCE(metadata_json->>'template_code', metadata_json->>'document_type', completion_key)
WHERE task_type IN ('SIGNATURE', 'DOCUMENT_SIGNATURE')
  AND completion_key IS NULL
  AND (metadata_json->>'template_code' IS NOT NULL OR metadata_json->>'document_type' IS NOT NULL);

-- 2.5 Backfill CHECKLIST tasks
UPDATE public.process_step_definition
SET 
  completion_source = 'MANUAL',
  completion_key = COALESCE(metadata_json->>'checklist_code', completion_key)
WHERE task_type = 'CHECKLIST'
  AND completion_key IS NULL
  AND metadata_json->>'checklist_code' IS NOT NULL;

-- 2.6 Default all remaining unassigned tasks to MANUAL
UPDATE public.process_step_definition
SET completion_source = 'MANUAL'
WHERE completion_source IS NULL;

-- ── SECTION 3: IN-FILE ASSERTIONS (FAIL-LOUD VALIDATION) ─────────────────────
DO $$
DECLARE
  v_invalid_source_count INT;
  v_missing_event_key_count INT;
  v_missing_section_key_count INT;
  v_total_steps INT;
BEGIN
  -- Assertion 1: Total process_step_definition rows must be greater than zero
  SELECT count(*) INTO v_total_steps FROM public.process_step_definition;
  IF v_total_steps = 0 THEN
    RAISE EXCEPTION '[M74-ASSERTION-FAILED] No process_step_definition rows found in public schema.';
  END IF;

  -- Assertion 2: All completion_source values must satisfy the check constraint
  SELECT count(*) INTO v_invalid_source_count
  FROM public.process_step_definition
  WHERE completion_source NOT IN ('MANUAL', 'EVENT', 'FACT', 'SECTION');

  IF v_invalid_source_count > 0 THEN
    RAISE EXCEPTION '[M74-ASSERTION-FAILED] % row(s) have invalid completion_source.', v_invalid_source_count;
  END IF;

  -- Assertion 3: EVENT steps must have a non-null completion_key
  SELECT count(*) INTO v_missing_event_key_count
  FROM public.process_step_definition
  WHERE completion_source = 'EVENT' AND (completion_key IS NULL OR completion_key = '');

  IF v_missing_event_key_count > 0 THEN
    RAISE EXCEPTION '[M74-ASSERTION-FAILED] % EVENT row(s) have missing completion_key.', v_missing_event_key_count;
  END IF;

  -- Assertion 4: SECTION steps must have both section_key and completion_key
  SELECT count(*) INTO v_missing_section_key_count
  FROM public.process_step_definition
  WHERE completion_source = 'SECTION' AND (section_key IS NULL OR completion_key IS NULL);

  IF v_missing_section_key_count > 0 THEN
    RAISE EXCEPTION '[M74-ASSERTION-FAILED] % SECTION row(s) have missing section_key or completion_key.', v_missing_section_key_count;
  END IF;

  RAISE NOTICE '[M74-SUCCESS] All in-file assertions passed across % step definitions.', v_total_steps;
END $$;
