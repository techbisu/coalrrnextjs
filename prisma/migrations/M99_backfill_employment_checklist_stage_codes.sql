-- Migration: M99_backfill_employment_checklist_stage_codes.sql
-- Description: Backfill input_schema.stage_code for EMPLOYMENT_APP checklist rules
--              that lacked it, so stage resolution becomes fully data-driven.
-- Module: EMPLOYMENT_APP (Module 10)
-- NOTE: Delivered for manual review/execution. Do NOT auto-run.

BEGIN;

UPDATE master.checklist_requirement_rule
SET input_schema = jsonb_set(input_schema, '{stage_code}',
  CASE chk_code
    WHEN 'EMP_CL_004' THEN '"AREA_VERIFICATION"'::jsonb
    ELSE '"UNIT_VERIFICATION"'::jsonb
  END, true),
  updt_by = 'M99_migration',
  updt_ts = NOW()
WHERE module_code = 'EMPLOYMENT_APP'
  AND is_active = true
  AND NOT (input_schema ? 'stage_code');

COMMIT;
