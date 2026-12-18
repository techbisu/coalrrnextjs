-- =========================================================================================
-- COALRR MIGRATION M121: RECTIFY FORM_B TEMPLATE CONFIG, SIGNATURES, FIELDS & TRANSLATIONS
-- =========================================================================================
-- Migration File : db/migrations/M121_rectify_form_b_template_and_fields.sql
-- Phase / Plan   : Phase 21 Plan 02 (Form-B Template, Signatures, Dynamic Fields & i18n)
-- Purpose        :
--   1. Rectify public.document_template ('FORM_B') metadata so it maps cleanly to
--      MODULE_CODES.EMPLOYMENT_APP ('EMPLOYMENT_APP') as 'Form-B: Certificate of
--      Possession of Land' (replacing legacy 'Form-B: Nominee Entitlement & Affidavit'
--      metadata).
--   2. Idempotently register 'form_b.sign.land_clerk' in public.permission and grant it
--      to LAND_CLERK (and SUPER_ADMINISTRATOR) in public.role_has_permission.
--   3. Remove duplicate/legacy workflow_state IS NULL rows on public.document_template_signature
--      for 'FORM_B' and idempotently align all 4 canonical ECL-internal signature rows
--      ('DRAFTING' / 'UNIT_SUBMITTED') 1:1 with Form-B-Template.docx ({LandClerkSignature},
--      {SurveyorSignature}, {ManagerSignature}, {AgentSignature}).
--   4. Idempotently upsert the 10 user-editable / additional-info field rows in
--      public.document_template_field for 'FORM_B' (PackageDealReference, RelaxationReference,
--      ObjectionStatus, WorkingAreaStatus, PreviousAcquisitionStatus, ErstwhileManagementStatus,
--      NationalizationDamageStatus, StateGovernmentLandStatus, MutationStatus,
--      LandInventoryStatus) using i18n label keys.
--   5. Idempotently upsert trilingual (en, hi, bn) translation entries in
--      public.translation for both 'employment' and 'form_b' namespaces.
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
-- 1. RECTIFY public.document_template ('FORM_B') METADATA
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
  'FORM_B',
  'Form-B: Certificate of Possession of Land',
  'Statutory Form-B Certificate of Possession of Land by Colliery / Unit (18 certification items and plot-wise possession schedule).',
  'Form-B-Template.docx',
  jsonb_build_object('category', 'EMPLOYMENT', 'module_code', 'EMPLOYMENT_APP'),
  TRUE,
  NOW(),
  NOW(),
  'M121',
  'M121'
)
ON CONFLICT (template_code) DO UPDATE SET
  template_name = EXCLUDED.template_name,
  description   = EXCLUDED.description,
  storage_path  = EXCLUDED.storage_path,
  config        = EXCLUDED.config,
  is_active     = TRUE,
  updt_by       = 'M121',
  updt_ts       = NOW();

