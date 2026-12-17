-- =========================================================================================
-- COALRR MIGRATION M120: RECTIFY FORM_A TEMPLATE CONFIG, SIGNATURES, FIELDS & TRANSLATIONS
-- =========================================================================================
-- Migration File : db/migrations/M120_rectify_form_a_template_and_fields.sql
-- Phase / Plan   : Phase 20 Plan 02 (Form-A Template, Signatures, Dynamic Fields & i18n)
-- Purpose        :
--   1. Rectify public.document_template ('FORM_A') metadata so it maps cleanly to
--      MODULE_CODES.EMPLOYMENT_APP ('EMPLOYMENT_APP') as 'Form-A: Landowner Employment
--      Nomination Deed' (replacing legacy PAF_CENSUS baseline survey metadata).
--   2. Idempotently ensure the 3 canonical ECL-internal signature rows exist in
--      public.document_template_signature for 'FORM_A' ('DRAFTING' / 'UNIT_SUBMITTED')
--      with placeholder keys matching Form-A-Template.docx ({LandClerkSignature},
--      {SurveyorSignature}, {ManagerSignature}).
--   3. Idempotently upsert the 4 user-supplied additional-info field rows in
--      public.document_template_field for 'FORM_A' (FatherName, NomineeFatherName,
--      NominationReason, NomineePanNo) using i18n label keys.
--   4. Idempotently upsert trilingual (en, hi, bn) translation entries in
--      public.translation for both 'employment' and 'form_a' namespaces.
--   5. Fail-visible verification block asserting expected counts and invariants.
--
-- Execution Policy (AGENTS.md):
--   - Data-only DML (no DDL). Review and execute manually against PostgreSQL.
--   - Do NOT auto-run via prisma migrate dev.
--   - No schema.prisma changes required; prisma db pull unnecessary after execution.
--   - 100% idempotent and transaction-wrapped.
-- =========================================================================================

BEGIN;

-- -----------------------------------------------------------------------------------------
-- 1. RECTIFY public.document_template ('FORM_A') METADATA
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
  'FORM_A',
  'Form-A: Landowner Employment Nomination Deed',
  'Statutory Form-A nomination of family member for R&R employment against acquired land plots.',
  'Form-A-Template.docx',
  jsonb_build_object('category', 'EMPLOYMENT', 'module_code', 'EMPLOYMENT_APP'),
  TRUE,
  NOW(),
  NOW(),
  'M120',
  'M120'
)
ON CONFLICT (template_code) DO UPDATE SET
  template_name = EXCLUDED.template_name,
  description   = EXCLUDED.description,
  storage_path  = EXCLUDED.storage_path,
  config        = EXCLUDED.config,
  is_active     = TRUE,
  updt_by       = 'M120',
  updt_ts       = NOW();

-- -----------------------------------------------------------------------------------------
-- 2. IDEMPOTENT SYNC OF public.document_template_signature ('FORM_A' — 3 ECL INTERNAL SLOTS)
-- -----------------------------------------------------------------------------------------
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
      'FORM_A',
      'form_a.sign.land_clerk',
      'DRAFTING',
      '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_A',
      'form_a.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_A',
      'form_a.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      3
    )
)
UPDATE public.document_template_signature dts
SET
  placeholders  = ds.placeholders,
  is_required   = ds.is_required,
  display_order = ds.display_order,
  updt_by       = 'M120',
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
      'FORM_A',
      'form_a.sign.land_clerk',
      'DRAFTING',
      '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_A',
      'form_a.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_A',
      'form_a.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      3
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
  'M120',
  'M120'
FROM desired_sigs ds
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_signature existing
  WHERE existing.template_code  = ds.template_code
    AND existing.sig_permission = ds.sig_permission
    AND existing.workflow_state = ds.workflow_state
);

