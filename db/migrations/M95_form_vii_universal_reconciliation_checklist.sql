-- ===========================================================================
-- COALRR PLATFORM — M95: ENSURE FORM-VII GENERATE & SIGN CHECKLIST CAPABILITY
-- ===========================================================================
-- Purpose:
-- 1. Ensure 'RECONCILIATION_CERT_FORM_VII' is registered as a generated_document
--    linked to Docx Engine template 'FORM_VII' with GENERATE and SIGN completion steps.
-- 2. Ensure both universal Form-VII (for all CBA/Direct Purchase/RFCTLARR proposals)
--    and cross-colliery Form-VII are recognized as generated documents, rendering
--    "Generate & Sign Form-VII" and "Sign Form-VII" action triggers in Module 2.
-- ===========================================================================

BEGIN;

-- 1. Upsert universal statutory RECONCILIATION_CERT_FORM_VII
INSERT INTO master.checklist_requirement_rule (
    id,
    module_code,
    chk_code,
    name,
    description,
    requirement_type,
    is_mandatory,
    stage,
    sort_order,
    show_if,
    input_schema,
    completion_steps,
    is_active,
    created_at,
    updated_at
) VALUES (
    'RECONCILIATION_CERT_FORM_VII',
    'LAND_SCHEDULE',
    'RECONCILIATION_CERT_FORM_VII',
    'Reconciliation Certificate of Land (Form VII)',
    'Statutory reconciliation certificate of land (Form VII) required for acquisition proposal schedule submission, verification, and boundary sign-off.',
    'generated_document',
    true,
    'ACQUISITION_APPROVAL',
    12,
    '{"op": "in", "field": "acq_mode", "value": [1, 2, 6]}'::jsonb,
    '{"target_entity": "proposal", "template_code": "FORM_VII", "required_signatures": ["form_vii.sign.purchasing_survey_officer", "form_vii.sign.purchasing_land_clerk"]}'::jsonb,
    '["GENERATE", "SIGN"]'::jsonb,
    true,
    NOW(),
    NOW()
)
ON CONFLICT (id) DO UPDATE SET
    module_code = EXCLUDED.module_code,
    chk_code = EXCLUDED.chk_code,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    requirement_type = 'generated_document',
    stage = 'ACQUISITION_APPROVAL',
    show_if = '{"op": "in", "field": "acq_mode", "value": [1, 2, 6]}'::jsonb,
    input_schema = '{"target_entity": "proposal", "template_code": "FORM_VII", "required_signatures": ["form_vii.sign.purchasing_survey_officer", "form_vii.sign.purchasing_land_clerk"]}'::jsonb,
    completion_steps = '["GENERATE", "SIGN"]'::jsonb,
    is_active = true,
    updated_at = NOW();

-- 2. Also ensure FORM_VII rule (if present) has requirement_type = 'generated_document' and template_code = 'FORM_VII'
UPDATE master.checklist_requirement_rule
SET requirement_type = 'generated_document',
    input_schema = COALESCE(input_schema, '{}'::jsonb) || '{"template_code": "FORM_VII", "target_entity": "proposal"}'::jsonb,
    completion_steps = '["GENERATE", "SIGN"]'::jsonb,
    updated_at = NOW()
WHERE id = 'FORM_VII' OR chk_code = 'FORM_VII';

COMMIT;
