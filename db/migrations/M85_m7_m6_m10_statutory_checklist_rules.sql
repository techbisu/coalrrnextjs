-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M85: M7 (R&R PAYROLL), M6 (PAF CENSUS), M10 (EMPLOYMENT)
-- STATUTORY CHECKLIST REQUIREMENT RULES & HARMONIZATION
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: Modules 6, 7, and 10 Statutory Compliance & Checklist Gate Harmonization
--
-- OBJECTIVE:
--   1. Ensure master.app_modules entries exist for 'EMPLOYMENT_APP', 'RNR_PAYROLL', and 'PAF_CENSUS'.
--   2. Seed canonical statutory checklist requirement rules into `master.checklist_requirement_rule`
--      for `module_code = 'EMPLOYMENT_APP'` (Module 10):
--        - EMP_CL_001: Title & Land Ownership Verification (mandatory, show_if: NULL)
--        - EMP_CL_002: Two-Acre Land Loss Eligibility Affidavit (mandatory, show_if: NULL)
--        - EMP_CL_003: One Job Per Family/PAN Undertaking (mandatory, show_if: NULL)
--        - EMP_CL_004: Scrutiny Committee Vetting Report (mandatory, show_if: NULL)
--        - EMP_CL_005: Apex Medical Fitness Certificate (mandatory, show_if: NULL)
--      for `module_code = 'RNR_PAYROLL'` (Module 7):
--        - RNR_CL_001: CIL Statutory Entitlement Floors Audit (mandatory, show_if: NULL)
--        - RNR_CL_002: Joint Verification Sheet & Site Handover (mandatory, show_if: NULL)
--        - RNR_CL_003: Vacating & Demolition Certificate (mandatory, show_if: NULL)
--        - RNR_CL_004: Anti-Duplication Ledger Clearance Undertaking (mandatory, show_if: NULL)
--   3. Update existing `PAF_CL_*` checklist rules for `module_code = 'PAF_CENSUS'` to have show_if = NULL
--      so they are never filtered out during intake/survey.
--
-- IDEMPOTENCY:
--   Safe to execute repeatedly. Uses ON CONFLICT (chk_code) DO UPDATE and validates with assertions.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Ensure master.app_modules entries exist for referential integrity
INSERT INTO master.app_modules (module_code, name, is_active, entry_by, updt_by)
VALUES
  ('EMPLOYMENT_APP', 'Employment Application Verification', true, 'system', 'system'),
  ('RNR_PAYROLL', 'Rehabilitation & Resettlement Payroll', true, 'system', 'system'),
  ('PAF_CENSUS', 'PAF Baseline Census Survey', true, 'system', 'system')
ON CONFLICT (module_code) DO UPDATE SET
  is_active = true,
  updt_by = 'system';