-- -----------------------------------------------------------------------------------------
-- 2. IDEMPOTENT REGISTRATION & GRANT OF 'form_b.sign.land_clerk' PERMISSION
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
    SELECT 1 FROM public.permission WHERE name = 'form_b.sign.land_clerk' AND guard_name = 'web'
  ) THEN
    IF v_perm_id_type = 'uuid' THEN
      INSERT INTO public.permission (
        permission_id, name, display_name, description, module, "group", guard_name, entry_ts, updt_ts, entry_by, updt_by
      )
      VALUES (
        gen_random_uuid(),
        'form_b.sign.land_clerk',
        'Sign Form-B (Land Clerk)',
        'Sign statutory Form-B Certificate of Possession of Land as Land Clerk / Dealing Assistant',
        'EMPLOYMENT_APP',
        'Document Signatures',
        'web',
        NOW(),
        NOW(),
        'M121',
        'M121'
      );
    ELSE
      INSERT INTO public.permission (
        permission_id, name, display_name, description, module, "group", guard_name, entry_ts, updt_ts, entry_by, updt_by
      )
      VALUES (
        gen_random_uuid()::text,
        'form_b.sign.land_clerk',
        'Sign Form-B (Land Clerk)',
        'Sign statutory Form-B Certificate of Possession of Land as Land Clerk / Dealing Assistant',
        'EMPLOYMENT_APP',
        'Document Signatures',
        'web',
        NOW(),
        NOW(),
        'M121',
        'M121'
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
  'M121',
  NOW(),
  'M121',
  NOW()
FROM public.role r
JOIN public.permission p
  ON p.name = 'form_b.sign.land_clerk'
 AND p.guard_name = 'web'
WHERE r.name IN ('LAND_CLERK', 'Land Clerk', 'SUPER_ADMINISTRATOR', 'Super Administrator')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- -----------------------------------------------------------------------------------------
-- 3. CLEAN DUPLICATE NULL-STATE SIGNATURES & SYNC 4 CANONICAL 'FORM_B' SIGNATURE SLOTS
-- -----------------------------------------------------------------------------------------
DELETE FROM public.document_template_signature
WHERE template_code = 'FORM_B'
  AND workflow_state IS NULL;

DELETE FROM public.document_template_signature dts
USING public.document_template_signature dup
WHERE dts.template_code = 'FORM_B'
  AND dup.template_code = 'FORM_B'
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
      'FORM_B',
      'form_b.sign.land_clerk',
      'DRAFTING',
      '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_B',
      'form_b.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_B',
      'form_b.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      3
    ),
    (
      'FORM_B',
      'form_b.sign.project_agent',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb,
      TRUE,
      4
    )
)
UPDATE public.document_template_signature dts
SET
  placeholders  = ds.placeholders,
  is_required   = ds.is_required,
  display_order = ds.display_order,
  updt_by       = 'M121',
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
      'FORM_B',
      'form_b.sign.land_clerk',
      'DRAFTING',
      '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_B',
      'form_b.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_B',
      'form_b.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      3
    ),
    (
      'FORM_B',
      'form_b.sign.project_agent',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb,
      TRUE,
      4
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
  'M121',
  'M121'
FROM desired_sigs ds
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_signature existing
  WHERE existing.template_code  = ds.template_code
    AND existing.sig_permission = ds.sig_permission
    AND existing.workflow_state = ds.workflow_state
);

