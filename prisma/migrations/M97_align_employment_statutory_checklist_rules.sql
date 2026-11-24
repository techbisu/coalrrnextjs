-- Migration: M97_align_employment_statutory_checklist_rules.sql
-- Description: Align Employment Verification Checklist Rules and Statutory Generated Document Rules
-- Module: EMPLOYMENT_APP (Module 10)

BEGIN;

-- 1. Ensure checklist rule uniqueness is scoped to (module_code, chk_code)
ALTER TABLE master.checklist_requirement_rule DROP CONSTRAINT IF EXISTS checklist_requirement_rule_chk_code_key;
ALTER TABLE master.checklist_requirement_rule DROP CONSTRAINT IF EXISTS uq_checklist_chk_code;
DROP INDEX IF EXISTS master.checklist_requirement_rule_chk_code_key;
DROP INDEX IF EXISTS master.uq_checklist_chk_code;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_checklist_module_chk_code'
  ) THEN
    ALTER TABLE master.checklist_requirement_rule
      ADD CONSTRAINT uq_checklist_module_chk_code UNIQUE (module_code, chk_code);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_checklist_rule_chk_code ON master.checklist_requirement_rule (chk_code);
CREATE INDEX IF NOT EXISTS idx_checklist_rule_module ON master.checklist_requirement_rule (module_code, is_active);

-- 2. Update existing employment statutory rules: clear obsolete show_if state-pinning, set input_schema with template_code and stage_code

-- Form-V (UNIT_VERIFICATION)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_V', 'EMPLOYMENT_APP', 'generated_document',
  'Form-V: Statutory Nominee Employment Application',
  'Statutory Nominee Employment Application for Land Losers (bio-data, land loss acreage, and family declarations).',
  '{"type":"generated_document","template_code":"FORM_V","document_code":"FORM_V","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_v.generate"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 11, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-VI (UNIT_VERIFICATION)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_VI', 'EMPLOYMENT_APP', 'generated_document',
  'Form-VI: Relationship Declaration & Witnesses',
  'Statutory Relationship Declaration and Co-sharer Witness Undertaking for nominee appointment.',
  '{"type":"generated_document","template_code":"FORM_VI","document_code":"FORM_VI","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_vi.generate"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 12, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-B (UNIT_VERIFICATION)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_B', 'EMPLOYMENT_APP', 'generated_document',
  'Form-B: Certificate of Possession of Land by Unit',
  'Unit-level certificate confirming physical land possession and nominee entitlement.',
  '{"type":"generated_document","template_code":"FORM_B","document_code":"FORM_B","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_b.generate"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 13, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-XVI (UNIT_VERIFICATION)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_XVI', 'EMPLOYMENT_APP', 'generated_document',
  'Form-XVI: Five-Point Land Condition Certificate',
  'Unit-level certificate certifying five critical statutory land conditions prior to acquisition and employment nomination.',
  '{"type":"generated_document","template_code":"FORM_XVI","document_code":"FORM_XVI","stage_code":"UNIT_VERIFICATION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 14, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-C (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_C', 'EMPLOYMENT_APP', 'generated_document',
  'Form-C: Certificate of Relationship Verification / Personnel Scrutiny',
  'Screening Committee recommendation report and relationship scrutiny by Unit/Area Personnel department.',
  '{"type":"generated_document","template_code":"FORM_C","document_code":"FORM_C","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_c.generate"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 35, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-VIII (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_VIII', 'EMPLOYMENT_APP', 'generated_document',
  'Form-VIII: Land Utilisation Certificate / Employment Eligibility',
  'R&R employment eligibility assessment and land utilisation certification.',
  '{"type":"generated_document","template_code":"FORM_VIII","document_code":"FORM_VIII","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"form_viii.generate"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 45, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Attestation Form (HQ_SANCTION)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'ATTESTATION_FORM', 'EMPLOYMENT_APP', 'generated_document',
  'Statutory Attestation & Verification Form',
  'Candidate statutory attestation form for identity and character verification prior to final sanction.',
  '{"type":"generated_document","template_code":"ATTESTATION_FORM","document_code":"ATTESTATION_FORM","stage_code":"HQ_SANCTION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"attestation_form.generate"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 55, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- 3. Insert missing statutory employment generated form rules