-- 2. Seed M10 (EMPLOYMENT_APP) & M7 (RNR_PAYROLL) Statutory Checklist Requirement Rules
INSERT INTO master.checklist_requirement_rule (
  chk_id,
  chk_code,
  module_code,
  requirement_type,
  title,
  description,
  input_schema,
  show_if,
  min_responses_required,
  is_mandatory,
  display_order,
  is_active,
  entry_by,
  entry_ts,
  updt_ts
)
VALUES
  -- ── Module 10: Employment Application ─────────────────────────────────────
  (
    gen_random_uuid(),
    'EMP_CL_001',
    'EMPLOYMENT_APP',
    'DOCUMENT_UPLOAD',
    'Title & Land Ownership Verification',
    'Verification of land ownership title records and revenue mutation against the acquisition gazette.',
    '{"control_type": "DOCUMENT_UPLOAD", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25}'::jsonb,
    NULL,
    1,
    true,
    10,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'EMP_CL_002',
    'EMPLOYMENT_APP',
    'DOCUMENT_UPLOAD',
    'Two-Acre Land Loss Eligibility Affidavit',
    'Affidavit establishing minimum 2.00 acres land loss threshold per CIL R&R policy employment eligibility.',
    '{"control_type": "DOCUMENT_UPLOAD", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25}'::jsonb,
    NULL,
    1,
    true,
    20,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'EMP_CL_003',
    'EMPLOYMENT_APP',
    'BOOLEAN_DECLARATION',
    'One Job Per Family/PAN Undertaking',
    'Statutory affidavit confirming no prior employment provided against this land parcel or family PAN (BR-1).',
    '{"control_type": "BOOLEAN_DECLARATION", "form_fields": [{"name": "one_job_pan_undertaking_verified", "type": "boolean", "label": "One job per family/PAN statutory compliance verified", "required": true}]}'::jsonb,
    NULL,
    1,
    true,
    30,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'EMP_CL_004',
    'EMPLOYMENT_APP',
    'DOCUMENT_UPLOAD',
    'Scrutiny Committee Vetting Report',
    'Joint Scrutiny Committee vetting report recommending candidate for appointment.',
    '{"control_type": "DOCUMENT_UPLOAD", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25}'::jsonb,
    NULL,
    1,
    true,
    40,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'EMP_CL_005',
    'EMPLOYMENT_APP',
    'DOCUMENT_UPLOAD',
    'Apex Medical Fitness Certificate',
    'Apex Medical Board fitness clearance certificate for colliery employment.',
    '{"control_type": "DOCUMENT_UPLOAD", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25}'::jsonb,
    NULL,
    1,
    true,
    50,
    true,
    'system',
    NOW(),
    NOW()
  ),

  -- ── Module 7: R&R Payroll ────────────────────────────────────────────────
  (
    gen_random_uuid(),
    'RNR_CL_001',
    'RNR_PAYROLL',
    'BOOLEAN_DECLARATION',
    'CIL Statutory Entitlement Floors Audit',
    'Statutory audit verifying all PAF entitlements meet or exceed CIL R&R Policy / RFCTLARR Second Schedule minimum floors.',
    '{"control_type": "BOOLEAN_DECLARATION", "form_fields": [{"name": "statutory_floors_audited", "type": "boolean", "label": "Entitlement calculations meet or exceed CIL R&R policy minimum floors", "required": true}]}'::jsonb,
    NULL,
    1,
    true,
    10,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'RNR_CL_002',
    'RNR_PAYROLL',
    'DOCUMENT_UPLOAD',
    'Joint Verification Sheet & Site Handover',
    'Joint verification sheet signed by Colliery Manager, Revenue Inspector, and PAF head confirming site boundary.',
    '{"control_type": "DOCUMENT_UPLOAD", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25}'::jsonb,
    NULL,
    1,
    true,
    20,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'RNR_CL_003',
    'RNR_PAYROLL',
    'DOCUMENT_UPLOAD',
    'Vacating & Demolition Certificate',
    'Field certificate confirming residential structure vacated, demolished, and unencumbered possession taken.',
    '{"control_type": "DOCUMENT_UPLOAD", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25}'::jsonb,
    NULL,
    1,
    true,
    30,
    true,
    'system',
    NOW(),
    NOW()
  ),
  (
    gen_random_uuid(),
    'RNR_CL_004',
    'RNR_PAYROLL',
    'BOOLEAN_DECLARATION',
    'Anti-Duplication Ledger Clearance Undertaking',
    'Statutory cross-check against public.disbursement_ledger verifying zero duplicate R&R allowance or resettlement plots (BR-2).',
    '{"control_type": "BOOLEAN_DECLARATION", "form_fields": [{"name": "anti_duplication_cleared", "type": "boolean", "label": "Zero duplicate R&R benefits confirmed against entitlement ledger", "required": true}]}'::jsonb,
    NULL,
    1,
    true,
    40,
    true,
    'system',
    NOW(),
    NOW()
  )
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  show_if = EXCLUDED.show_if,
  min_responses_required = EXCLUDED.min_responses_required,
  is_mandatory = EXCLUDED.is_mandatory,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  updt_by = 'system',
  updt_ts = NOW();

-- 3. Update existing PAF_CL_* checklist rules to have show_if = NULL
UPDATE master.checklist_requirement_rule
SET show_if = NULL,
    updt_by = 'system',
    updt_ts = NOW()
WHERE module_code = 'PAF_CENSUS'
  AND chk_code LIKE 'PAF_CL_%';

-- 4. Fail-Visible Assertion Verification
DO $$
DECLARE
  v_emp_count INT;
  v_rnr_count INT;
  v_paf_filtered_count INT;
BEGIN
  -- Verify 5 employment rules exist
  SELECT count(*) INTO v_emp_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'EMPLOYMENT_APP'
    AND chk_code IN ('EMP_CL_001', 'EMP_CL_002', 'EMP_CL_003', 'EMP_CL_004', 'EMP_CL_005');

  IF v_emp_count < 5 THEN
    RAISE EXCEPTION 'M85_FAILED: Expected 5 checklist requirement rules for Module 10 EMPLOYMENT_APP, found %', v_emp_count;
  END IF;

  -- Verify 4 R&R payroll rules exist
  SELECT count(*) INTO v_rnr_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'RNR_PAYROLL'
    AND chk_code IN ('RNR_CL_001', 'RNR_CL_002', 'RNR_CL_003', 'RNR_CL_004');

  IF v_rnr_count < 4 THEN
    RAISE EXCEPTION 'M85_FAILED: Expected 4 checklist requirement rules for Module 7 RNR_PAYROLL, found %', v_rnr_count;
  END IF;

  -- Verify no PAF_CL_* rules retain a non-null show_if
  SELECT count(*) INTO v_paf_filtered_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'PAF_CENSUS'
    AND chk_code LIKE 'PAF_CL_%'
    AND show_if IS NOT NULL;

  IF v_paf_filtered_count > 0 THEN
    RAISE EXCEPTION 'M85_FAILED: Found % PAF_CL_* rules with non-null show_if, expected 0', v_paf_filtered_count;
  END IF;

  RAISE NOTICE 'M85_SUCCESS: Successfully seeded and verified checklist rules for M10 (% rules), M7 (% rules), and PAF show_if reset.', v_emp_count, v_rnr_count;
END $$;

COMMIT;
