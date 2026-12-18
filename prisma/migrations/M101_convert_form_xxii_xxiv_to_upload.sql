-- Migration: M101_convert_form_xxii_xxiv_to_upload.sql
-- Description: Convert Form-XXII and Form-XXIV employment checklist items from generated_document
--              to DOCUMENT_UPLOAD (upload signed copies produced on M2 Land Acquisition module).
--              Form-XXIV becomes conditional on CBA Act mode (acq_mode_id = 1).
-- Module: EMPLOYMENT_APP (Module 10)
-- NOTE: Delivered for manual review/execution. Do NOT auto-run.

BEGIN;

-- Form-XXII: Area Land Cell Clearance & Baseline Deviation Report (upload from M2)
UPDATE master.checklist_requirement_rule
SET requirement_type = 'DOCUMENT_UPLOAD',
    title = 'Form-XXII: Area Land Cell Clearance & Baseline Deviation Report (Signed Copy from M2)',
    description = 'Download the signed Form-XXII Area Land Cell Clearance & Baseline Deviation Report from M2 Land Acquisition and upload the scanned PDF here.',
    input_schema = '{"control_type":"DOCUMENT_UPLOAD","stage_code":"HQ_SCREENING","requires_page_no":true,"allowed_file_types":["pdf"],"max_size_mb":25,"upload_instructions":"Download the signed Form-XXII Area Land Cell Clearance & Baseline Deviation Report from M2 Land Acquisition and upload the PDF here."}'::jsonb,
    show_if = '{"op":"in","field":"current_state","value":["HQ_SCREENING"]}'::jsonb,
    updt_by = 'M101_migration',
    updt_ts = NOW()
WHERE module_code = 'EMPLOYMENT_APP'
  AND chk_code = 'FORM_XXII';

-- Form-XXIV: Agreement under Sec. 14(1) of the CBA Act (upload from M2, CBA mode only)
UPDATE master.checklist_requirement_rule
SET requirement_type = 'DOCUMENT_UPLOAD',
    title = 'Form-XXIV: Agreement under Sec. 14(1) of the CBA Act (Signed Copy from M2)',
    description = 'Download the signed Form-XXIV agreement under Sec. 14(1) of the CBA Act from M2 Land Acquisition and upload the scanned PDF here. Applicable only under the CBA Act mode.',
    input_schema = '{"control_type":"DOCUMENT_UPLOAD","stage_code":"HQ_SCREENING","requires_page_no":true,"allowed_file_types":["pdf"],"max_size_mb":25,"upload_instructions":"Download the signed Form-XXIV agreement under Sec. 14(1) of the CBA Act from M2 Land Acquisition and upload the PDF here."}'::jsonb,
    show_if = '{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"in","field":"current_state","value":["HQ_SCREENING"]}]}'::jsonb,
    updt_by = 'M101_migration',
    updt_ts = NOW()
WHERE module_code = 'EMPLOYMENT_APP'
  AND chk_code = 'FORM_XXIV';

COMMIT;
