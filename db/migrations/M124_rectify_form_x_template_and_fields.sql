-- =========================================================================================
-- COALRR MIGRATION M124: RECTIFY FORM_X TEMPLATE CONFIG, SIGNATURES, FIELDS & TRANSLATIONS
-- =========================================================================================
-- Migration File : db/migrations/M124_rectify_form_x_template_and_fields.sql
-- Phase / Plan   : Phase 24 Plan 02 (Form-X Template, Signatures, Dynamic Fields & i18n)
-- Purpose        :
--   1. Rectify public.document_template ('FORM_X') metadata so it maps cleanly to
--      MODULE_CODES.EMPLOYMENT_APP ('EMPLOYMENT_APP') with category 'EMPLOYMENT' and
--      template_name 'Form-X: Prior Employments & Quota Certificate' (replacing legacy
--      'Form-X: Solatium & Additional Compensation Sheet' / category 'COMPENSATION').
--   2. Idempotently register 'form_x.sign.am_pcde' in public.permission and grant it to
--      AREA_LAND_OFFICER (and SUPER_ADMINISTRATOR) in public.role_has_permission.
--   3. Remove duplicate/legacy workflow_state IS NULL rows on public.document_template_signature
--      for 'FORM_X' and idempotently align all 7 canonical ECL-internal signature rows
--      ('DRAFTING', 'UNIT_SUBMITTED', 'AREA_VETTING') 1:1 with Form-X-Template.docx
--      ({LandClerkSignature}, {SurveyorSignature}, {ManagerSignature}, {AgentSignature},
--      {AreaLandOfficerSignature}, {AreaPersonnelManagerSignature}, {AMPCDESignature}).
--   4. Idempotently upsert all 5 user-editable override field rows in
--      public.document_template_field for 'FORM_X' (ApprovalReference, ApprovalDate,
--      EmploymentsAlreadyOffered, CurrentEmploymentSerialNo, Remarks) using i18n label
--      keys (`form_x.field.*`).
--   5. Idempotently upsert trilingual (en, hi, bn) translation entries in
--      public.translation for both 'employment' and 'form_x' namespaces.
--   6. Fail-visible verification block asserting expected counts and invariants.
--
-- Execution Policy (AGENTS.md):
--   - Data-only DML (no DDL). Review and execute manually against PostgreSQL.
--   - Do NOT auto-run via prisma migrate dev.
--   - No schema.prisma changes required; prisma db pull unnecessary after execution.
--   - 100% idempotent and transaction-wrapped.
-- =========================================================================================

BEGIN;

