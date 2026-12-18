-- =========================================================================================
-- COALRR MIGRATION M123: RECTIFY FORM_D TEMPLATE CONFIG, SIGNATURES, FIELDS & TRANSLATIONS
-- =========================================================================================
-- Migration File : db/migrations/M123_rectify_form_d_template_and_fields.sql
-- Phase / Plan   : Phase 23 Plan 02 (Form-D Template, Signatures, Dynamic Fields & i18n)
-- Purpose        :
--   1. Rectify public.document_template ('FORM_D') metadata so it maps cleanly to
--      MODULE_CODES.COMPENSATION_PAYROLL ('COMPENSATION_PAYROLL') with category
--      'DISBURSEMENT' and template_name 'Form-D: Compensation Disbursement Register'.
--   2. Remove duplicate/legacy workflow_state IS NULL rows on public.document_template_signature
--      for 'FORM_D' and idempotently align all 5 canonical ECL-internal signature rows
--      ('DRAFTING', 'UNIT_SUBMITTED', 'AREA_VETTING') 1:1 with Form-D-Template.docx
--      ({SurveyorSignature}, {ManagerSignature}, {AgentSignature},
--      {AreaLandOfficerSignature}, {AreaFinanceManagerSignature}).
--   3. Idempotently upsert all 11 R&R / additional disbursement override field rows in
--      public.document_template_field for 'FORM_D' (SubsistenceGrantAmount,
--      SubsistenceGrantPaymentDate, TransportationCostAmount, TransportationCostPaymentDate,
--      CattleShedGrantAmount, CattleShedGrantPaymentDate, ArtisanGrantAmount,
--      ArtisanGrantPaymentDate, OtherPaymentDetails, OtherPaymentAmount, OtherPaymentDate)
--      using i18n label keys (`form_d.field.*`).
--   4. Idempotently upsert trilingual (en, hi, bn) translation entries in
--      public.translation for 'payment_ledger', 'payroll_builder', and 'form_d' namespaces.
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
-- 1. RECTIFY public.document_template ('FORM_D') METADATA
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
  'FORM_D',
  'Form-D: Compensation Disbursement Register',
  'Statutory Form-D Compensation & R&R Disbursement Register recording individual land, asset, employment-in-lieu, and R&R grant transactions.',
  'Form-D-Template.docx',
  jsonb_build_object('category', 'DISBURSEMENT', 'module_code', 'COMPENSATION_PAYROLL'),
  TRUE,
  NOW(),
  NOW(),
  'M123',
  'M123'
)
ON CONFLICT (template_code) DO UPDATE SET
  template_name = EXCLUDED.template_name,
  description   = EXCLUDED.description,
  storage_path  = EXCLUDED.storage_path,
  config        = EXCLUDED.config,
  is_active     = TRUE,
  updt_by       = 'M123',
  updt_ts       = NOW();

-- -----------------------------------------------------------------------------------------
-- 2. CLEAN DUPLICATE NULL-STATE SIGNATURES & SYNC 5 CANONICAL 'FORM_D' SIGNATURE SLOTS
-- -----------------------------------------------------------------------------------------
DELETE FROM public.document_template_signature
WHERE template_code = 'FORM_D'
  AND workflow_state IS NULL;

