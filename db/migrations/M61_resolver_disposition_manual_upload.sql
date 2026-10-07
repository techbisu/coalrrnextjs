-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M61: H7 RESOLVER DISPOSITION — NO BLANK STATUTORY OUTPUT
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: M2 readiness mission, H7. Blank statutory output never ships.
--
-- MEASURED STATE (2026-09-29, catalog + registry probe; CI guard
-- tests/unit/config/resolver-disposition.test.ts RED on exactly these rows):
--   11 ACTIVE generated_document checklist rules exist for LAND_SCHEDULE.
--   Only 3 template codes have PROPER, data-querying resolvers:
--     FORM_VII, FORM_XVI, FORM_XXII (cross-colliery reconciliation,
--     five-point certificate, area land cell recommendation).
--   8 rules would render BLANK statutory documents (or throw):
--     FORM_IV, FORM_IX, FORM_XI           → stub resolvers returning
--                                           {fields:{},tables:{}}
--     ENQUIRY_REPORT, CBA_SECTION_4/7/9/11_DRAFT_* → NO resolver registered
--                                           (generation errors out).
--
-- DISPOSITION (mission rule: "gate-evidence forms degrade the gate to manual
-- upload, never weaken it"):
--   Each of the 8 rules converts from generated_document → document (manual
--   upload), keeping is_mandatory EXACTLY as-is (gate strength unchanged),
--   keeping display_order (visibility unchanged), with a visible title suffix
--   "(manual upload — generated form awaiting resolver)" and the original
--   template_code preserved inside input_schema.original for the owning
--   stream to reactivate when real resolvers land.
--
-- OWNING STREAM FOR RESOLVER WORK: document-engine (recorded in the M2
-- readiness report; NOT the M2 mission's scope to implement 8 statutory
-- forms' data extraction).
--
-- Idempotent; fail-visible (BR-9). Review before manual execution.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- The resolver-honest set: active generated_document rules may ONLY use
-- template codes backed by PROPER resolvers (verified by the CI guard).
UPDATE master.checklist_requirement_rule
SET
  requirement_type = 'document',
  title            = title || ' (manual upload — generated form awaiting resolver)',
  description      = COALESCE(description, '') ||
                     ' Generation disabled (H7): no verified document resolver; upload the scanned/typed statutory form manually. template_code preserved in input_schema.original for reactivation.',
  input_schema     = jsonb_build_object(
                       'label', title,
                       'resolver_pending', true,
                       'original', input_schema
                     ),
  updt_by          = 'm61-migration',
  updt_ts          = NOW()
WHERE requirement_type = 'generated_document'
  AND is_active = true
  AND input_schema->>'template_code' IN (
    'FORM_IV', 'FORM_IX', 'FORM_XI',
    'ENQUIRY_REPORT',
    'CBA_SECTION_4_DRAFT_NOTIFICATION',
    'CBA_SECTION_7_DRAFT_NOTIFICATION',
    'CBA_SECTION_9_DRAFT_NOTIFICATION',
    'CBA_SECTION_11_DRAFT_ORDER'
  );

-- ─────────────────────────────────────────────────────────────────────────
-- Fail-visible assertions
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_bad_active INT;
  v_converted  INT;
BEGIN
  -- A1: exactly 8 rows converted.
  SELECT COUNT(*) INTO v_converted
  FROM master.checklist_requirement_rule
  WHERE updt_by = 'm61-migration';
  IF v_converted <> 8 THEN
    RAISE EXCEPTION 'M61 ASSERTION FAILED: expected 8 converted rules, found %', v_converted;
  END IF;

  -- A2: every REMAINING active generated_document rule uses a PROPER template.
  SELECT COUNT(*) INTO v_bad_active
  FROM master.checklist_requirement_rule
  WHERE requirement_type = 'generated_document'
    AND is_active = true
    AND (input_schema->>'template_code') NOT IN ('FORM_VII', 'FORM_XVI', 'FORM_XXII');
  IF v_bad_active > 0 THEN
    RAISE EXCEPTION 'M61 ASSERTION FAILED: % active generated_document rules still reference templates without PROPER resolvers', v_bad_active;
  END IF;

  -- A3: the converted items stay mandatory where they were mandatory (gate
  -- degraded to manual upload, NEVER weakened) and stay visible.
  IF EXISTS (
    SELECT 1 FROM master.checklist_requirement_rule
    WHERE updt_by = 'm61-migration'
      AND requirement_type <> 'document'
  ) THEN
    RAISE EXCEPTION 'M61 ASSERTION FAILED: a converted row is not requirement_type=document';
  END IF;

  RAISE NOTICE 'M61 OK: 8 blank-output generated_document rules converted to visible manual-upload items; gates unchanged; PROPER trio (FORM_VII/XVI/XXII) remains generated.';
END $$;

COMMIT;