-- Form-IX (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_IX', 'EMPLOYMENT_APP', 'generated_document',
  'Form-IX: Area Exhaustion Tracking Sheet (Circular 984)',
  'Tracks involvement of land chunk and assets in current vs past employment/compensation awards (Circular No: ECL/CMD/LRE/GM/984).',
  '{"type":"generated_document","template_code":"FORM_IX","document_code":"FORM_IX","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 37, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-X (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_X', 'EMPLOYMENT_APP', 'generated_document',
  'Form-X: Employment Quota Tracking Sheet (Circular 983)',
  'Details of employments provided earlier for an approved chunk of land with reference to specific proposal (Circular No: ECL/CMD/LRE/GM/983).',
  '{"type":"generated_document","template_code":"FORM_X","document_code":"FORM_X","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 38, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-XXIII (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_XXIII', 'EMPLOYMENT_APP', 'generated_document',
  'Form-XXIII: Report of Counseling for Female Nominee',
  'Declaration and counseling report before Area General Manager regarding nomination of a female candidate.',
  '{"type":"generated_document","template_code":"FORM_XXIII","document_code":"FORM_XXIII","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  '{"or": [{"op": "eq", "field": "is_female_nominee", "value": true}, {"op": "eq", "field": "has_female_nominee", "value": true}]}'::jsonb, false, 57, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = EXCLUDED.show_if,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-XVIII (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_XVIII', 'EMPLOYMENT_APP', 'generated_document',
  'Form-XVIII: Certificate for Government Patta Land Employment',
  'Certificate for processing employment proposals involving Government land on which Pattas have been issued.',
  '{"type":"generated_document","template_code":"FORM_XVIII","document_code":"FORM_XVIII","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  '{"or": [{"op": "eq", "field": "has_patta_land", "value": true}, {"op": "eq", "field": "pool_has_patta_land", "value": true}]}'::jsonb, false, 47, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = EXCLUDED.show_if,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-XIX (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_XIX', 'EMPLOYMENT_APP', 'generated_document',
  'Form-XIX: Affidavit by Patta-Holder',
  'Statutory affidavit by patta-holder relinquishing tenancy rights for employment nomination.',
  '{"type":"generated_document","template_code":"FORM_XIX","document_code":"FORM_XIX","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  '{"or": [{"op": "eq", "field": "has_patta_land", "value": true}, {"op": "eq", "field": "pool_has_patta_land", "value": true}]}'::jsonb, false, 48, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = EXCLUDED.show_if,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Form-XX (AREA_SCRUTINY)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'FORM_XX', 'EMPLOYMENT_APP', 'generated_document',
  'Form-XX: Agreement with Patta-Holder',
  'Statutory bilateral agreement executed with Government Patta-holder regarding relinquishment.',
  '{"type":"generated_document","template_code":"FORM_XX","document_code":"FORM_XX","stage_code":"AREA_SCRUTINY","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  '{"or": [{"op": "eq", "field": "has_patta_land", "value": true}, {"op": "eq", "field": "pool_has_patta_land", "value": true}]}'::jsonb, false, 49, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = EXCLUDED.show_if,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

-- Nominee Indemnity Bond Undertaking (HQ_SANCTION)
INSERT INTO master.checklist_requirement_rule (
  chk_id, chk_code, module_code, requirement_type, title, description,
  input_schema, show_if, is_mandatory, display_order, is_active, entry_by, updt_by, entry_ts, updt_ts
) VALUES (
  gen_random_uuid(), 'NOMINEE_INDEMNITY_BOND', 'EMPLOYMENT_APP', 'generated_document',
  'Nominee Indemnity Bond Undertaking',
  'Statutory indemnity undertaking protecting ECL against any future third-party claims or dispute on offered land.',
  '{"type":"generated_document","template_code":"NOMINEE_INDEMNITY_BOND","document_code":"NOMINEE_INDEMNITY_BOND","stage_code":"HQ_SANCTION","completion_rule":"DOCUMENT_GENERATED_AND_SIGNED","review_required":false,"signature_required":true,"generation_required":true,"completion_steps":[{"type":"GENERATE","permission":"employment.edit"},{"type":"SIGN"}]}'::jsonb,
  NULL, true, 15, true, 'system', 'M97_migration', NOW(), NOW()
)
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  show_if = NULL,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  is_active = true,
  updt_by = 'M97_migration',
  updt_ts = NOW();

COMMIT;
