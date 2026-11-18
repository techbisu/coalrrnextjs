-- Migration: 20261113000000_add_statutory_form_checklist_rules.sql
-- Description: Idempotent addition/upsert of Statutory Generated Document Checklist Rules
-- Domains: Module 10 (EMPLOYMENT_APP) and Module 4 (COMPENSATION_PAYROLL)
-- Compliance: DEC-2 (Clean Arch), DEC-21 (Canonical state codes), DEC-40 (Workflow Spine)

BEGIN;

-- 1. Ensure master.app_modules exist
INSERT INTO master.app_modules (module_code, name, description, is_active, entry_by, updt_by)
VALUES 
  ('EMPLOYMENT_APP', 'Employment Application Verification', 'M10 Land loser employment verification and appointment', true, 'migration', 'migration'),
  ('COMPENSATION_PAYROLL', 'Land Compensation Payroll', 'M4 Land compensation payroll calculation and statutory awards', true, 'migration', 'migration')
ON CONFLICT (module_code) DO UPDATE 
SET is_active = true, updt_ts = CURRENT_TIMESTAMP;

-- 2. Upsert Statutory Generated Document Checklist Rules for EMPLOYMENT_APP (Module 10)
-- 2.1 Form-V (Statutory Nominee Employment Application) - Unit Verification Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_V',
  'EMPLOYMENT_APP',
  'generated_document',
  'Form-V: Statutory Nominee Employment Application',
  'Statutory Nominee Employment Application for Land Losers (bio-data, land loss acreage, and family declarations).',
  true, 1, 11, true,
  '{"op":"in","field":"current_state","value":["Draft","NomineePooled","OneJobPerPanCleared"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_V","document_code":"FORM_V","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_v.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 2.2 Form-VI (Relationship Declaration & Witnesses) - Unit Verification Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_VI',
  'EMPLOYMENT_APP',
  'generated_document',
  'Form-VI: Relationship Declaration & Witnesses',
  'Statutory Relationship Declaration and Co-sharer Witness Undertaking for nominee appointment.',
  true, 1, 12, true,
  '{"op":"in","field":"current_state","value":["Draft","NomineePooled","OneJobPerPanCleared"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_VI","document_code":"FORM_VI","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_vi.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 2.3 Form-B (Certificate of Possession of Land by Unit) - Unit Verification Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_B',
  'EMPLOYMENT_APP',
  'generated_document',
  'Form-B: Certificate of Possession of Land by Unit',
  'Unit-level certificate confirming physical land possession and nominee entitlement.',
  true, 1, 13, true,
  '{"op":"in","field":"current_state","value":["Draft","NomineePooled","OneJobPerPanCleared"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_B","document_code":"FORM_B","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_b.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 2.4 Form-C (Certificate of Relationship Verification / Personnel Scrutiny) - Area Scrutiny Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_C',
  'EMPLOYMENT_APP',
  'generated_document',
  'Form-C: Certificate of Relationship Verification / Personnel Scrutiny',
  'Screening Committee recommendation report and relationship scrutiny by Unit/Area Personnel department.',
  true, 1, 35, true,
  '{"op":"in","field":"current_state","value":["OneJobPerPanCleared","ScrutinyPassed","MedicalScheduled","MedicalPassed"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_C","document_code":"FORM_C","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_c.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 2.5 Form-VIII (Land Utilisation Certificate / Employment Eligibility) - Area Scrutiny Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_VIII',
  'EMPLOYMENT_APP',
  'generated_document',
  'Form-VIII: Land Utilisation Certificate / Employment Eligibility',
  'R&R employment eligibility assessment and land utilisation certification.',
  true, 1, 45, true,
  '{"op":"in","field":"current_state","value":["OneJobPerPanCleared","ScrutinyPassed","MedicalScheduled","MedicalPassed"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_VIII","document_code":"FORM_VIII","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_viii.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 2.6 Attestation Form (Statutory Attestation & Verification Form) - HQ Sanction Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'ATTESTATION_FORM',
  'EMPLOYMENT_APP',
  'generated_document',
  'Statutory Attestation & Verification Form',
  'Candidate statutory attestation form for identity and character verification prior to final sanction.',
  true, 1, 55, true,
  '{"op":"in","field":"current_state","value":["MedicalPassed","AppointmentLetterDrafted","DirectorPersonnelSanctioned","Appointed"]}'::jsonb,
  '{"type":"generated_document","template_code":"ATTESTATION_FORM","document_code":"ATTESTATION_FORM","stage_code":"HQ_SANCTION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"attestation_form.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 3. Upsert Statutory Generated Document Checklist Rules for COMPENSATION_PAYROLL (Module 4)
-- 3.1 Form-XI (Preliminary Land Compensation Award Statement) - Unit Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_XI',
  'COMPENSATION_PAYROLL',
  'generated_document',
  'Form-XI: Preliminary Land Compensation Award Statement',
  'Preliminary land compensation award statement showing plot-wise valuation, market rate, solatium, and payee compensation breakdown.',
  true, 1, 15, true,
  '{"op":"in","field":"current_state","value":["Drafting","UnitSubmitted"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_XI","document_code":"FORM_XI","stage_code":"UNIT_STAGE","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_xi.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 3.2 Form-XII (Public Notice of Award) - Area Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_XII',
  'COMPENSATION_PAYROLL',
  'generated_document',
  'Form-XII: Public Notice of Award',
  'Statutory public notice issued to awardees for claim submission and disbursement notice.',
  true, 1, 25, true,
  '{"op":"in","field":"current_state","value":["AreaVetting","HQ_VETTING","HqVetting"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_XII","document_code":"FORM_XII","stage_code":"AREA_STAGE","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_xii.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

-- 3.3 Form-D (Compensation Disbursement Register / Ledger) - HQ Disbursement Stage
INSERT INTO master.checklist_requirement_rule (
  chk_code, module_code, requirement_type, title, description,
  is_mandatory, min_responses_required, display_order, is_active,
  show_if, input_schema, entry_by, updt_by
) VALUES (
  'FORM_D',
  'COMPENSATION_PAYROLL',
  'generated_document',
  'Form-D: Compensation Disbursement Register',
  'Permanent Form-D statutory compensation and R&R register and disbursement ledger.',
  true, 1, 45, true,
  '{"op":"in","field":"current_state","value":["DirectorConsent","DIRECTOR_CONSENT","CmdSanction","CMD_SANCTION","AwardPublished","AWARD_PUBLISHED"]}'::jsonb,
  '{"type":"generated_document","template_code":"FORM_D","document_code":"FORM_D","stage_code":"HQ_DISBURSEMENT","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_d.generate"},{"type":"SIGN"}]}'::jsonb,
  'migration', 'migration'
)
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  min_responses_required = EXCLUDED.min_responses_required,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active,
  show_if = EXCLUDED.show_if,
  input_schema = EXCLUDED.input_schema,
  updt_by = 'migration',
  updt_ts = CURRENT_TIMESTAMP;

COMMIT;