-- -----------------------------------------------------------------------------------------
-- 4. IDEMPOTENT UPSERT OF public.document_template_field ('FORM_B' — 10 ADDITIONAL FIELDS)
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
    ('FORM_B', 'PackageDealReference',        'text',   'form_b.field.package_deal_reference',         NULL::jsonb,           NULL::jsonb, FALSE,  1, TRUE),
    ('FORM_B', 'RelaxationReference',         'text',   'form_b.field.relaxation_reference',           NULL::jsonb,           NULL::jsonb, FALSE,  2, TRUE),
    ('FORM_B', 'ObjectionStatus',             'text',   'form_b.field.objection_status',               NULL::jsonb,           NULL::jsonb, FALSE,  3, TRUE),
    ('FORM_B', 'WorkingAreaStatus',           'select', 'form_b.field.working_area_status',            '["Yes","No"]'::jsonb, NULL::jsonb, TRUE,   4, TRUE),
    ('FORM_B', 'PreviousAcquisitionStatus',   'text',   'form_b.field.previous_acquisition_status',    NULL::jsonb,           NULL::jsonb, TRUE,   5, TRUE),
    ('FORM_B', 'ErstwhileManagementStatus',   'text',   'form_b.field.erstwhile_management_status',    NULL::jsonb,           NULL::jsonb, TRUE,   6, TRUE),
    ('FORM_B', 'NationalizationDamageStatus', 'text',   'form_b.field.nationalization_damage_status',  NULL::jsonb,           NULL::jsonb, TRUE,   7, TRUE),
    ('FORM_B', 'StateGovernmentLandStatus',   'text',   'form_b.field.state_government_land_status',   NULL::jsonb,           NULL::jsonb, TRUE,   8, TRUE),
    ('FORM_B', 'MutationStatus',              'text',   'form_b.field.mutation_status',                NULL::jsonb,           NULL::jsonb, TRUE,   9, TRUE),
    ('FORM_B', 'LandInventoryStatus',         'text',   'form_b.field.land_inventory_status',          NULL::jsonb,           NULL::jsonb, TRUE,  10, TRUE)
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
  updt_by       = 'M121',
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
    ('FORM_B', 'PackageDealReference',        'text',   'form_b.field.package_deal_reference',         NULL::jsonb,           NULL::jsonb, FALSE,  1, TRUE),
    ('FORM_B', 'RelaxationReference',         'text',   'form_b.field.relaxation_reference',           NULL::jsonb,           NULL::jsonb, FALSE,  2, TRUE),
    ('FORM_B', 'ObjectionStatus',             'text',   'form_b.field.objection_status',               NULL::jsonb,           NULL::jsonb, FALSE,  3, TRUE),
    ('FORM_B', 'WorkingAreaStatus',           'select', 'form_b.field.working_area_status',            '["Yes","No"]'::jsonb, NULL::jsonb, TRUE,   4, TRUE),
    ('FORM_B', 'PreviousAcquisitionStatus',   'text',   'form_b.field.previous_acquisition_status',    NULL::jsonb,           NULL::jsonb, TRUE,   5, TRUE),
    ('FORM_B', 'ErstwhileManagementStatus',   'text',   'form_b.field.erstwhile_management_status',    NULL::jsonb,           NULL::jsonb, TRUE,   6, TRUE),
    ('FORM_B', 'NationalizationDamageStatus', 'text',   'form_b.field.nationalization_damage_status',  NULL::jsonb,           NULL::jsonb, TRUE,   7, TRUE),
    ('FORM_B', 'StateGovernmentLandStatus',   'text',   'form_b.field.state_government_land_status',   NULL::jsonb,           NULL::jsonb, TRUE,   8, TRUE),
    ('FORM_B', 'MutationStatus',              'text',   'form_b.field.mutation_status',                NULL::jsonb,           NULL::jsonb, TRUE,   9, TRUE),
    ('FORM_B', 'LandInventoryStatus',         'text',   'form_b.field.land_inventory_status',          NULL::jsonb,           NULL::jsonb, TRUE,  10, TRUE)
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
  'M121',
  'M121'
FROM desired_fields df
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_field existing
  WHERE existing.template_code = df.template_code
    AND existing.field_key     = df.field_key
);

-- -----------------------------------------------------------------------------------------
-- 5. TRILINGUAL (EN / HI / BN) TRANSLATION SYNC FOR FORM_B DYNAMIC FIELDS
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
  (gen_random_uuid()::text, 'en', 'English', 'English', 'LTR', TRUE,  TRUE, 1, 'M121', 'M121', NOW()),
  (gen_random_uuid()::text, 'hi', 'Hindi',   'हिन्दी',    'LTR', FALSE, TRUE, 2, 'M121', 'M121', NOW()),
  ('BN',                    'bn', 'Bengali', 'বাংলা',    'LTR', FALSE, TRUE, 3, 'M121', 'M121', NOW())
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
  'M121',
  NOW(),
  'M121',
  NOW()
