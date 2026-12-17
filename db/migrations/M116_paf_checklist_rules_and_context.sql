-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M116: PAF CHECKLIST CONDITION RULES & R&R RULE MODULE ALIGNMENT
-- ═══════════════════════════════════════════════════════════════════════════
-- OBJECTIVE:
--   1. Restore conditional visibility for PAF_CL_003 (non-landowners only) and
--      PAF_CL_004 (families with at least one structure) using the canonical
--      show_if AST shape (`op` / `field` / `value`) read by evaluateConditionNode.
--   2. Move the five RNR_* rules that were seeded under PAF_CENSUS in M94 to
--      RNR_PAYROLL, where the R&R checklist context supplies acq_mode_id.
--   3. Assert the final catalog state so a partial apply fails loud.
--
-- IDEMPOTENCY:
--   Safe to execute repeatedly.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

UPDATE master.checklist_requirement_rule
SET show_if = '{"op": "neq", "field": "category", "value": "LANDOWNER"}'::jsonb,
    updt_by = 'system',
    updt_ts = NOW()
WHERE module_code = 'PAF_CENSUS'
  AND chk_code = 'PAF_CL_003';

UPDATE master.checklist_requirement_rule
SET show_if = '{"op": "gt", "field": "structure_count", "value": 0}'::jsonb,
    updt_by = 'system',
    updt_ts = NOW()
WHERE module_code = 'PAF_CENSUS'
  AND chk_code = 'PAF_CL_004';

UPDATE master.checklist_requirement_rule
SET module_code = 'RNR_PAYROLL',
    updt_by = 'system',
    updt_ts = NOW()
WHERE module_code = 'PAF_CENSUS'
  AND chk_code IN (
    'RNR_SURVEY_AGENCY_ORDER',
    'RNR_REHAB_SITE_PR_COMPLIANCE',
    'RNR_ASSET_SOR_RATE_CHARTS',
    'RNR_VILLAGE_SHIFTING_MOUZA_PLAN',
    'RNR_REHAB_VILLAGERS_CONSENT'
  );

DO $$
DECLARE
  v_count INTEGER;
  v_show_if JSONB;
BEGIN
  SELECT show_if INTO v_show_if
  FROM master.checklist_requirement_rule
  WHERE module_code = 'PAF_CENSUS' AND chk_code = 'PAF_CL_003';

  IF v_show_if IS DISTINCT FROM '{"op": "neq", "field": "category", "value": "LANDOWNER"}'::jsonb THEN
    RAISE EXCEPTION 'M116 failed: PAF_CL_003 show_if is %', v_show_if;
  END IF;

  SELECT show_if INTO v_show_if
  FROM master.checklist_requirement_rule
  WHERE module_code = 'PAF_CENSUS' AND chk_code = 'PAF_CL_004';

  IF v_show_if IS DISTINCT FROM '{"op": "gt", "field": "structure_count", "value": 0}'::jsonb THEN
    RAISE EXCEPTION 'M116 failed: PAF_CL_004 show_if is %', v_show_if;
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'PAF_CENSUS' AND chk_code LIKE 'RNR_%';

  IF v_count <> 0 THEN
    RAISE EXCEPTION 'M116 failed: % RNR_* rules remain under PAF_CENSUS', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'RNR_PAYROLL'
    AND chk_code IN (
      'RNR_SURVEY_AGENCY_ORDER',
      'RNR_REHAB_SITE_PR_COMPLIANCE',
      'RNR_ASSET_SOR_RATE_CHARTS',
      'RNR_VILLAGE_SHIFTING_MOUZA_PLAN',
      'RNR_REHAB_VILLAGERS_CONSENT'
    );

  IF v_count <> 5 THEN
    RAISE EXCEPTION 'M116 failed: expected 5 moved RNR_* rules under RNR_PAYROLL, found %', v_count;
  END IF;
END $$;

COMMIT;
