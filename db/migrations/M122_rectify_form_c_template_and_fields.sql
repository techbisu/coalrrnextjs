-- =========================================================================================
-- COALRR MIGRATION M122: RECTIFY FORM_C TEMPLATE CONFIG, SIGNATURES, FIELDS & TRANSLATIONS
-- =========================================================================================
-- Migration File : db/migrations/M122_rectify_form_c_template_and_fields.sql
-- Phase / Plan   : Phase 22 Plan 02 (Form-C Template, Signatures, Dynamic Fields & i18n)
-- Purpose        :
--   1. Rectify public.document_template ('FORM_C') metadata so it maps cleanly to
--      MODULE_CODES.EMPLOYMENT_APP ('EMPLOYMENT_APP') with category 'VERIFICATION' and
--      template_name 'Form-C: Certificate of Relationship Verification' (replacing legacy
--      'Form-C: Screening Committee Recommendation Report' / category 'SCREENING').
--   2. Remove duplicate/legacy workflow_state IS NULL rows on public.document_template_signature
--      for 'FORM_C' and idempotently align the 2 canonical ECL-internal signature rows
--      ('UNIT_SUBMITTED' / 'AREA_VETTING') 1:1 with Form-C-Template.docx
--      ({UnitPersonnelOfficerSignature}, {AreaPersonnelManagerSignature}).
--   3. Idempotently upsert all 14 user-supplied / personnel verification field rows in
--      public.document_template_field for 'FORM_C' (NomineeFatherName, AadhaarNo,
--      TechnicalQualification, IsPhysicallyChallenged, DisabilityDetails,
--      MedicalCertificatePageNo, BelongsToECLFamily, ECLEmployeeName, PostingPlace,
--      EmployeeDesignation, EmployeeUMNo, GenealogyVerified, RelationshipVerified,
--      VerifiedNominator) using i18n label keys and dynamic-form show_if JSONB rules.
--   4. Idempotently upsert trilingual (en, hi, bn) translation entries in
--      public.translation for both 'employment' and 'form_c' namespaces.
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
-- 1. RECTIFY public.document_template ('FORM_C') METADATA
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
  'FORM_C',
  'Form-C: Certificate of Relationship Verification',
  'Statutory Form-C Certificate of Relationship Verification & Scrutiny by Unit Personnel Officer and Area Personnel Manager.',
  'Form-C-Template.docx',
  jsonb_build_object('category', 'VERIFICATION', 'module_code', 'EMPLOYMENT_APP'),
  TRUE,
  NOW(),
  NOW(),
  'M122',
  'M122'
)
ON CONFLICT (template_code) DO UPDATE SET
  template_name = EXCLUDED.template_name,
  description   = EXCLUDED.description,
  storage_path  = EXCLUDED.storage_path,
  config        = EXCLUDED.config,
  is_active     = TRUE,
  updt_by       = 'M122',
  updt_ts       = NOW();

-- -----------------------------------------------------------------------------------------
-- 2. CLEAN DUPLICATE NULL-STATE SIGNATURES & SYNC 2 CANONICAL 'FORM_C' SIGNATURE SLOTS
-- -----------------------------------------------------------------------------------------
DELETE FROM public.document_template_signature
WHERE template_code = 'FORM_C'
  AND workflow_state IS NULL;