FROM (
  VALUES
    -- Module-scoped keys ('employment')
    ('employment', 'form_b.field.package_deal_reference',        'en', 'Package Deal Approval Reference No. (Optional)'),
    ('employment', 'form_b.field.package_deal_reference',        'hi', 'पैकेज डील अनुमोदन संदर्भ संख्या (वैकल्पिक)'),
    ('employment', 'form_b.field.package_deal_reference',        'bn', 'প্যাকেজ ডিল অনুমোদন রেফারেন্স নম্বর (ঐচ্ছিক)'),
    ('employment', 'form_b.field.relaxation_reference',          'en', 'Norm / R&R Policy Relaxation Reference No. (Optional)'),
    ('employment', 'form_b.field.relaxation_reference',          'hi', 'मानदंड / आर एंड आर नीति में छूट संदर्भ संख्या (वैकल्पिक)'),
    ('employment', 'form_b.field.relaxation_reference',          'bn', 'নিয়ম / আর অ্যান্ড আর নীতি শিথিলকরণ রেফারেন্স নম্বর (ঐচ্ছিক)'),
    ('employment', 'form_b.field.objection_status',              'en', 'Objection Received & Current Status (Optional)'),
    ('employment', 'form_b.field.objection_status',              'hi', 'अब तक प्राप्त आपत्ति एवं उसकी वर्तमान स्थिति (वैकल्पिक)'),
    ('employment', 'form_b.field.objection_status',              'bn', 'এ পর্যন্ত প্রাপ্ত আপত্তি ও তার বর্তমান অবস্থা (ঐচ্ছিক)'),
    ('employment', 'form_b.field.working_area_status',           'en', 'Lying Over Approved Working Area'),
    ('employment', 'form_b.field.working_area_status',           'hi', 'क्या उक्त भूमि अनुमोदित कार्य क्षेत्र के अंतर्गत स्थित है'),
    ('employment', 'form_b.field.working_area_status',           'bn', 'উক্ত জমি অনুমোদিত কর্মক্ষেত্রের অধীনে অবস্থিত কিনা'),
    ('employment', 'form_b.field.previous_acquisition_status',   'en', 'Never Previously Acquired / Belongs to ECL Status'),
    ('employment', 'form_b.field.previous_acquisition_status',   'hi', 'क्या भूमि पूर्व में ECL द्वारा अधिग्रहित/क्रय नहीं की गई है या ECL की नहीं है'),
    ('employment', 'form_b.field.previous_acquisition_status',   'bn', 'উক্ত জমি পূর্বে ECL কর্তৃক অধিগ্রহণ/ক্রয় করা হয়নি বা ECL-এর মালিকানাধীন নয়'),
    ('employment', 'form_b.field.erstwhile_management_status',   'en', 'Acquired / Purchased by Erstwhile Management Status'),
    ('employment', 'form_b.field.erstwhile_management_status',   'hi', 'क्या उक्त भूमि पूर्ववर्ती प्रबंधन द्वारा अधिग्रहित/क्रय की गई थी'),
    ('employment', 'form_b.field.erstwhile_management_status',   'bn', 'উক্ত জমি পূর্বতন ব্যবস্থাপনা কর্তৃক অধিগ্রহণ/ক্রয় করা হয়েছিল কিনা'),
    ('employment', 'form_b.field.nationalization_damage_status', 'en', 'Affected / Damaged Before Nationalization Status'),
    ('employment', 'form_b.field.nationalization_damage_status', 'hi', 'क्या उक्त भूमि राष्ट्रीयकरण से पूर्व प्रभावित/क्षतिग्रस्त हुई थी'),
    ('employment', 'form_b.field.nationalization_damage_status', 'bn', 'উক্ত জমি জাতীয়করণের পূর্বে ক্ষতিগ্রস্ত/প্রভাবিত হয়েছিল কিনা'),
    ('employment', 'form_b.field.state_government_land_status',  'en', 'State Government / Vested Land Status'),
    ('employment', 'form_b.field.state_government_land_status',  'hi', 'क्या उक्त भूमि राज्य सरकार / निहित (वेस्टेड) भूमि है'),
    ('employment', 'form_b.field.state_government_land_status',  'bn', 'উক্ত জমি রাজ্য সরকার বা খাস/ন্যস্ত (ভেস্টেড) জমি কিনা'),
    ('employment', 'form_b.field.mutation_status',               'en', 'Mutation Status in Favor of ECL'),
    ('employment', 'form_b.field.mutation_status',               'hi', 'क्या उक्त भूमि का ECL के पक्ष में नामांतरण (म्यूटेशन) हो गया है'),
    ('employment', 'form_b.field.mutation_status',               'bn', 'উক্ত জমি ECL-এর অনুকূলে নামজারি (মিউটেশন) হয়েছে কিনা'),
    ('employment', 'form_b.field.land_inventory_status',         'en', 'Bound Register & Computerized Land Inventory Status'),
    ('employment', 'form_b.field.land_inventory_status',         'hi', 'बाउंड पृष्ठांकित रजिस्टर एवं कंप्यूटरीकृत भूमि इन्वेंटरी स्थिति'),
    ('employment', 'form_b.field.land_inventory_status',         'bn', 'বাঁধাইকৃত পৃষ্ঠাঙ্কিত খাতা ও কম্পিউটারাইজড ভূমি ইনভেন্টরি তথ্যভাণ্ডারে নথিভুক্তি অবস্থা'),
    -- Namespace-direct keys ('form_b') for global t('form_b.field.*') lookup
    ('form_b', 'field.package_deal_reference',        'en', 'Package Deal Approval Reference No. (Optional)'),
    ('form_b', 'field.package_deal_reference',        'hi', 'पैकेज डील अनुमोदन संदर्भ संख्या (वैकल्पिक)'),
    ('form_b', 'field.package_deal_reference',        'bn', 'প্যাকেজ ডিল অনুমোদন রেফারেন্স নম্বর (ঐচ্ছিক)'),
    ('form_b', 'field.relaxation_reference',          'en', 'Norm / R&R Policy Relaxation Reference No. (Optional)'),
    ('form_b', 'field.relaxation_reference',          'hi', 'मानदंड / आर एंड आर नीति में छूट संदर्भ संख्या (वैकल्पिक)'),
    ('form_b', 'field.relaxation_reference',          'bn', 'নিয়ম / আর অ্যান্ড আর নীতি শিথিলকরণ রেফারেন্স নম্বর (ঐচ্ছিক)'),
    ('form_b', 'field.objection_status',              'en', 'Objection Received & Current Status (Optional)'),
    ('form_b', 'field.objection_status',              'hi', 'अब तक प्राप्त आपत्ति एवं उसकी वर्तमान स्थिति (वैकल्पिक)'),
    ('form_b', 'field.objection_status',              'bn', 'এ পর্যন্ত প্রাপ্ত আপত্তি ও তার বর্তমান অবস্থা (ঐচ্ছিক)'),
    ('form_b', 'field.working_area_status',           'en', 'Lying Over Approved Working Area'),
    ('form_b', 'field.working_area_status',           'hi', 'क्या उक्त भूमि अनुमोदित कार्य क्षेत्र के अंतर्गत स्थित है'),
    ('form_b', 'field.working_area_status',           'bn', 'উক্ত জমি অনুমোদিত কর্মক্ষেত্রের অধীনে অবস্থিত কিনা'),
    ('form_b', 'field.previous_acquisition_status',   'en', 'Never Previously Acquired / Belongs to ECL Status'),
    ('form_b', 'field.previous_acquisition_status',   'hi', 'क्या भूमि पूर्व में ECL द्वारा अधिग्रहित/क्रय नहीं की गई है या ECL की नहीं है'),
    ('form_b', 'field.previous_acquisition_status',   'bn', 'উক্ত জমি পূর্বে ECL কর্তৃক অধিগ্রহণ/ক্রয় করা হয়নি বা ECL-এর মালিকানাধীন নয়'),
    ('form_b', 'field.erstwhile_management_status',   'en', 'Acquired / Purchased by Erstwhile Management Status'),
    ('form_b', 'field.erstwhile_management_status',   'hi', 'क्या उक्त भूमि पूर्ववर्ती प्रबंधन द्वारा अधिग्रहित/क्रय की गई थी'),
    ('form_b', 'field.erstwhile_management_status',   'bn', 'উক্ত জমি পূর্বতন ব্যবস্থাপনা কর্তৃক অধিগ্রহণ/ক্রয় করা হয়েছিল কিনা'),
    ('form_b', 'field.nationalization_damage_status', 'en', 'Affected / Damaged Before Nationalization Status'),
    ('form_b', 'field.nationalization_damage_status', 'hi', 'क्या उक्त भूमि राष्ट्रीयकरण से पूर्व प्रभावित/क्षतिग्रस्त हुई थी'),
    ('form_b', 'field.nationalization_damage_status', 'bn', 'উক্ত জমি জাতীয়করণের পূর্বে ক্ষতিগ্রস্ত/প্রভাবিত হয়েছিল কিনা'),
    ('form_b', 'field.state_government_land_status',  'en', 'State Government / Vested Land Status'),
    ('form_b', 'field.state_government_land_status',  'hi', 'क्या उक्त भूमि राज्य सरकार / निहित (वेस्टेड) भूमि है'),
    ('form_b', 'field.state_government_land_status',  'bn', 'উক্ত জমি রাজ্য সরকার বা খাস/ন্যস্ত (ভেস্টেড) জমি কিনা'),
    ('form_b', 'field.mutation_status',               'en', 'Mutation Status in Favor of ECL'),
    ('form_b', 'field.mutation_status',               'hi', 'क्या उक्त भूमि का ECL के पक्ष में नामांतरण (म्यूटेशन) हो गया है'),
    ('form_b', 'field.mutation_status',               'bn', 'উক্ত জমি ECL-এর অনুকূলে নামজারি (মিউটেশন) হয়েছে কিনা'),
    ('form_b', 'field.land_inventory_status',         'en', 'Bound Register & Computerized Land Inventory Status'),
    ('form_b', 'field.land_inventory_status',         'hi', 'बाउंड पृष्ठांकित रजिस्टर एवं कंप्यूटरीकृत भूमि इन्वेंटरी स्थिति'),
    ('form_b', 'field.land_inventory_status',         'bn', 'বাঁধাইকৃত পৃষ্ঠাঙ্কিত খাতা ও কম্পিউটারাইজড ভূমি ইনভেন্টরি তথ্যভাণ্ডারে নথিভুক্তি অবস্থা')
) AS v(module, key, lang_code, value)
JOIN public.language l ON l.code = v.lang_code
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value   = EXCLUDED.value,
  updt_by = 'M121',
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
  v_field_count  INTEGER;
  v_trans_emp    INTEGER;
  v_trans_fb     INTEGER;