-- -----------------------------------------------------------------------------------------
-- 3. IDEMPOTENT UPSERT OF public.document_template_field ('FORM_A' — 4 USER-SUPPLIED FIELDS)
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
    ('FORM_A', 'FatherName',        'text',     'form_a.field.father_name',         NULL::jsonb, NULL::jsonb, TRUE,  1, TRUE),
    ('FORM_A', 'NomineeFatherName', 'text',     'form_a.field.nominee_father_name', NULL::jsonb, NULL::jsonb, TRUE,  2, TRUE),
    ('FORM_A', 'NominationReason',  'textarea', 'form_a.field.nomination_reason',   NULL::jsonb, NULL::jsonb, TRUE,  3, TRUE),
    ('FORM_A', 'NomineePanNo',      'text',     'form_a.field.nominee_pan_no',      NULL::jsonb, NULL::jsonb, FALSE, 4, TRUE)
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
  updt_by       = 'M120',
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
    ('FORM_A', 'FatherName',        'text',     'form_a.field.father_name',         NULL::jsonb, NULL::jsonb, TRUE,  1, TRUE),
    ('FORM_A', 'NomineeFatherName', 'text',     'form_a.field.nominee_father_name', NULL::jsonb, NULL::jsonb, TRUE,  2, TRUE),
    ('FORM_A', 'NominationReason',  'textarea', 'form_a.field.nomination_reason',   NULL::jsonb, NULL::jsonb, TRUE,  3, TRUE),
    ('FORM_A', 'NomineePanNo',      'text',     'form_a.field.nominee_pan_no',      NULL::jsonb, NULL::jsonb, FALSE, 4, TRUE)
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
  'M120',
  'M120'
FROM desired_fields df
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_field existing
  WHERE existing.template_code = df.template_code
    AND existing.field_key     = df.field_key
);

-- -----------------------------------------------------------------------------------------
-- 4. TRILINGUAL (EN / HI / BN) TRANSLATION SYNC FOR FORM_A DYNAMIC FIELDS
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
  (gen_random_uuid()::text, 'en', 'English', 'English', 'LTR', TRUE,  TRUE, 1, 'M120', 'M120', NOW()),
  (gen_random_uuid()::text, 'hi', 'Hindi',   'हिन्दी',    'LTR', FALSE, TRUE, 2, 'M120', 'M120', NOW()),
  ('BN',                    'bn', 'Bengali', 'বাংলা',    'LTR', FALSE, TRUE, 3, 'M120', 'M120', NOW())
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
  'M120',
  NOW(),
  'M120',
  NOW()
FROM (
  VALUES
    -- Module-scoped keys ('employment')
    ('employment', 'form_a.field.father_name',         'en', 'Father''s Name of the Land Loser'),
    ('employment', 'form_a.field.father_name',         'hi', 'भूमि विस्थापित के पिता का नाम'),
    ('employment', 'form_a.field.father_name',         'bn', 'ভূমিহারা ব্যক্তির পিতার নাম'),
    ('employment', 'form_a.field.nominee_father_name', 'en', 'Father''s / Husband''s Name of the Nominee'),
    ('employment', 'form_a.field.nominee_father_name', 'hi', 'नामिती के पिता / पति का नाम'),
    ('employment', 'form_a.field.nominee_father_name', 'bn', 'মনোনীত ব্যক্তির পিতা / স্বামীর নাম'),
    ('employment', 'form_a.field.nomination_reason',   'en', 'Reason for Nomination'),
    ('employment', 'form_a.field.nomination_reason',   'hi', 'नामांकन का कारण'),
    ('employment', 'form_a.field.nomination_reason',   'bn', 'মনোনয়নের কারণ'),
    ('employment', 'form_a.field.nominee_pan_no',      'en', 'Nominee PAN Number (Optional)'),
    ('employment', 'form_a.field.nominee_pan_no',      'hi', 'नामिती का पैन नंबर (वैकल्पिक)'),
    ('employment', 'form_a.field.nominee_pan_no',      'bn', 'মনোনীত ব্যক্তির প্যান (PAN) নম্বর (ঐচ্ছিক)'),
    -- Namespace-direct keys ('form_a') for global t('form_a.field.*') lookup
    ('form_a', 'field.father_name',         'en', 'Father''s Name of the Land Loser'),
    ('form_a', 'field.father_name',         'hi', 'भूमि विस्थापित के पिता का नाम'),
    ('form_a', 'field.father_name',         'bn', 'ভূমিহারা ব্যক্তির পিতার নাম'),
    ('form_a', 'field.nominee_father_name', 'en', 'Father''s / Husband''s Name of the Nominee'),
    ('form_a', 'field.nominee_father_name', 'hi', 'नामिती के पिता / पति का नाम'),
    ('form_a', 'field.nominee_father_name', 'bn', 'মনোনীত ব্যক্তির পিতা / স্বামীর নাম'),
    ('form_a', 'field.nomination_reason',   'en', 'Reason for Nomination'),
    ('form_a', 'field.nomination_reason',   'hi', 'नामांकन का कारण'),
    ('form_a', 'field.nomination_reason',   'bn', 'মনোনয়নের কারণ'),
    ('form_a', 'field.nominee_pan_no',      'en', 'Nominee PAN Number (Optional)'),
    ('form_a', 'field.nominee_pan_no',      'hi', 'नामिती का पैन नंबर (वैकल्पिक)'),
    ('form_a', 'field.nominee_pan_no',      'bn', 'মনোনীত ব্যক্তির প্যান (PAN) নম্বর (ঐচ্ছিক)')
) AS v(module, key, lang_code, value)
JOIN public.language l ON l.code = v.lang_code
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value   = EXCLUDED.value,
  updt_by = 'M120',
  updt_ts = NOW();