DELETE FROM public.document_template_signature dts
USING public.document_template_signature dup
WHERE dts.template_code = 'FORM_D'
  AND dup.template_code = 'FORM_D'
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
      'FORM_D',
      'form_d.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor / RI / Amin"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_D',
      'form_d.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_D',
      'form_d.sign.project_agent',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb,
      TRUE,
      3
    ),
    (
      'FORM_D',
      'form_d.sign.area_land_officer',
      'AREA_VETTING',
      '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb,
      TRUE,
      4
    ),
    (
      'FORM_D',
      'form_d.sign.area_finance_manager',
      'AREA_VETTING',
      '{"placeholder_key":"AreaFinanceManagerSignature","label":"Area Finance Manager"}'::jsonb,
      TRUE,
      5
    )
)
UPDATE public.document_template_signature dts
SET
  placeholders  = ds.placeholders,
  is_required   = ds.is_required,
  display_order = ds.display_order,
  updt_by       = 'M123',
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
      'FORM_D',
      'form_d.sign.surveyor',
      'DRAFTING',
      '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor / RI / Amin"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_D',
      'form_d.sign.colliery_manager',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb,
      TRUE,
      2
    ),
    (
      'FORM_D',
      'form_d.sign.project_agent',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb,
      TRUE,
      3
    ),
    (
      'FORM_D',
      'form_d.sign.area_land_officer',
      'AREA_VETTING',
      '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb,
      TRUE,
      4
    ),
    (
      'FORM_D',
      'form_d.sign.area_finance_manager',
      'AREA_VETTING',
      '{"placeholder_key":"AreaFinanceManagerSignature","label":"Area Finance Manager"}'::jsonb,
      TRUE,
      5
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
  'M123',
  'M123'
FROM desired_sigs ds
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_signature existing
  WHERE existing.template_code  = ds.template_code
    AND existing.sig_permission = ds.sig_permission
    AND existing.workflow_state = ds.workflow_state
);

-- -----------------------------------------------------------------------------------------
-- 3. IDEMPOTENT UPSERT OF public.document_template_field ('FORM_D' — 11 OVERRIDE FIELDS)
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
    ('FORM_D', 'SubsistenceGrantAmount',        'text', 'form_d.field.subsistence_grant_amount',        NULL::jsonb, NULL::jsonb, FALSE,  1, TRUE),
    ('FORM_D', 'SubsistenceGrantPaymentDate',   'date', 'form_d.field.subsistence_grant_payment_date',  NULL::jsonb, NULL::jsonb, FALSE,  2, TRUE),
    ('FORM_D', 'TransportationCostAmount',      'text', 'form_d.field.transportation_cost_amount',      NULL::jsonb, NULL::jsonb, FALSE,  3, TRUE),
    ('FORM_D', 'TransportationCostPaymentDate', 'date', 'form_d.field.transportation_cost_payment_date',NULL::jsonb, NULL::jsonb, FALSE,  4, TRUE),
    ('FORM_D', 'CattleShedGrantAmount',         'text', 'form_d.field.cattle_shed_grant_amount',        NULL::jsonb, NULL::jsonb, FALSE,  5, TRUE),
    ('FORM_D', 'CattleShedGrantPaymentDate',    'date', 'form_d.field.cattle_shed_grant_payment_date',  NULL::jsonb, NULL::jsonb, FALSE,  6, TRUE),
    ('FORM_D', 'ArtisanGrantAmount',            'text', 'form_d.field.artisan_grant_amount',            NULL::jsonb, NULL::jsonb, FALSE,  7, TRUE),
    ('FORM_D', 'ArtisanGrantPaymentDate',       'date', 'form_d.field.artisan_grant_payment_date',      NULL::jsonb, NULL::jsonb, FALSE,  8, TRUE),
    ('FORM_D', 'OtherPaymentDetails',           'text', 'form_d.field.other_payment_details',           NULL::jsonb, NULL::jsonb, FALSE,  9, TRUE),
    ('FORM_D', 'OtherPaymentAmount',            'text', 'form_d.field.other_payment_amount',            NULL::jsonb, NULL::jsonb, FALSE, 10, TRUE),
    ('FORM_D', 'OtherPaymentDate',              'date', 'form_d.field.other_payment_date',              NULL::jsonb, NULL::jsonb, FALSE, 11, TRUE)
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
  updt_by       = 'M123',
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
    ('FORM_D', 'SubsistenceGrantAmount',        'text', 'form_d.field.subsistence_grant_amount',        NULL::jsonb, NULL::jsonb, FALSE,  1, TRUE),
    ('FORM_D', 'SubsistenceGrantPaymentDate',   'date', 'form_d.field.subsistence_grant_payment_date',  NULL::jsonb, NULL::jsonb, FALSE,  2, TRUE),
    ('FORM_D', 'TransportationCostAmount',      'text', 'form_d.field.transportation_cost_amount',      NULL::jsonb, NULL::jsonb, FALSE,  3, TRUE),
    ('FORM_D', 'TransportationCostPaymentDate', 'date', 'form_d.field.transportation_cost_payment_date',NULL::jsonb, NULL::jsonb, FALSE,  4, TRUE),
    ('FORM_D', 'CattleShedGrantAmount',         'text', 'form_d.field.cattle_shed_grant_amount',        NULL::jsonb, NULL::jsonb, FALSE,  5, TRUE),
    ('FORM_D', 'CattleShedGrantPaymentDate',    'date', 'form_d.field.cattle_shed_grant_payment_date',  NULL::jsonb, NULL::jsonb, FALSE,  6, TRUE),
    ('FORM_D', 'ArtisanGrantAmount',            'text', 'form_d.field.artisan_grant_amount',            NULL::jsonb, NULL::jsonb, FALSE,  7, TRUE),
    ('FORM_D', 'ArtisanGrantPaymentDate',       'date', 'form_d.field.artisan_grant_payment_date',      NULL::jsonb, NULL::jsonb, FALSE,  8, TRUE),
    ('FORM_D', 'OtherPaymentDetails',           'text', 'form_d.field.other_payment_details',           NULL::jsonb, NULL::jsonb, FALSE,  9, TRUE),
    ('FORM_D', 'OtherPaymentAmount',            'text', 'form_d.field.other_payment_amount',            NULL::jsonb, NULL::jsonb, FALSE, 10, TRUE),
    ('FORM_D', 'OtherPaymentDate',              'date', 'form_d.field.other_payment_date',              NULL::jsonb, NULL::jsonb, FALSE, 11, TRUE)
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
  'M123',
  'M123'