-- -----------------------------------------------------------------------------------------
-- 1. RECTIFY public.document_template ('FORM_X') METADATA
-- -----------------------------------------------------------------------------------------
INSERT INTO public.document_template (
  id,
  template_code,
  template_name,
  description,
  storage_path,
  config,
  is_active,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
VALUES (
  gen_random_uuid()::text,
  'FORM_X',
  'Form-X: Prior Employments & Quota Certificate',
  'Certificate of prior employments offered against approved land area and remaining employment quota (CIL R&R / ECL SOP).',
  'Form-X-Template.docx',
  jsonb_build_object('category', 'EMPLOYMENT', 'module_code', 'EMPLOYMENT_APP'),
  TRUE,
  NOW(),
  NOW(),
  'M124',
  'M124'
)
ON CONFLICT (template_code) DO UPDATE SET
  template_name = EXCLUDED.template_name,
  description   = EXCLUDED.description,
  storage_path  = EXCLUDED.storage_path,
  config        = EXCLUDED.config,
  is_active     = TRUE,
  updt_by       = 'M124',
  updt_ts       = NOW();

-- -----------------------------------------------------------------------------------------
-- 2. IDEMPOTENT REGISTRATION & GRANT OF 'form_x.sign.am_pcde' PERMISSION
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_perm_id_type TEXT;
BEGIN
  SELECT data_type INTO v_perm_id_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name   = 'permission'
    AND column_name  = 'permission_id';

  IF NOT EXISTS (
    SELECT 1 FROM public.permission WHERE name = 'form_x.sign.am_pcde' AND guard_name = 'web'
  ) THEN
    IF v_perm_id_type = 'uuid' THEN
      INSERT INTO public.permission (
        permission_id, name, display_name, description, module, "group", guard_name, entry_ts, updt_ts, entry_by, updt_by
      )
      VALUES (
        gen_random_uuid(),
        'form_x.sign.am_pcde',
        'Sign Form-X (AM PCDE)',
        'Sign statutory Form-X Prior Employments & Quota Certificate as AM (PCDE)',
        'EMPLOYMENT_APP',
        'Document Signatures',
        'web',
        NOW(),
        NOW(),
        'M124',
        'M124'
      );
    ELSE
      INSERT INTO public.permission (
        permission_id, name, display_name, description, module, "group", guard_name, entry_ts, updt_ts, entry_by, updt_by
      )
      VALUES (
        gen_random_uuid()::text,
        'form_x.sign.am_pcde',
        'Sign Form-X (AM PCDE)',
        'Sign statutory Form-X Prior Employments & Quota Certificate as AM (PCDE)',
        'EMPLOYMENT_APP',
        'Document Signatures',
        'web',
        NOW(),
        NOW(),
        'M124',
        'M124'
      );
    END IF;
  END IF;
END $$;

INSERT INTO public.role_has_permission (
  role_id,
  permission_id,
  entry_by,
  entry_ts,
  updt_by,
  updt_ts
)
SELECT
  r.role_id,
  p.permission_id,
  'M124',
  NOW(),
  'M124',
  NOW()
FROM public.role r
JOIN public.permission p
  ON p.name = 'form_x.sign.am_pcde'
 AND p.guard_name = 'web'
WHERE r.name IN ('AREA_LAND_OFFICER', 'Area Land Officer', 'SUPER_ADMINISTRATOR', 'Super Administrator')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- -----------------------------------------------------------------------------------------
-- 3. CLEAN DUPLICATE NULL-STATE SIGNATURES & SYNC 7 CANONICAL 'FORM_X' SIGNATURE SLOTS
-- -----------------------------------------------------------------------------------------
DELETE FROM public.document_template_signature
WHERE template_code = 'FORM_X'
  AND workflow_state IS NULL;

DELETE FROM public.document_template_signature dts
USING public.document_template_signature dup
WHERE dts.template_code = 'FORM_X'
  AND dup.template_code = 'FORM_X'
  AND dts.sig_permission = dup.sig_permission
  AND dts.workflow_state IS NOT DISTINCT FROM dup.workflow_state
  AND dts.id > dup.id;

WITH desired_sigs (
  template_code,
  sig_permission,
  workflow_state,
  placeholders,
  is_required,
  display_order
) AS (
  VALUES
    (
      'FORM_X',
      'form_x.sign.land_clerk',
      'DRAFTING',
      '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_X',
      'form_x.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_X',
      'form_x.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      3
    ),
    (
      'FORM_X',
      'form_x.sign.project_agent',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb,
      TRUE,
      4
    ),
    (
      'FORM_X',
      'form_x.sign.area_land_officer',
      'AREA_VETTING',
      '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb,
      TRUE,
      5
    ),
    (
      'FORM_X',
      'form_x.sign.area_personnel_manager',
      'AREA_VETTING',
      '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb,
      TRUE,
      6
    ),
    (
      'FORM_X',
      'form_x.sign.am_pcde',
      'AREA_VETTING',
      '{"placeholder_key":"AMPCDESignature","label":"AM (PCDE)"}'::jsonb,
      TRUE,
      7
    )
)
UPDATE public.document_template_signature dts
SET
  placeholders  = ds.placeholders,
  is_required   = ds.is_required,
  display_order = ds.display_order,
  updt_by       = 'M124',
  updt_ts       = NOW()
FROM desired_sigs ds
WHERE dts.template_code  = ds.template_code
  AND dts.sig_permission = ds.sig_permission
  AND dts.workflow_state = ds.workflow_state;

WITH desired_sigs (
  template_code,
  sig_permission,
  workflow_state,
  placeholders,
  is_required,
  display_order
) AS (
  VALUES
    (
      'FORM_X',
      'form_x.sign.land_clerk',
      'DRAFTING',
      '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_X',
      'form_x.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_X',
      'form_x.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      3
    ),
    (
      'FORM_X',
      'form_x.sign.project_agent',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb,
      TRUE,
      4
    ),
    (
      'FORM_X',
      'form_x.sign.area_land_officer',
      'AREA_VETTING',
      '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb,
      TRUE,
      5
    ),
    (
      'FORM_X',
      'form_x.sign.area_personnel_manager',
      'AREA_VETTING',
      '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb,
      TRUE,
      6
    ),
    (
      'FORM_X',
      'form_x.sign.am_pcde',
      'AREA_VETTING',
      '{"placeholder_key":"AMPCDESignature","label":"AM (PCDE)"}'::jsonb,
      TRUE,
      7
    )
)
INSERT INTO public.document_template_signature (
  id,
  template_code,
  sig_permission,
  workflow_state,
  placeholders,
  is_required,
  display_order,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
SELECT
  gen_random_uuid()::text,
  ds.template_code,
  ds.sig_permission,
  ds.workflow_state,
  ds.placeholders,
  ds.is_required,
  ds.display_order,
  NOW(),
  NOW(),
  'M124',
  'M124'
FROM desired_sigs ds
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_signature existing
  WHERE existing.template_code  = ds.template_code
    AND existing.sig_permission = ds.sig_permission
    AND existing.workflow_state = ds.workflow_state
);

-- -----------------------------------------------------------------------------------------
-- 4. IDEMPOTENT UPSERT OF public.document_template_field ('FORM_X' — 5 OVERRIDE FIELDS)
-- -----------------------------------------------------------------------------------------
WITH desired_fields (
  template_code,
  field_key,
  field_type,
  label,
  options,
  show_if,
  is_required,
  display_order,
  is_active
) AS (
  VALUES
    ('FORM_X', 'ApprovalReference',         'text',     'form_x.field.approval_reference',           NULL::jsonb, NULL::jsonb, FALSE, 1, TRUE),
    ('FORM_X', 'ApprovalDate',              'date',     'form_x.field.approval_date',                NULL::jsonb, NULL::jsonb, FALSE, 2, TRUE),
    ('FORM_X', 'EmploymentsAlreadyOffered', 'number',   'form_x.field.employments_already_offered',  NULL::jsonb, NULL::jsonb, FALSE, 3, TRUE),
    ('FORM_X', 'CurrentEmploymentSerialNo', 'number',   'form_x.field.current_employment_serial_no', NULL::jsonb, NULL::jsonb, FALSE, 4, TRUE),
    ('FORM_X', 'Remarks',                   'textarea', 'form_x.field.remarks',                      NULL::jsonb, NULL::jsonb, FALSE, 5, TRUE)
)
UPDATE public.document_template_field dtf
SET
  field_type    = df.field_type,
  label         = df.label,
  options       = df.options,
  show_if       = df.show_if,
  is_required   = df.is_required,
  display_order = df.display_order,
  is_active     = df.is_active,
  updt_by       = 'M124',
  updt_ts       = NOW()
FROM desired_fields df
WHERE dtf.template_code = df.template_code
  AND dtf.field_key     = df.field_key;

WITH desired_fields (
  template_code,
  field_key,
  field_type,
  label,
  options,
  show_if,
  is_required,
  display_order,
  is_active
) AS (
  VALUES
    ('FORM_X', 'ApprovalReference',         'text',     'form_x.field.approval_reference',           NULL::jsonb, NULL::jsonb, FALSE, 1, TRUE),
    ('FORM_X', 'ApprovalDate',              'date',     'form_x.field.approval_date',                NULL::jsonb, NULL::jsonb, FALSE, 2, TRUE),
    ('FORM_X', 'EmploymentsAlreadyOffered', 'number',   'form_x.field.employments_already_offered',  NULL::jsonb, NULL::jsonb, FALSE, 3, TRUE),
    ('FORM_X', 'CurrentEmploymentSerialNo', 'number',   'form_x.field.current_employment_serial_no', NULL::jsonb, NULL::jsonb, FALSE, 4, TRUE),
    ('FORM_X', 'Remarks',                   'textarea', 'form_x.field.remarks',                      NULL::jsonb, NULL::jsonb, FALSE, 5, TRUE)
)
INSERT INTO public.document_template_field (
  id,
  template_code,
  field_key,
  field_type,
  label,
  options,
  show_if,
  is_required,
  display_order,
  is_active,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
SELECT
  gen_random_uuid()::text,
  df.template_code,
  df.field_key,
  df.field_type,
  df.label,
  df.options,
  df.show_if,
  df.is_required,
  df.display_order,
  df.is_active,
  NOW(),
  NOW(),
  'M124',
  'M124'
FROM desired_fields df
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_field existing
  WHERE existing.template_code = df.template_code
    AND existing.field_key     = df.field_key
);

-- -----------------------------------------------------------------------------------------
-- 5. TRILINGUAL (EN / HI / BN) TRANSLATION SYNC FOR FORM_X DYNAMIC FIELDS
-- -----------------------------------------------------------------------------------------
INSERT INTO public.language (
  language_id,
  code,
  name,
  native_name,
  direction,
  is_default,
  is_active,
  sort_order,
  entry_by,
  updt_by,
  updt_ts
)
VALUES
  (gen_random_uuid()::text, 'en', 'English', 'English', 'LTR', TRUE,  TRUE, 1, 'M124', 'M124', NOW()),
  (gen_random_uuid()::text, 'hi', 'Hindi',   'हिन्दी',    'LTR', FALSE, TRUE, 2, 'M124', 'M124', NOW()),
  ('BN',                    'bn', 'Bengali', 'বাংলা',    'LTR', FALSE, TRUE, 3, 'M124', 'M124', NOW())
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.translation (
  translation_id,
  module,
  key,
  value,
  language_id,
  entry_by,
  entry_ts,
  updt_by,
  updt_ts
)
SELECT
  gen_random_uuid()::text,
  v.module,
  v.key,
  v.value,
  l.language_id,
  'M124',
  NOW(),
  'M124',
  NOW()
FROM (
  VALUES
    -- Module-scoped keys ('employment')
    ('employment', 'form_x.field.approval_reference',           'en', 'Ref. of Approval (Board Meeting No. / Approval Letter Ref.)'),
    ('employment', 'form_x.field.approval_reference',           'hi', 'अनुमोदन संदर्भ (बोर्ड बैठक सं. / स्वीकृति पत्र संदर्भ)'),
    ('employment', 'form_x.field.approval_reference',           'bn', 'অনুমোদনের সূত্র (বোর্ড সভার নম্বর / অনুমোদন পত্রের সূত্র)'),
    ('employment', 'form_x.field.approval_date',                'en', 'Date of Approval'),
    ('employment', 'form_x.field.approval_date',                'hi', 'अनुमोदन की तिथि'),
    ('employment', 'form_x.field.approval_date',                'bn', 'অনুমোদনের তারিখ'),
    ('employment', 'form_x.field.employments_already_offered',  'en', 'No. of Employments Already Offered / Under Process'),
    ('employment', 'form_x.field.employments_already_offered',  'hi', 'पहले से प्रदान किए गए / प्रक्रियाधीन रोज़गारों की संख्या'),
    ('employment', 'form_x.field.employments_already_offered',  'bn', 'ইতিপূর্বে প্রদত্ত / প্রক্রিয়াধীন কর্মসংস্থানের সংখ্যা'),
    ('employment', 'form_x.field.current_employment_serial_no', 'en', 'Serial No. of This Employment Proposal'),
    ('employment', 'form_x.field.current_employment_serial_no', 'hi', 'इस रोज़गार प्रस्ताव की क्रम संख्या'),
    ('employment', 'form_x.field.current_employment_serial_no', 'bn', 'এই কর্মসংস্থান প্রস্তাবের ক্রমিক নম্বর'),
    ('employment', 'form_x.field.remarks',                      'en', 'Remarks (If Any)'),
    ('employment', 'form_x.field.remarks',                      'hi', 'टिप्पणी (यदि कोई हो)'),
    ('employment', 'form_x.field.remarks',                      'bn', 'মন্তব্য (যদি থাকে)'),

    -- Namespace-direct keys ('form_x') for global t('form_x.field.*') lookup
    ('form_x', 'field.approval_reference',           'en', 'Ref. of Approval (Board Meeting No. / Approval Letter Ref.)'),
    ('form_x', 'field.approval_reference',           'hi', 'अनुमोदन संदर्भ (बोर्ड बैठक सं. / स्वीकृति पत्र संदर्भ)'),
    ('form_x', 'field.approval_reference',           'bn', 'অনুমোদনের সূত্র (বোর্ড সভার নম্বর / অনুমোদন পত্রের সূত্র)'),
    ('form_x', 'field.approval_date',                'en', 'Date of Approval'),
    ('form_x', 'field.approval_date',                'hi', 'अनुमोदन की तिथि'),
    ('form_x', 'field.approval_date',                'bn', 'অনুমোদনের তারিখ'),
    ('form_x', 'field.employments_already_offered',  'en', 'No. of Employments Already Offered / Under Process'),
    ('form_x', 'field.employments_already_offered',  'hi', 'पहले से प्रदान किए गए / प्रक्रियाधीन रोज़गारों की संख्या'),
    ('form_x', 'field.employments_already_offered',  'bn', 'ইতিপূর্বে প্রদত্ত / প্রক্রিয়াধীন কর্মসংস্থানের সংখ্যা'),
    ('form_x', 'field.current_employment_serial_no', 'en', 'Serial No. of This Employment Proposal'),
    ('form_x', 'field.current_employment_serial_no', 'hi', 'इस रोज़गार प्रस्ताव की क्रम संख्या'),
    ('form_x', 'field.current_employment_serial_no', 'bn', 'এই কর্মসংস্থান প্রস্তাবের ক্রমিক নম্বর'),
    ('form_x', 'field.remarks',                      'en', 'Remarks (If Any)'),
    ('form_x', 'field.remarks',                      'hi', 'टिप्पणी (यदि कोई हो)'),
    ('form_x', 'field.remarks',                      'bn', 'মন্তব্য (যদি থাকে)')
) AS v(module, key, lang_code, value)
JOIN public.language l ON l.code = v.lang_code
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value   = EXCLUDED.value,
  updt_by = 'M124',
  updt_ts = NOW();

-- -----------------------------------------------------------------------------------------
-- 6. FAIL-VISIBLE VERIFICATION
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_tpl_name     TEXT;
  v_module_code  TEXT;
  v_category     TEXT;
  v_storage_path TEXT;
  v_perm_grants  INTEGER;
  v_null_sigs    INTEGER;
  v_sig_count    INTEGER;
  v_total_sigs   INTEGER;
  v_field_count  INTEGER;
  v_trans_emp    INTEGER;
  v_trans_fx     INTEGER;
BEGIN
  SELECT template_name, config->>'module_code', config->>'category', storage_path
  INTO v_tpl_name, v_module_code, v_category, v_storage_path
  FROM public.document_template
  WHERE template_code = 'FORM_X' AND is_active = TRUE;

  IF v_tpl_name IS DISTINCT FROM 'Form-X: Prior Employments & Quota Certificate'
     OR v_module_code IS DISTINCT FROM 'EMPLOYMENT_APP'
     OR v_category IS DISTINCT FROM 'EMPLOYMENT'
     OR v_storage_path IS DISTINCT FROM 'Form-X-Template.docx' THEN
    RAISE EXCEPTION 'M124 verification failed: FORM_X template metadata mismatch (name=%, module_code=%, category=%, path=%)',
      v_tpl_name, v_module_code, v_category, v_storage_path;
  END IF;

  SELECT COUNT(*) INTO v_perm_grants
  FROM public.role_has_permission rhp
  JOIN public.permission p ON p.permission_id = rhp.permission_id
  WHERE p.name = 'form_x.sign.am_pcde'
    AND p.guard_name = 'web';

  IF v_perm_grants < 1 THEN
    RAISE EXCEPTION 'M124 verification failed: form_x.sign.am_pcde permission not granted to any role';
  END IF;

  SELECT COUNT(*) INTO v_null_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_X' AND workflow_state IS NULL;

  IF v_null_sigs <> 0 THEN
    RAISE EXCEPTION 'M124 verification failed: found % FORM_X signature rows with NULL workflow_state', v_null_sigs;
  END IF;

  SELECT COUNT(*) INTO v_total_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_X';

  SELECT COUNT(*) INTO v_sig_count
  FROM public.document_template_signature
  WHERE template_code = 'FORM_X'
    AND (
      (sig_permission = 'form_x.sign.land_clerk'             AND workflow_state = 'DRAFTING'       AND placeholders->>'placeholder_key' = 'LandClerkSignature'            AND display_order = 1)
      OR (sig_permission = 'form_x.sign.surveyor'             AND workflow_state = 'DRAFTING'       AND placeholders->>'placeholder_key' = 'SurveyorSignature'             AND display_order = 2)
      OR (sig_permission = 'form_x.sign.colliery_manager'     AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'ManagerSignature'              AND display_order = 3)
      OR (sig_permission = 'form_x.sign.project_agent'        AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'AgentSignature'                AND display_order = 4)
      OR (sig_permission = 'form_x.sign.area_land_officer'    AND workflow_state = 'AREA_VETTING'   AND placeholders->>'placeholder_key' = 'AreaLandOfficerSignature'      AND display_order = 5)
      OR (sig_permission = 'form_x.sign.area_personnel_manager' AND workflow_state = 'AREA_VETTING' AND placeholders->>'placeholder_key' = 'AreaPersonnelManagerSignature' AND display_order = 6)
      OR (sig_permission = 'form_x.sign.am_pcde'              AND workflow_state = 'AREA_VETTING'   AND placeholders->>'placeholder_key' = 'AMPCDESignature'               AND display_order = 7)
    );

  IF v_sig_count <> 7 OR v_total_sigs <> 7 THEN
    RAISE EXCEPTION 'M124 verification failed: expected exactly 7 aligned FORM_X signature rows, got aligned=%, total=%',
      v_sig_count, v_total_sigs;
  END IF;

  SELECT COUNT(*) INTO v_field_count
  FROM public.document_template_field
  WHERE template_code = 'FORM_X'
    AND field_key IN (
      'ApprovalReference',
      'ApprovalDate',
      'EmploymentsAlreadyOffered',
      'CurrentEmploymentSerialNo',
      'Remarks'
    )
    AND is_active = TRUE;

  IF v_field_count <> 5 THEN
    RAISE EXCEPTION 'M124 verification failed: expected 5 active FORM_X document_template_field rows, got %', v_field_count;
  END IF;

  SELECT COUNT(*) INTO v_trans_emp
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'employment'
    AND t.key IN (
      'form_x.field.approval_reference',
      'form_x.field.approval_date',
      'form_x.field.employments_already_offered',
      'form_x.field.current_employment_serial_no',
      'form_x.field.remarks'
    )
    AND l.code IN ('en', 'hi', 'bn');

  SELECT COUNT(*) INTO v_trans_fx
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'form_x'
    AND t.key IN (
      'field.approval_reference',
      'field.approval_date',
      'field.employments_already_offered',
      'field.current_employment_serial_no',
      'field.remarks'
    )
    AND l.code IN ('en', 'hi', 'bn');

  IF v_trans_emp <> 15 OR v_trans_fx <> 15 THEN
    RAISE EXCEPTION 'M124 verification failed: expected 15 employment and 15 form_x trilingual translations, got emp=%, fx=%',
      v_trans_emp, v_trans_fx;
  END IF;

  RAISE NOTICE 'M124 verification passed: FORM_X template (module=%, category=%), signatures=%, fields=%, translations=(emp:%, fx:%)',
    v_module_code, v_category, v_sig_count, v_field_count, v_trans_emp, v_trans_fx;
END $$;

COMMIT;