DELETE FROM public.document_template_signature dts
USING public.document_template_signature dup
WHERE dts.template_code = 'FORM_C'
  AND dup.template_code = 'FORM_C'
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
      'FORM_C',
      'form_c.sign.unit_officer',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"UnitPersonnelOfficerSignature","label":"Unit / Mine Personnel Officer"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_C',
      'form_c.sign.area_personnel_manager',
      'AREA_VETTING',
      '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb,
      TRUE,
      2
    )
)
UPDATE public.document_template_signature dts
SET
  placeholders  = ds.placeholders,
  is_required   = ds.is_required,
  display_order = ds.display_order,
  updt_by       = 'M122',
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
      'FORM_C',
      'form_c.sign.unit_officer',
      'UNIT_SUBMITTED',
      '{"placeholder_key":"UnitPersonnelOfficerSignature","label":"Unit / Mine Personnel Officer"}'::jsonb,
      TRUE,
      1
    ),
    (
      'FORM_C',
      'form_c.sign.area_personnel_manager',
      'AREA_VETTING',
      '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb,
      TRUE,
      2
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
  'M122',
  'M122'
FROM desired_sigs ds
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_signature existing
  WHERE existing.template_code  = ds.template_code
    AND existing.sig_permission = ds.sig_permission
    AND existing.workflow_state = ds.workflow_state
);