-- -----------------------------------------------------------------------------------------
-- 5. FAIL-VISIBLE VERIFICATION
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_module_code  TEXT;
  v_category     TEXT;
  v_sig_count    INTEGER;
  v_field_count  INTEGER;
  v_trans_emp    INTEGER;
  v_trans_fa     INTEGER;
BEGIN
  SELECT config->>'module_code', config->>'category'
  INTO v_module_code, v_category
  FROM public.document_template
  WHERE template_code = 'FORM_A' AND is_active = TRUE;

  IF v_module_code IS DISTINCT FROM 'EMPLOYMENT_APP' OR v_category IS DISTINCT FROM 'EMPLOYMENT' THEN
    RAISE EXCEPTION 'M120 verification failed: FORM_A template config mismatch (module_code=%, category=%)',
      v_module_code, v_category;
  END IF;

  SELECT COUNT(*) INTO v_sig_count
  FROM public.document_template_signature
  WHERE template_code = 'FORM_A'
    AND sig_permission IN ('form_a.sign.land_clerk', 'form_a.sign.surveyor', 'form_a.sign.colliery_manager')
    AND workflow_state IN ('DRAFTING', 'UNIT_SUBMITTED');

  IF v_sig_count <> 3 THEN
    RAISE EXCEPTION 'M120 verification failed: expected 3 FORM_A signature rows, got %', v_sig_count;
  END IF;

  SELECT COUNT(*) INTO v_field_count
  FROM public.document_template_field
  WHERE template_code = 'FORM_A'
    AND field_key IN ('FatherName', 'NomineeFatherName', 'NominationReason', 'NomineePanNo')
    AND is_active = TRUE;

  IF v_field_count <> 4 THEN
    RAISE EXCEPTION 'M120 verification failed: expected 4 active FORM_A document_template_field rows, got %', v_field_count;
  END IF;

  SELECT COUNT(*) INTO v_trans_emp
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'employment'
    AND t.key IN (
      'form_a.field.father_name',
      'form_a.field.nominee_father_name',
      'form_a.field.nomination_reason',
      'form_a.field.nominee_pan_no'
    )
    AND l.code IN ('en', 'hi', 'bn');

  SELECT COUNT(*) INTO v_trans_fa
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'form_a'
    AND t.key IN (
      'field.father_name',
      'field.nominee_father_name',
      'field.nomination_reason',
      'field.nominee_pan_no'
    )
    AND l.code IN ('en', 'hi', 'bn');

  IF v_trans_emp <> 12 OR v_trans_fa <> 12 THEN
    RAISE EXCEPTION 'M120 verification failed: expected 12 employment and 12 form_a trilingual translations, got emp=%, fa=%',
      v_trans_emp, v_trans_fa;
  END IF;

  RAISE NOTICE 'M120 verification passed: FORM_A template (module=%, category=%), signatures=%, fields=%, translations=(emp:%, fa:%)',
    v_module_code, v_category, v_sig_count, v_field_count, v_trans_emp, v_trans_fa;
END $$;

COMMIT;