FROM desired_fields df
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_field existing
  WHERE existing.template_code = df.template_code
    AND existing.field_key     = df.field_key
);

-- -----------------------------------------------------------------------------------------
-- 4. TRILINGUAL (EN / HI / BN) TRANSLATION SYNC FOR FORM_D DYNAMIC FIELDS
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
  (gen_random_uuid()::text, 'en', 'English', 'English', 'LTR', TRUE,  TRUE, 1, 'M123', 'M123', NOW()),
  (gen_random_uuid()::text, 'hi', 'Hindi',   'हिन्दी',    'LTR', FALSE, TRUE, 2, 'M123', 'M123', NOW()),
  ('BN',                    'bn', 'Bengali', 'বাংলা',    'LTR', FALSE, TRUE, 3, 'M123', 'M123', NOW())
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
  'M123',
  NOW(),
  'M123',
  NOW()
FROM (
  VALUES
    -- Module-scoped keys ('payment_ledger')
    ('payment_ledger', 'form_d.field.subsistence_grant_amount',         'en', 'Subsistence Grant Amount (Rs.)'),
    ('payment_ledger', 'form_d.field.subsistence_grant_amount',         'hi', 'निर्वाह अनुदान राशि (रु.)'),
    ('payment_ledger', 'form_d.field.subsistence_grant_amount',         'bn', 'জীবিকা নির্বাহ অনুদান পরিমাণ (টাকা)'),
    ('payment_ledger', 'form_d.field.subsistence_grant_payment_date',   'en', 'Subsistence Grant Payment Date'),
    ('payment_ledger', 'form_d.field.subsistence_grant_payment_date',   'hi', 'निर्वाह अनुदान भुगतान तिथि'),
    ('payment_ledger', 'form_d.field.subsistence_grant_payment_date',   'bn', 'জীবিকা নির্বাহ অনুদান প্রদানের তারিখ'),
    ('payment_ledger', 'form_d.field.transportation_cost_amount',       'en', 'Transportation Cost Amount (Rs.)'),
    ('payment_ledger', 'form_d.field.transportation_cost_amount',       'hi', 'परिवहन व्यय राशि (रु.)'),
    ('payment_ledger', 'form_d.field.transportation_cost_amount',       'bn', 'পরিবহন ব্যয় পরিমাণ (টাকা)'),
    ('payment_ledger', 'form_d.field.transportation_cost_payment_date', 'en', 'Transportation Cost Payment Date'),
    ('payment_ledger', 'form_d.field.transportation_cost_payment_date', 'hi', 'परिवहन व्यय भुगतान तिथि'),
    ('payment_ledger', 'form_d.field.transportation_cost_payment_date', 'bn', 'পরিবহন ব্যয় প্রদানের তারিখ'),
    ('payment_ledger', 'form_d.field.cattle_shed_grant_amount',         'en', 'Cattle Shed / Petty Shop Grant Amount (Rs.)'),
    ('payment_ledger', 'form_d.field.cattle_shed_grant_amount',         'hi', 'पशुशाला / छोटी दुकान अनुदान राशि (रु.)'),
    ('payment_ledger', 'form_d.field.cattle_shed_grant_amount',         'bn', 'গোয়ালঘর / ক্ষুদ্র দোকান অনুদান পরিমাণ (টাকা)'),
    ('payment_ledger', 'form_d.field.cattle_shed_grant_payment_date',   'en', 'Cattle Shed / Petty Shop Grant Payment Date'),
    ('payment_ledger', 'form_d.field.cattle_shed_grant_payment_date',   'hi', 'पशुशाला / छोटी दुकान अनुदान भुगतान तिथि'),
    ('payment_ledger', 'form_d.field.cattle_shed_grant_payment_date',   'bn', 'গোয়ালঘর / ক্ষুদ্র দোকান অনুদান প্রদানের তারিখ'),
    ('payment_ledger', 'form_d.field.artisan_grant_amount',             'en', 'One-Time Artisan / Small Trader Grant Amount (Rs.)'),
    ('payment_ledger', 'form_d.field.artisan_grant_amount',             'hi', 'कारीगर / लघु व्यापारी एकमुश्त अनुदान राशि (रु.)'),
    ('payment_ledger', 'form_d.field.artisan_grant_amount',             'bn', 'কারিগর / ক্ষুদ্র ব্যবসায়ী এককালীন অনুদান পরিমাণ (টাকা)'),
    ('payment_ledger', 'form_d.field.artisan_grant_payment_date',       'en', 'One-Time Artisan / Small Trader Grant Payment Date'),
    ('payment_ledger', 'form_d.field.artisan_grant_payment_date',       'hi', 'कारीगर / लघु व्यापारी एकमुश्त अनुदान भुगतान तिथि'),
    ('payment_ledger', 'form_d.field.artisan_grant_payment_date',       'bn', 'কারিগর / ক্ষুদ্র ব্যবসায়ী এককালীন অনুদান প্রদানের তারিখ'),
    ('payment_ledger', 'form_d.field.other_payment_details',            'en', 'Any Other Payment (Specify Details)'),
    ('payment_ledger', 'form_d.field.other_payment_details',            'hi', 'कोई अन्य भुगतान (विवरण निर्दिष्ट करें)'),
    ('payment_ledger', 'form_d.field.other_payment_details',            'bn', 'অন্যান্য অর্থপ্রদান (বিবরণ উল্লেখ করুন)'),
    ('payment_ledger', 'form_d.field.other_payment_amount',             'en', 'Other Payment Amount (Rs.)'),
    ('payment_ledger', 'form_d.field.other_payment_amount',             'hi', 'अन्य भुगतान राशि (रु.)'),
    ('payment_ledger', 'form_d.field.other_payment_amount',             'bn', 'অন্যান্য অর্থপ্রদানের পরিমাণ (টাকা)'),
    ('payment_ledger', 'form_d.field.other_payment_date',               'en', 'Other Payment Date'),
    ('payment_ledger', 'form_d.field.other_payment_date',               'hi', 'अन्य भुगतान तिथि'),
    ('payment_ledger', 'form_d.field.other_payment_date',               'bn', 'অন্যান্য অর্থপ্রদানের তারিখ'),

    -- Module-scoped keys ('payroll_builder')
    ('payroll_builder', 'form_d.field.subsistence_grant_amount',         'en', 'Subsistence Grant Amount (Rs.)'),
    ('payroll_builder', 'form_d.field.subsistence_grant_amount',         'hi', 'निर्वाह अनुदान राशि (रु.)'),
    ('payroll_builder', 'form_d.field.subsistence_grant_amount',         'bn', 'জীবিকা নির্বাহ অনুদান পরিমাণ (টাকা)'),
    ('payroll_builder', 'form_d.field.subsistence_grant_payment_date',   'en', 'Subsistence Grant Payment Date'),
    ('payroll_builder', 'form_d.field.subsistence_grant_payment_date',   'hi', 'निर्वाह अनुदान भुगतान तिथि'),
    ('payroll_builder', 'form_d.field.subsistence_grant_payment_date',   'bn', 'জীবিকা নির্বাহ অনুদান প্রদানের তারিখ'),
    ('payroll_builder', 'form_d.field.transportation_cost_amount',       'en', 'Transportation Cost Amount (Rs.)'),
    ('payroll_builder', 'form_d.field.transportation_cost_amount',       'hi', 'परिवहन व्यय राशि (रु.)'),
    ('payroll_builder', 'form_d.field.transportation_cost_amount',       'bn', 'পরিবহন ব্যয় পরিমাণ (টাকা)'),
    ('payroll_builder', 'form_d.field.transportation_cost_payment_date', 'en', 'Transportation Cost Payment Date'),
    ('payroll_builder', 'form_d.field.transportation_cost_payment_date', 'hi', 'परिवहन व्यय भुगतान तिथि'),
    ('payroll_builder', 'form_d.field.transportation_cost_payment_date', 'bn', 'পরিবহন ব্যয় প্রদানের তারিখ'),
    ('payroll_builder', 'form_d.field.cattle_shed_grant_amount',         'en', 'Cattle Shed / Petty Shop Grant Amount (Rs.)'),
    ('payroll_builder', 'form_d.field.cattle_shed_grant_amount',         'hi', 'पशुशाला / छोटी दुकान अनुदान राशि (रु.)'),
    ('payroll_builder', 'form_d.field.cattle_shed_grant_amount',         'bn', 'গোয়ালঘর / ক্ষুদ্র দোকান অনুদান পরিমাণ (টাকা)'),
    ('payroll_builder', 'form_d.field.cattle_shed_grant_payment_date',   'en', 'Cattle Shed / Petty Shop Grant Payment Date'),
    ('payroll_builder', 'form_d.field.cattle_shed_grant_payment_date',   'hi', 'पशुशाला / छोटी दुकान अनुदान भुगतान तिथि'),
    ('payroll_builder', 'form_d.field.cattle_shed_grant_payment_date',   'bn', 'গোয়ালঘর / ক্ষুদ্র দোকান অনুদান প্রদানের তারিখ'),
    ('payroll_builder', 'form_d.field.artisan_grant_amount',             'en', 'One-Time Artisan / Small Trader Grant Amount (Rs.)'),
    ('payroll_builder', 'form_d.field.artisan_grant_amount',             'hi', 'कारीगर / लघु व्यापारी एकमुश्त अनुदान राशि (रु.)'),
    ('payroll_builder', 'form_d.field.artisan_grant_amount',             'bn', 'কারিগর / ক্ষুদ্র ব্যবসায়ী এককালীন অনুদান পরিমাণ (টাকা)'),
    ('payroll_builder', 'form_d.field.artisan_grant_payment_date',       'en', 'One-Time Artisan / Small Trader Grant Payment Date'),
    ('payroll_builder', 'form_d.field.artisan_grant_payment_date',       'hi', 'कारीगर / लघु व्यापारी एकमुश्त अनुदान भुगतान तिथि'),
    ('payroll_builder', 'form_d.field.artisan_grant_payment_date',       'bn', 'কারিগর / ক্ষুদ্র ব্যবসায়ী এককালীন অনুদান প্রদানের তারিখ'),
    ('payroll_builder', 'form_d.field.other_payment_details',            'en', 'Any Other Payment (Specify Details)'),
    ('payroll_builder', 'form_d.field.other_payment_details',            'hi', 'कोई अन्य भुगतान (विवरण निर्दिष्ट करें)'),
    ('payroll_builder', 'form_d.field.other_payment_details',            'bn', 'অন্যান্য অর্থপ্রদান (বিবরণ উল্লেখ করুন)'),
    ('payroll_builder', 'form_d.field.other_payment_amount',             'en', 'Other Payment Amount (Rs.)'),
    ('payroll_builder', 'form_d.field.other_payment_amount',             'hi', 'अन्य भुगतान राशि (रु.)'),
    ('payroll_builder', 'form_d.field.other_payment_amount',             'bn', 'অন্যান্য অর্থপ্রদানের পরিমাণ (টাকা)'),
    ('payroll_builder', 'form_d.field.other_payment_date',               'en', 'Other Payment Date'),
    ('payroll_builder', 'form_d.field.other_payment_date',               'hi', 'अन्य भुगतान तिथि'),
    ('payroll_builder', 'form_d.field.other_payment_date',               'bn', 'অন্যান্য অর্থপ্রদানের তারিখ'),

    -- Namespace-direct keys ('form_d') for global t('form_d.field.*') lookup
    ('form_d', 'field.subsistence_grant_amount',         'en', 'Subsistence Grant Amount (Rs.)'),
    ('form_d', 'field.subsistence_grant_amount',         'hi', 'निर्वाह अनुदान राशि (रु.)'),
    ('form_d', 'field.subsistence_grant_amount',         'bn', 'জীবিকা নির্বাহ অনুদান পরিমাণ (টাকা)'),
    ('form_d', 'field.subsistence_grant_payment_date',   'en', 'Subsistence Grant Payment Date'),
    ('form_d', 'field.subsistence_grant_payment_date',   'hi', 'निर्वाह अनुदान भुगतान तिथि'),
    ('form_d', 'field.subsistence_grant_payment_date',   'bn', 'জীবিকা নির্বাহ অনুদান প্রদানের তারিখ'),
    ('form_d', 'field.transportation_cost_amount',       'en', 'Transportation Cost Amount (Rs.)'),
    ('form_d', 'field.transportation_cost_amount',       'hi', 'परिवहन व्यय राशि (रु.)'),
    ('form_d', 'field.transportation_cost_amount',       'bn', 'পরিবহন ব্যয় পরিমাণ (টাকা)'),
    ('form_d', 'field.transportation_cost_payment_date', 'en', 'Transportation Cost Payment Date'),
    ('form_d', 'field.transportation_cost_payment_date', 'hi', 'परिवहन व्यय भुगतान तिथि'),
    ('form_d', 'field.transportation_cost_payment_date', 'bn', 'পরিবহন ব্যয় প্রদানের তারিখ'),
    ('form_d', 'field.cattle_shed_grant_amount',         'en', 'Cattle Shed / Petty Shop Grant Amount (Rs.)'),
    ('form_d', 'field.cattle_shed_grant_amount',         'hi', 'पशुशाला / छोटी दुकान अनुदान राशि (रु.)'),
    ('form_d', 'field.cattle_shed_grant_amount',         'bn', 'গোয়ালঘর / ক্ষুদ্র দোকান অনুদান পরিমাণ (টাকা)'),
    ('form_d', 'field.cattle_shed_grant_payment_date',   'en', 'Cattle Shed / Petty Shop Grant Payment Date'),
    ('form_d', 'field.cattle_shed_grant_payment_date',   'hi', 'पशुशाला / छोटी दुकान अनुदान भुगतान तिथि'),
    ('form_d', 'field.cattle_shed_grant_payment_date',   'bn', 'গোয়ালঘর / ক্ষুদ্র দোকান অনুদান প্রদানের তারিখ'),
    ('form_d', 'field.artisan_grant_amount',             'en', 'One-Time Artisan / Small Trader Grant Amount (Rs.)'),
    ('form_d', 'field.artisan_grant_amount',             'hi', 'कारीगर / लघु व्यापारी एकमुश्त अनुदान राशि (रु.)'),
    ('form_d', 'field.artisan_grant_amount',             'bn', 'কারিগর / ক্ষুদ্র ব্যবসায়ী এককালীন অনুদান পরিমাণ (টাকা)'),
    ('form_d', 'field.artisan_grant_payment_date',       'en', 'One-Time Artisan / Small Trader Grant Payment Date'),
    ('form_d', 'field.artisan_grant_payment_date',       'hi', 'कारीगर / लघु व्यापारी एकमुश्त अनुदान भुगतान तिथि'),
    ('form_d', 'field.artisan_grant_payment_date',       'bn', 'কারিগর / ক্ষুদ্র ব্যবসায়ী এককালীন অনুদান প্রদানের তারিখ'),
    ('form_d', 'field.other_payment_details',            'en', 'Any Other Payment (Specify Details)'),
    ('form_d', 'field.other_payment_details',            'hi', 'कोई अन्य भुगतान (विवरण निर्दिष्ट करें)'),
    ('form_d', 'field.other_payment_details',            'bn', 'অন্যান্য অর্থপ্রদান (বিবরণ উল্লেখ করুন)'),
    ('form_d', 'field.other_payment_amount',             'en', 'Other Payment Amount (Rs.)'),
    ('form_d', 'field.other_payment_amount',             'hi', 'अन्य भुगतान राशि (रु.)'),
    ('form_d', 'field.other_payment_amount',             'bn', 'অন্যান্য অর্থপ্রদানের পরিমাণ (টাকা)'),
    ('form_d', 'field.other_payment_date',               'en', 'Other Payment Date'),
    ('form_d', 'field.other_payment_date',               'hi', 'अन्य भुगतान तिथि'),
    ('form_d', 'field.other_payment_date',               'bn', 'অন্যান্য অর্থপ্রদানের তারিখ')
) AS v(module, key, lang_code, value)
JOIN public.language l ON l.code = v.lang_code
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value   = EXCLUDED.value,
  updt_by = 'M123',
  updt_ts = NOW();

