-- Migration: M98_unify_employment_checklist_stage_codes.sql
-- Description: Unify employment checklist stage_code values with employment workflow config stage codes
--              (AREA_SCRUTINY -> AREA_VERIFICATION, HQ_SANCTION -> HQ_SCREENING), remove redundant
--              EMP_CL_005 (medical fitness now handled by MEDICAL_FITNESS_CERTIFICATE milestone),
--              and add missing internal acquisition records (Form-III publication copy, ECL Mutated RoR).
-- Module: EMPLOYMENT_APP (Module 10)
-- NOTE: Delivered for manual review/execution. Do NOT auto-run.

BEGIN;

-- 1. Unify stage_code values in input_schema JSONB
UPDATE master.checklist_requirement_rule
SET input_schema = jsonb_set(input_schema, '{stage_code}', '"AREA_VERIFICATION"'::jsonb, true),
    updt_by = 'M98_migration',
    updt_ts = NOW()
WHERE module_code = 'EMPLOYMENT_APP'
  AND (input_schema->>'stage_code') = 'AREA_SCRUTINY';

UPDATE master.checklist_requirement_rule
SET input_schema = jsonb_set(input_schema, '{stage_code}', '"HQ_SCREENING"'::jsonb, true),
    updt_by = 'M98_migration',
    updt_ts = NOW()
WHERE module_code = 'EMPLOYMENT_APP'
  AND (input_schema->>'stage_code') = 'HQ_SANCTION';

-- 2. Deactivate redundant medical-fit checklist item (handled by milestone + MedicalBoardPanel)
UPDATE master.checklist_requirement_rule
SET is_active = false,
    updt_by = 'M98_migration',
    updt_ts = NOW()
WHERE module_code = 'EMPLOYMENT_APP'
  AND chk_code = 'EMP_CL_005';

-- 3. Add missing internal acquisition records
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III', 'EMPLOYMENT_APP', 'DOCUMENT_UPLOAD',
  'Copy of ECL Website Publication (Form-III)',
  'Copy of the ECL website publication (Form-III) attached during unit verification.',
  '{"control_type":"DOCUMENT_UPLOAD","stage_code":"UNIT_VERIFICATION","requires_page_no":true,"allowed_file_types":["pdf"],"max_size_mb":25}'::jsonb,
  NULL, true, 5, true, 'system', 'M98_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M98_migration',
  updt_ts = NOW();

INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'EMP_ECL_MUTATED_ROR', 'EMPLOYMENT_APP', 'DOCUMENT_UPLOAD',
  'ECL Mutated RoR (Internal Acquisition Record)',
  'ECL mutated record of rights attached during unit verification.',
  '{"control_type":"DOCUMENT_UPLOAD","stage_code":"UNIT_VERIFICATION","requires_page_no":true,"allowed_file_types":["pdf"],"max_size_mb":25}'::jsonb,
  NULL, true, 6, true, 'system', 'M98_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M98_migration',
  updt_ts = NOW();

COMMIT;