-- -----------------------------------------------------------------------------------------
-- 3. IDEMPOTENT UPSERT OF public.document_template_field ('FORM_C' — 14 ADDITIONAL FIELDS)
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
    ('FORM_C', 'NomineeFatherName',        'text',   'form_c.field.nominee_father_name',          NULL::jsonb,           NULL::jsonb,                                        TRUE,   1, TRUE),
    ('FORM_C', 'AadhaarNo',                'text',   'form_c.field.aadhaar_no',                   NULL::jsonb,           NULL::jsonb,                                        FALSE,  2, TRUE),
    ('FORM_C', 'TechnicalQualification',   'text',   'form_c.field.technical_qualification',      NULL::jsonb,           NULL::jsonb,                                        FALSE,  3, TRUE),
    ('FORM_C', 'IsPhysicallyChallenged',   'select', 'form_c.field.is_physically_challenged',     '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,   4, TRUE),
    ('FORM_C', 'DisabilityDetails',        'text',   'form_c.field.disability_details',           NULL::jsonb,           '{"IsPhysicallyChallenged":{"$eq":"Yes"}}'::jsonb,  FALSE,  5, TRUE),
    ('FORM_C', 'MedicalCertificatePageNo', 'text',   'form_c.field.medical_certificate_page_no',  NULL::jsonb,           '{"IsPhysicallyChallenged":{"$eq":"Yes"}}'::jsonb,  FALSE,  6, TRUE),
    ('FORM_C', 'BelongsToECLFamily',       'select', 'form_c.field.belongs_to_ecl_family',        '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,   7, TRUE),
    ('FORM_C', 'ECLEmployeeName',          'text',   'form_c.field.ecl_employee_name',            NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE,  8, TRUE),
    ('FORM_C', 'PostingPlace',             'text',   'form_c.field.posting_place',                NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE,  9, TRUE),
    ('FORM_C', 'EmployeeDesignation',      'text',   'form_c.field.employee_designation',         NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE, 10, TRUE),
    ('FORM_C', 'EmployeeUMNo',             'text',   'form_c.field.employee_um_no',               NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE, 11, TRUE),
    ('FORM_C', 'GenealogyVerified',        'select', 'form_c.field.genealogy_verified',           '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,  12, TRUE),
    ('FORM_C', 'RelationshipVerified',     'select', 'form_c.field.relationship_verified',        '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,  13, TRUE),
    ('FORM_C', 'VerifiedNominator',        'text',   'form_c.field.verified_nominator',           NULL::jsonb,           NULL::jsonb,                                        TRUE,  14, TRUE)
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
  updt_by       = 'M122',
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
    ('FORM_C', 'NomineeFatherName',        'text',   'form_c.field.nominee_father_name',          NULL::jsonb,           NULL::jsonb,                                        TRUE,   1, TRUE),
    ('FORM_C', 'AadhaarNo',                'text',   'form_c.field.aadhaar_no',                   NULL::jsonb,           NULL::jsonb,                                        FALSE,  2, TRUE),
    ('FORM_C', 'TechnicalQualification',   'text',   'form_c.field.technical_qualification',      NULL::jsonb,           NULL::jsonb,                                        FALSE,  3, TRUE),
    ('FORM_C', 'IsPhysicallyChallenged',   'select', 'form_c.field.is_physically_challenged',     '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,   4, TRUE),
    ('FORM_C', 'DisabilityDetails',        'text',   'form_c.field.disability_details',           NULL::jsonb,           '{"IsPhysicallyChallenged":{"$eq":"Yes"}}'::jsonb,  FALSE,  5, TRUE),
    ('FORM_C', 'MedicalCertificatePageNo', 'text',   'form_c.field.medical_certificate_page_no',  NULL::jsonb,           '{"IsPhysicallyChallenged":{"$eq":"Yes"}}'::jsonb,  FALSE,  6, TRUE),
    ('FORM_C', 'BelongsToECLFamily',       'select', 'form_c.field.belongs_to_ecl_family',        '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,   7, TRUE),
    ('FORM_C', 'ECLEmployeeName',          'text',   'form_c.field.ecl_employee_name',            NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE,  8, TRUE),
    ('FORM_C', 'PostingPlace',             'text',   'form_c.field.posting_place',                NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE,  9, TRUE),
    ('FORM_C', 'EmployeeDesignation',      'text',   'form_c.field.employee_designation',         NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE, 10, TRUE),
    ('FORM_C', 'EmployeeUMNo',             'text',   'form_c.field.employee_um_no',               NULL::jsonb,           '{"BelongsToECLFamily":{"$eq":"Yes"}}'::jsonb,      FALSE, 11, TRUE),
    ('FORM_C', 'GenealogyVerified',        'select', 'form_c.field.genealogy_verified',           '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,  12, TRUE),
    ('FORM_C', 'RelationshipVerified',     'select', 'form_c.field.relationship_verified',        '["Yes","No"]'::jsonb, NULL::jsonb,                                        TRUE,  13, TRUE),
    ('FORM_C', 'VerifiedNominator',        'text',   'form_c.field.verified_nominator',           NULL::jsonb,           NULL::jsonb,                                        TRUE,  14, TRUE)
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
  'M122',
  'M122'
FROM desired_fields df
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_field existing
  WHERE existing.template_code = df.template_code
    AND existing.field_key     = df.field_key
);

-- -----------------------------------------------------------------------------------------
-- 4. TRILINGUAL (EN / HI / BN) TRANSLATION SYNC FOR FORM_C DYNAMIC FIELDS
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
  (gen_random_uuid()::text, 'en', 'English', 'English', 'LTR', TRUE,  TRUE, 1, 'M122', 'M122', NOW()),
  (gen_random_uuid()::text, 'hi', 'Hindi',   'हिन्दी',    'LTR', FALSE, TRUE, 2, 'M122', 'M122', NOW()),
  ('BN',                    'bn', 'Bengali', 'বাংলা',    'LTR', FALSE, TRUE, 3, 'M122', 'M122', NOW())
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
  'M122',
  NOW(),
  'M122',
  NOW()
FROM (
  VALUES
    -- Module-scoped keys ('employment')
    ('employment', 'form_c.field.nominee_father_name',          'en', 'Father''s / Husband''s Name of the Nominee'),
    ('employment', 'form_c.field.nominee_father_name',          'hi', 'नामिती के पिता / पति का नाम'),
    ('employment', 'form_c.field.nominee_father_name',          'bn', 'মনোনীত ব্যক্তির পিতা / স্বামীর নাম'),
    ('employment', 'form_c.field.aadhaar_no',                   'en', 'Nominee Aadhaar Number (Optional)'),
    ('employment', 'form_c.field.aadhaar_no',                   'hi', 'नामिती का आधार नंबर (वैकल्पिक)'),
    ('employment', 'form_c.field.aadhaar_no',                   'bn', 'মনোনীত ব্যক্তির আধার নম্বর (ঐচ্ছিক)'),
    ('employment', 'form_c.field.technical_qualification',      'en', 'Technical Qualification (Optional)'),
    ('employment', 'form_c.field.technical_qualification',      'hi', 'तकनीकी योग्यता (वैकल्पिक)'),
    ('employment', 'form_c.field.technical_qualification',      'bn', 'কারিগরি যোগ্যতা (ঐচ্ছিক)'),
    ('employment', 'form_c.field.is_physically_challenged',     'en', 'Whether Candidate is Physically Challenged?'),
    ('employment', 'form_c.field.is_physically_challenged',     'hi', 'क्या उम्मीदवार दिव्यांग (शारीरिक रूप से अक्षम) है?'),
    ('employment', 'form_c.field.is_physically_challenged',     'bn', 'প্রার্থী কি শারীরিকভাবে প্রতিবন্ধী?'),
    ('employment', 'form_c.field.disability_details',           'en', 'Disability Details'),
    ('employment', 'form_c.field.disability_details',           'hi', 'दिव्यांगता का विवरण'),
    ('employment', 'form_c.field.disability_details',           'bn', 'প্রতিবন্ধকতার বিবরণ'),
    ('employment', 'form_c.field.medical_certificate_page_no',  'en', 'Medical Certificate Page No.'),
    ('employment', 'form_c.field.medical_certificate_page_no',  'hi', 'चिकित्सा प्रमाणपत्र पृष्ठ संख्या'),
    ('employment', 'form_c.field.medical_certificate_page_no',  'bn', 'মেডিকেল সার্টিফিকেটের পৃষ্ঠা নম্বর'),
    ('employment', 'form_c.field.belongs_to_ecl_family',        'en', 'Whether Candidate Belongs to ECL Family?'),
    ('employment', 'form_c.field.belongs_to_ecl_family',        'hi', 'क्या उम्मीदवार ECL परिवार से संबंधित है?'),
    ('employment', 'form_c.field.belongs_to_ecl_family',        'bn', 'প্রার্থী কি ECL পরিবারের অন্তর্ভুক্ত?'),
    ('employment', 'form_c.field.ecl_employee_name',            'en', 'ECL Employee Name'),
    ('employment', 'form_c.field.ecl_employee_name',            'hi', 'ECL कर्मचारी का नाम'),
    ('employment', 'form_c.field.ecl_employee_name',            'bn', 'ECL কর্মচারীর নাম'),
    ('employment', 'form_c.field.posting_place',                'en', 'Place of Posting'),
    ('employment', 'form_c.field.posting_place',                'hi', 'पदस्थापन स्थान'),
    ('employment', 'form_c.field.posting_place',                'bn', 'কর্মস্থলের নাম'),
    ('employment', 'form_c.field.employee_designation',         'en', 'Employee Designation'),
    ('employment', 'form_c.field.employee_designation',         'hi', 'कर्मचारी का पदनाम'),
    ('employment', 'form_c.field.employee_designation',         'bn', 'কর্মচারীর পদবি'),
    ('employment', 'form_c.field.employee_um_no',               'en', 'Employee U.M. No.'),
    ('employment', 'form_c.field.employee_um_no',               'hi', 'कर्मचारी यू.एम. संख्या (U.M. No.)'),
    ('employment', 'form_c.field.employee_um_no',               'bn', 'কর্মচারীর ইউ.এম. নম্বর (U.M. No.)'),
    ('employment', 'form_c.field.genealogy_verified',           'en', 'Has Genealogical Chart Been Verified from Source?'),
    ('employment', 'form_c.field.genealogy_verified',           'hi', 'क्या उम्मीदवार द्वारा प्रस्तुत वंशावली चार्ट स्रोत से सत्यापित किया गया है?'),
    ('employment', 'form_c.field.genealogy_verified',           'bn', 'প্রার্থীর দাখিলকৃত বংশতালিকা কি উৎস থেকে যাচাই করা হয়েছে?'),
    ('employment', 'form_c.field.relationship_verified',        'en', 'Does Relationship Comply with Company Norms?'),
    ('employment', 'form_c.field.relationship_verified',        'hi', 'क्या कम से कम एक नामितकर्ता और नामिती के बीच संबंध कंपनी के मानदंडों के अनुरूप है?'),
    ('employment', 'form_c.field.relationship_verified',        'bn', 'ন্যূনতম একজন মনোনয়নকারী ও মনোনীত ব্যক্তির সম্পর্ক কি কোম্পানির নীতিমালা অনুযায়ী সঠিক?'),
    ('employment', 'form_c.field.verified_nominator',           'en', 'Name of Verified Nominator'),
    ('employment', 'form_c.field.verified_nominator',           'hi', 'सत्यापित नामितकर्ता का नाम'),
    ('employment', 'form_c.field.verified_nominator',           'bn', 'যাচাইকৃত মনোনয়নকারীর নাম'),
    -- Namespace-direct keys ('form_c') for global t('form_c.field.*') lookup
    ('form_c', 'field.nominee_father_name',          'en', 'Father''s / Husband''s Name of the Nominee'),
    ('form_c', 'field.nominee_father_name',          'hi', 'नामिती के पिता / पति का नाम'),
    ('form_c', 'field.nominee_father_name',          'bn', 'মনোনীত ব্যক্তির পিতা / স্বামীর নাম'),
    ('form_c', 'field.aadhaar_no',                   'en', 'Nominee Aadhaar Number (Optional)'),
    ('form_c', 'field.aadhaar_no',                   'hi', 'नामिती का आधार नंबर (वैकल्पिक)'),
    ('form_c', 'field.aadhaar_no',                   'bn', 'মনোনীত ব্যক্তির আধার নম্বর (ঐচ্ছিক)'),
    ('form_c', 'field.technical_qualification',      'en', 'Technical Qualification (Optional)'),
    ('form_c', 'field.technical_qualification',      'hi', 'तकनीकी योग्यता (वैकल्पिक)'),
    ('form_c', 'field.technical_qualification',      'bn', 'কারিগরি যোগ্যতা (ঐচ্ছিক)'),
    ('form_c', 'field.is_physically_challenged',     'en', 'Whether Candidate is Physically Challenged?'),
    ('form_c', 'field.is_physically_challenged',     'hi', 'क्या उम्मीदवार दिव्यांग (शारीरिक रूप से अक्षम) है?'),
    ('form_c', 'field.is_physically_challenged',     'bn', 'প্রার্থী কি শারীরিকভাবে প্রতিবন্ধী?'),
    ('form_c', 'field.disability_details',           'en', 'Disability Details'),
    ('form_c', 'field.disability_details',           'hi', 'दिव्यांगता का विवरण'),
    ('form_c', 'field.disability_details',           'bn', 'প্রতিবন্ধকতার বিবরণ'),
    ('form_c', 'field.medical_certificate_page_no',  'en', 'Medical Certificate Page No.'),
    ('form_c', 'field.medical_certificate_page_no',  'hi', 'चिकित्सा प्रमाणपत्र पृष्ठ संख्या'),
    ('form_c', 'field.medical_certificate_page_no',  'bn', 'মেডিকেল সার্টিফিকেটের পৃষ্ঠা নম্বর'),
    ('form_c', 'field.belongs_to_ecl_family',        'en', 'Whether Candidate Belongs to ECL Family?'),
    ('form_c', 'field.belongs_to_ecl_family',        'hi', 'क्या उम्मीदवार ECL परिवार से संबंधित है?'),
    ('form_c', 'field.belongs_to_ecl_family',        'bn', 'প্রার্থী কি ECL পরিবারের অন্তর্ভুক্ত?'),
    ('form_c', 'field.ecl_employee_name',            'en', 'ECL Employee Name'),
    ('form_c', 'field.ecl_employee_name',            'hi', 'ECL कर्मचारी का नाम'),
    ('form_c', 'field.ecl_employee_name',            'bn', 'ECL কর্মচারীর নাম'),
    ('form_c', 'field.posting_place',                'en', 'Place of Posting'),
    ('form_c', 'field.posting_place',                'hi', 'पदस्थापन स्थान'),
    ('form_c', 'field.posting_place',                'bn', 'কর্মস্থলের নাম'),
    ('form_c', 'field.employee_designation',         'en', 'Employee Designation'),
    ('form_c', 'field.employee_designation',         'hi', 'कर्मचारी का पदनाम'),
    ('form_c', 'field.employee_designation',         'bn', 'কর্মচারীর পদবি'),
    ('form_c', 'field.employee_um_no',               'en', 'Employee U.M. No.'),
    ('form_c', 'field.employee_um_no',               'hi', 'कर्मचारी यू.एम. संख्या (U.M. No.)'),
    ('form_c', 'field.employee_um_no',               'bn', 'কর্মচারীর ইউ.এম. নম্বর (U.M. No.)'),
    ('form_c', 'field.genealogy_verified',           'en', 'Has Genealogical Chart Been Verified from Source?'),
    ('form_c', 'field.genealogy_verified',           'hi', 'क्या उम्मीदवार द्वारा प्रस्तुत वंशावली चार्ट स्रोत से सत्यापित किया गया है?'),
    ('form_c', 'field.genealogy_verified',           'bn', 'প্রার্থীর দাখিলকৃত বংশতালিকা কি উৎস থেকে যাচাই করা হয়েছে?'),
    ('form_c', 'field.relationship_verified',        'en', 'Does Relationship Comply with Company Norms?'),
    ('form_c', 'field.relationship_verified',        'hi', 'क्या कम से कम एक नामितकर्ता और नामिती के बीच संबंध कंपनी के मानदंडों के अनुरूप है?'),
    ('form_c', 'field.relationship_verified',        'bn', 'ন্যূনতম একজন মনোনয়নকারী ও মনোনীত ব্যক্তির সম্পর্ক কি কোম্পানির নীতিমালা অনুযায়ী সঠিক?'),
    ('form_c', 'field.verified_nominator',           'en', 'Name of Verified Nominator'),
    ('form_c', 'field.verified_nominator',           'hi', 'सत्यापित नामितकर्ता का नाम'),
    ('form_c', 'field.verified_nominator',           'bn', 'যাচাইকৃত মনোনয়নকারীর নাম')
) AS v(module, key, lang_code, value)
JOIN public.language l ON l.code = v.lang_code
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value   = EXCLUDED.value,
  updt_by = 'M122',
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
  v_trans_emp    INTEGER;
  v_trans_fc     INTEGER;
BEGIN
  SELECT template_name, config->>'module_code', config->>'category', storage_path
  INTO v_tpl_name, v_module_code, v_category, v_storage_path
  FROM public.document_template
  WHERE template_code = 'FORM_C' AND is_active = TRUE;

  IF v_tpl_name IS DISTINCT FROM 'Form-C: Certificate of Relationship Verification'
     OR v_module_code IS DISTINCT FROM 'EMPLOYMENT_APP'
     OR v_category IS DISTINCT FROM 'VERIFICATION'
     OR v_storage_path IS DISTINCT FROM 'Form-C-Template.docx' THEN
    RAISE EXCEPTION 'M122 verification failed: FORM_C template metadata mismatch (name=%, module_code=%, category=%, path=%)',
      v_tpl_name, v_module_code, v_category, v_storage_path;
  END IF;

  SELECT COUNT(*) INTO v_null_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_C' AND workflow_state IS NULL;

  IF v_null_sigs <> 0 THEN
    RAISE EXCEPTION 'M122 verification failed: found % FORM_C signature rows with NULL workflow_state', v_null_sigs;
  END IF;

  SELECT COUNT(*) INTO v_total_sigs
  FROM public.document_template_signature
  WHERE template_code = 'FORM_C';

  SELECT COUNT(*) INTO v_sig_count
  FROM public.document_template_signature
  WHERE template_code = 'FORM_C'
    AND (
      (sig_permission = 'form_c.sign.unit_officer'           AND workflow_state = 'UNIT_SUBMITTED' AND placeholders->>'placeholder_key' = 'UnitPersonnelOfficerSignature' AND display_order = 1)
      OR (sig_permission = 'form_c.sign.area_personnel_manager' AND workflow_state = 'AREA_VETTING'   AND placeholders->>'placeholder_key' = 'AreaPersonnelManagerSignature' AND display_order = 2)
    );

  IF v_sig_count <> 2 OR v_total_sigs <> 2 THEN
    RAISE EXCEPTION 'M122 verification failed: expected exactly 2 aligned FORM_C signature rows, got aligned=%, total=%',
      v_sig_count, v_total_sigs;
  END IF;

  SELECT COUNT(*) INTO v_field_count
  FROM public.document_template_field
  WHERE template_code = 'FORM_C'
    AND field_key IN (
      'NomineeFatherName',
      'AadhaarNo',
      'TechnicalQualification',
      'IsPhysicallyChallenged',
      'DisabilityDetails',
      'MedicalCertificatePageNo',
      'BelongsToECLFamily',
      'ECLEmployeeName',
      'PostingPlace',
      'EmployeeDesignation',
      'EmployeeUMNo',
      'GenealogyVerified',
      'RelationshipVerified',
      'VerifiedNominator'
    )
    AND is_active = TRUE;

  IF v_field_count <> 14 THEN
    RAISE EXCEPTION 'M122 verification failed: expected 14 active FORM_C document_template_field rows, got %', v_field_count;
  END IF;

  SELECT COUNT(*) INTO v_trans_emp
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'employment'
    AND t.key IN (
      'form_c.field.nominee_father_name',
      'form_c.field.aadhaar_no',
      'form_c.field.technical_qualification',
      'form_c.field.is_physically_challenged',
      'form_c.field.disability_details',
      'form_c.field.medical_certificate_page_no',
      'form_c.field.belongs_to_ecl_family',
      'form_c.field.ecl_employee_name',
      'form_c.field.posting_place',
      'form_c.field.employee_designation',
      'form_c.field.employee_um_no',
      'form_c.field.genealogy_verified',
      'form_c.field.relationship_verified',
      'form_c.field.verified_nominator'
    )
    AND l.code IN ('en', 'hi', 'bn');

  SELECT COUNT(*) INTO v_trans_fc
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'form_c'
    AND t.key IN (
      'field.nominee_father_name',
      'field.aadhaar_no',
      'field.technical_qualification',
      'field.is_physically_challenged',
      'field.disability_details',
      'field.medical_certificate_page_no',
      'field.belongs_to_ecl_family',
      'field.ecl_employee_name',
      'field.posting_place',
      'field.employee_designation',
      'field.employee_um_no',
      'field.genealogy_verified',
      'field.relationship_verified',
      'field.verified_nominator'
    )
    AND l.code IN ('en', 'hi', 'bn');

  IF v_trans_emp <> 42 OR v_trans_fc <> 42 THEN
    RAISE EXCEPTION 'M122 verification failed: expected 42 employment and 42 form_c trilingual translations, got emp=%, fc=%',
      v_trans_emp, v_trans_fc;
  END IF;

  RAISE NOTICE 'M122 verification passed: FORM_C template (module=%, category=%), signatures=%, fields=%, translations=(emp:%, fc:%)',
    v_module_code, v_category, v_sig_count, v_field_count, v_trans_emp, v_trans_fc;
END $$;

COMMIT;