-- -----------------------------------------------------------------------------------------
-- 5. FAIL-VISIBLE VERIFICATION
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_tpl_name     TEXT;
  v_module_code  TEXT;
  v_category     TEXT;
  v_storage_path TEXT;
  v_null_sigs    INTEGER;
  v_sig_count    INTEGER;
  v_total_sigs   INTEGER;
  v_field_count  INTEGER;
  v_trans_pl     INTEGER;
  v_trans_pb     INTEGER;
  v_trans_fd     INTEGER;
BEGIN
  SELECT template_name, config->>'module_code', config->>'category', storage_path
  INTO v_tpl_name, v_module_code, v_category, v_storage_path
  FROM public.document_template
  WHERE template_code = 'FORM_D' AND is_active = TRUE;

  IF v_tpl_name IS DISTINCT FROM 'Form-D: Compensation Disbursement Register'
     OR v_module_code IS DISTINCT FROM 'COMPENSATION_PAYROLL'
     OR v_category IS DISTINCT FROM 'DISBURSEMENT'
     OR v_storage_path IS DISTINCT FROM 'Form-D-Template.docx' THEN
    RAISE EXCEPTION 'M123 verification failed: FORM_D template metadata mismatch (name=%, module_code=%, category=%, path=%)',
      v_tpl_name, v_module_code, v_category, v_storage_path;
  END IF;

  SELECT COUNT(*) INTO v_null_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_D' AND workflow_state IS NULL;

  IF v_null_sigs <> 0 THEN
    RAISE EXCEPTION 'M123 verification failed: found % FORM_D signature rows with NULL workflow_state', v_null_sigs;
  END IF;

  SELECT COUNT(*) INTO v_total_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_D';

  SELECT COUNT(*) INTO v_sig_count
  FROM public.document_template_signature
  WHERE template_code = 'FORM_D'
    AND (
      (sig_permission = 'form_d.sign.surveyor'             AND workflow_state = 'DRAFTING'       AND placeholders->>'placeholder_key' = 'SurveyorSignature'           AND display_order = 1)
      OR (sig_permission = 'form_d.sign.colliery_manager'  AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'ManagerSignature'            AND display_order = 2)
      OR (sig_permission = 'form_d.sign.project_agent'     AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'AgentSignature'              AND display_order = 3)
      OR (sig_permission = 'form_d.sign.area_land_officer' AND workflow_state = 'AREA_VETTING'   AND placeholders->>'placeholder_key' = 'AreaLandOfficerSignature'    AND display_order = 4)
      OR (sig_permission = 'form_d.sign.area_finance_manager' AND workflow_state = 'AREA_VETTING' AND placeholders->>'placeholder_key' = 'AreaFinanceManagerSignature' AND display_order = 5)
    );

  IF v_sig_count <> 5 OR v_total_sigs <> 5 THEN
    RAISE EXCEPTION 'M123 verification failed: expected exactly 5 aligned FORM_D signature rows, got aligned=%, total=%',
      v_sig_count, v_total_sigs;
  END IF;

  SELECT COUNT(*) INTO v_field_count
  FROM public.document_template_field
  WHERE template_code = 'FORM_D'
    AND field_key IN (
      'SubsistenceGrantAmount',
      'SubsistenceGrantPaymentDate',
      'TransportationCostAmount',
      'TransportationCostPaymentDate',
      'CattleShedGrantAmount',
      'CattleShedGrantPaymentDate',
      'ArtisanGrantAmount',
      'ArtisanGrantPaymentDate',
      'OtherPaymentDetails',
      'OtherPaymentAmount',
      'OtherPaymentDate'
    )
    AND is_active = TRUE;

  IF v_field_count <> 11 THEN
    RAISE EXCEPTION 'M123 verification failed: expected 11 active FORM_D document_template_field rows, got %', v_field_count;
  END IF;

  SELECT COUNT(*) INTO v_trans_pl
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'payment_ledger'
    AND t.key IN (
      'form_d.field.subsistence_grant_amount',
      'form_d.field.subsistence_grant_payment_date',
      'form_d.field.transportation_cost_amount',
      'form_d.field.transportation_cost_payment_date',
      'form_d.field.cattle_shed_grant_amount',
      'form_d.field.cattle_shed_grant_payment_date',
      'form_d.field.artisan_grant_amount',
      'form_d.field.artisan_grant_payment_date',
      'form_d.field.other_payment_details',
      'form_d.field.other_payment_amount',
      'form_d.field.other_payment_date'
    )
    AND l.code IN ('en', 'hi', 'bn');

  SELECT COUNT(*) INTO v_trans_pb
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'payroll_builder'
    AND t.key IN (
      'form_d.field.subsistence_grant_amount',
      'form_d.field.subsistence_grant_payment_date',
      'form_d.field.transportation_cost_amount',
      'form_d.field.transportation_cost_payment_date',
      'form_d.field.cattle_shed_grant_amount',
      'form_d.field.cattle_shed_grant_payment_date',
      'form_d.field.artisan_grant_amount',
      'form_d.field.artisan_grant_payment_date',
      'form_d.field.other_payment_details',
      'form_d.field.other_payment_amount',
      'form_d.field.other_payment_date'
    )
    AND l.code IN ('en', 'hi', 'bn');

  SELECT COUNT(*) INTO v_trans_fd
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'form_d'
    AND t.key IN (
      'field.subsistence_grant_amount',
      'field.subsistence_grant_payment_date',
      'field.transportation_cost_amount',
      'field.transportation_cost_payment_date',
      'field.cattle_shed_grant_amount',
      'field.cattle_shed_grant_payment_date',
      'field.artisan_grant_amount',
      'field.artisan_grant_payment_date',
      'field.other_payment_details',
      'field.other_payment_amount',
      'field.other_payment_date'
    )
    AND l.code IN ('en', 'hi', 'bn');

  IF v_trans_pl <> 33 OR v_trans_pb <> 33 OR v_trans_fd <> 33 THEN
    RAISE EXCEPTION 'M123 verification failed: expected 33 payment_ledger, 33 payroll_builder, and 33 form_d trilingual translations, got pl=%, pb=%, fd=%',
      v_trans_pl, v_trans_pb, v_trans_fd;
  END IF;

  RAISE NOTICE 'M123 verification passed: FORM_D template (module=%, category=%), signatures=%, fields=%, translations=(pl:%, pb:%, fd:%)',
    v_module_code, v_category, v_sig_count, v_field_count, v_trans_pl, v_trans_pb, v_trans_fd;
END $$;

COMMIT;
