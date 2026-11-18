-- ═══════════════════════════════════════════════════════════════════════════
-- COALRR PLATFORM — FIX FORM-XVI SIGNATURE PHASING & FORM-VII CHECKLIST VISIBILITY
-- ═══════════════════════════════════════════════════════════════════════════
-- Fix 1 (FORM-XVI):
--   In Drafting (CBA_PREPARATION / DP_PREPARATION / RFCTLARR_PREPARATION), only
--   the Surveyor signs the Five-Point Certificate (1 signature required).
--   The Colliery Manager and Project Agent sign during Unit Verification
--   (CBA_UNIT_VERIFICATION / DP_UNIT_VERIFICATION / RFCTLARR_UNIT_VERIFICATION).
--   This eliminates the deadlock where forward transition out of Drafting was blocked
--   by "Unsatisfied mandatory checklist items: 1 item(s) pending approval (Form-XVI)".
--
-- Fix 2 (FORM-VII):
--   Form-VII was previously hidden during Drafting and UnitSubmitted because show_if
--   was restricted to ['CrossCollieryVerification', 'AreaVetting'].
--   This migration updates show_if so Form-VII is visible during Drafting whenever
--   cross-colliery is declared (is_cross_colliery = true).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Update Form-XVI Manager and Agent Signatures to Unit Verification Stage
UPDATE master.document_template_signature
SET workflow_state = 'CBA_UNIT_VERIFICATION'
WHERE template_code = 'FORM_XVI'
  AND sig_permission IN ('form_xvi.sign.manager', 'form_xvi.sign.agent')
  AND workflow_state = 'CBA_PREPARATION';

UPDATE master.document_template_signature
SET workflow_state = 'DP_UNIT_VERIFICATION'
WHERE template_code = 'FORM_XVI'
  AND sig_permission IN ('form_xvi.sign.manager', 'form_xvi.sign.agent')
  AND workflow_state = 'DP_PREPARATION';

UPDATE master.document_template_signature
SET workflow_state = 'RFCTLARR_UNIT_VERIFICATION'
WHERE template_code = 'FORM_XVI'
  AND sig_permission IN ('form_xvi.sign.manager', 'form_xvi.sign.agent')
  AND workflow_state = 'RFCTLARR_PREPARATION';

-- 2. Update Form-VII Checklist Visibility Rule
UPDATE master.checklist_requirement_rule
SET show_if = '{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"is_cross_colliery","value":true}]}'::jsonb
WHERE id = 'FORM_VII' OR chk_code = 'FORM_VII';

COMMIT;