BEGIN
  SELECT template_name, config->>'module_code', config->>'category', storage_path
  INTO v_tpl_name, v_module_code, v_category, v_storage_path
  FROM public.document_template
  WHERE template_code = 'FORM_B' AND is_active = TRUE;

  IF v_tpl_name IS DISTINCT FROM 'Form-B: Certificate of Possession of Land'
     OR v_module_code IS DISTINCT FROM 'EMPLOYMENT_APP'
     OR v_category IS DISTINCT FROM 'EMPLOYMENT'
     OR v_storage_path IS DISTINCT FROM 'Form-B-Template.docx' THEN
    RAISE EXCEPTION 'M121 verification failed: FORM_B template metadata mismatch (name=%, module_code=%, category=%, path=%)',
      v_tpl_name, v_module_code, v_category, v_storage_path;
  END IF;

  SELECT COUNT(*) INTO v_perm_grants
  FROM public.role_has_permission rhp
  JOIN public.permission p ON p.permission_id = rhp.permission_id
  WHERE p.name = 'form_b.sign.land_clerk' AND p.guard_name = 'web';

  IF v_perm_grants < 1 THEN
    RAISE EXCEPTION 'M121 verification failed: form_b.sign.land_clerk has zero role grants';
  END IF;

  SELECT COUNT(*) INTO v_null_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_B' AND workflow_state IS NULL;

  IF v_null_sigs <> 0 THEN
    RAISE EXCEPTION 'M121 verification failed: found % FORM_B signature rows with NULL workflow_state', v_null_sigs;
  END IF;

  SELECT COUNT(*) INTO v_sig_count
  FROM public.document_template_signature
  WHERE template_code = 'FORM_B'
    AND (
      (sig_permission = 'form_b.sign.land_clerk'       AND workflow_state = 'DRAFTING'       AND placeholders->>'placeholder_key' = 'LandClerkSignature' AND display_order = 1)
      OR (sig_permission = 'form_b.sign.surveyor'      AND workflow_state = 'DRAFTING'       AND placeholders->>'placeholder_key' = 'SurveyorSignature'  AND display_order = 2)
      OR (sig_permission = 'form_b.sign.colliery_manager' AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'ManagerSignature' AND display_order = 3)
      OR (sig_permission = 'form_b.sign.project_agent' AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'AgentSignature'     AND display_order = 4)
    );

  IF v_sig_count <> 4 THEN
    RAISE EXCEPTION 'M121 verification failed: expected 4 aligned FORM_B signature rows, got %', v_sig_count;
  END IF;

  SELECT COUNT(*) INTO v_field_count
  FROM public.document_template_field
  WHERE template_code = 'FORM_B'
    AND field_key IN (
      'PackageDealReference',
      'RelaxationReference',
      'ObjectionStatus',
      'WorkingAreaStatus',
      'PreviousAcquisitionStatus',
      'ErstwhileManagementStatus',
      'NationalizationDamageStatus',
      'StateGovernmentLandStatus',
      'MutationStatus',
      'LandInventoryStatus'
    )
    AND is_active = TRUE;

  IF v_field_count <> 10 THEN
    RAISE EXCEPTION 'M121 verification failed: expected 10 active FORM_B document_template_field rows, got %', v_field_count;
  END IF;

  SELECT COUNT(*) INTO v_trans_emp
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'employment'
    AND t.key IN (
      'form_b.field.package_deal_reference',
      'form_b.field.relaxation_reference',
      'form_b.field.objection_status',
      'form_b.field.working_area_status',
      'form_b.field.previous_acquisition_status',
      'form_b.field.erstwhile_management_status',
      'form_b.field.nationalization_damage_status',
      'form_b.field.state_government_land_status',
      'form_b.field.mutation_status',
      'form_b.field.land_inventory_status'
    )
    AND l.code IN ('en', 'hi', 'bn');

  SELECT COUNT(*) INTO v_trans_fb
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'form_b'
    AND t.key IN (
      'field.package_deal_reference',
      'field.relaxation_reference',
      'field.objection_status',
      'field.working_area_status',
      'field.previous_acquisition_status',
      'field.erstwhile_management_status',
      'field.nationalization_damage_status',
      'field.state_government_land_status',
      'field.mutation_status',
      'field.land_inventory_status'
    )
    AND l.code IN ('en', 'hi', 'bn');

  IF v_trans_emp <> 30 OR v_trans_fb <> 30 THEN
    RAISE EXCEPTION 'M121 verification failed: expected 30 employment and 30 form_b trilingual translations, got emp=%, fb=%',
      v_trans_emp, v_trans_fb;
  END IF;

  RAISE NOTICE 'M121 verification passed: FORM_B template (module=%, category=%), grants=%, signatures=%, fields=%, translations=(emp:%, fb:%)',
    v_module_code, v_category, v_perm_grants, v_sig_count, v_field_count, v_trans_emp, v_trans_fb;
END $$;

COMMIT;
