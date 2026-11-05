-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M84: COMPENSATION PAYROLL CHECKLIST REQUIREMENT RULES (MODULE 4)
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: Module 4 Statutory Compensation Payroll Harmonization (DEC-53, BR-3)
--
-- OBJECTIVE:
--   Seed canonical statutory checklist requirement rules into `master.checklist_requirement_rule`
--   for `module_code = 'COMPENSATION_PAYROLL'` aligned with the 7-tier Coal India lifecycle:
--     1. COMP_PAYROLL_VALUATION_RECONCILED: Mandatory at UnitSubmitted, verifies line items total matches total_award.
--     2. COMP_PAYROLL_ANTI_DUP_SIGNED: Mandatory at UnitSubmitted, verifies 4-signature anti-duplication affidavit.
--     3. COMP_PAYROLL_PAN_VERIFIED: Mandatory at AreaVetting, verifies PAN last4/hash on line items.
--     4. COMP_PAYROLL_SOLATIUM_MULTIPLIER: Mandatory at HqVetting, statutory RFCTLARR 100% / CBA 30% solatium compliance.
--     5. COMP_PAYROLL_CMD_SANCTION_RECORD: Mandatory at CmdSanction, CMD administrative sanction order uploaded.
--
-- IDEMPOTENCY:
--   Safe to execute repeatedly. Uses ON CONFLICT (chk_code) DO UPDATE and validates with assertions.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Ensure master.app_modules entry exists for referential integrity
INSERT INTO master.app_modules (module_code, name, is_active, entry_by, updt_by)
VALUES ('COMPENSATION_PAYROLL', 'Land Compensation Payroll', true, 'system', 'system')
ON CONFLICT (module_code) DO NOTHING;

-- 2. Seed Module 4 Statutory Checklist Requirement Rules
INSERT INTO master.checklist_requirement_rule (
  chk_id,
  chk_code,
  module_code,
  requirement_type,
  title,
  description,
  is_mandatory,
  display_order,
  show_if,
  is_active,
  entry_by,
  updt_by
)
VALUES
  (
    gen_random_uuid(),
    'COMP_PAYROLL_VALUATION_RECONCILED',
    'COMPENSATION_PAYROLL',
    'boolean',
    'Valuation Reconciliation Clearance',
    'Verify compensation payroll line items total matches the payroll total award amount without discrepancy.',
    true,
    10,
    '{"or":[{"field":"current_stage_cd","op":"eq","value":"UnitSubmitted"},{"field":"state","op":"eq","value":"UnitSubmitted"}]}'::jsonb,
    true,
    'system',
    'system'
  ),
  (
    gen_random_uuid(),
    'COMP_PAYROLL_ANTI_DUP_SIGNED',
    'COMPENSATION_PAYROLL',
    'document_upload',
    'Anti-Duplication Certificate (4-Signature Ceremony)',
    'Mandatory 4-signature anti-duplication affidavit signed by Surveyor, Land Dealing Official, Mine Manager, and Project Officer.',
    true,
    20,
    '{"or":[{"field":"current_stage_cd","op":"eq","value":"UnitSubmitted"},{"field":"state","op":"eq","value":"UnitSubmitted"}]}'::jsonb,
    true,
    'system',
    'system'
  ),
  (
    gen_random_uuid(),
    'COMP_PAYROLL_PAN_VERIFIED',
    'COMPENSATION_PAYROLL',
    'boolean',
    'Payee PAN Verification & Deduplication',
    'Verify valid Income Tax PAN last-4 and hash on all compensation payroll line items.',
    true,
    30,
    '{"or":[{"field":"current_stage_cd","op":"eq","value":"AreaVetting"},{"field":"state","op":"eq","value":"AreaVetting"}]}'::jsonb,
    true,
    'system',
    'system'
  ),
  (
    gen_random_uuid(),
    'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
    'COMPENSATION_PAYROLL',
    'boolean',
    'Statutory Solatium & Multiplier Audit',
    'Statutory solatium audit compliance (RFCTLARR 2013 100% solatium / CBA Act 1957 30% solatium and rural/urban market value multiplication factor).',
    true,
    40,
    '{"or":[{"field":"current_stage_cd","op":"eq","value":"HqVetting"},{"field":"state","op":"eq","value":"HqVetting"}]}'::jsonb,
    true,
    'system',
    'system'
  ),
  (
    gen_random_uuid(),
    'COMP_PAYROLL_CMD_SANCTION_RECORD',
    'COMPENSATION_PAYROLL',
    'document_upload',
    'CMD Administrative Sanction Order',
    'Scanned copy of the CMD administrative sanction order approving the land compensation award.',
    true,
    50,
    '{"or":[{"field":"current_stage_cd","op":"eq","value":"CmdSanction"},{"field":"state","op":"eq","value":"CmdSanction"}]}'::jsonb,
    true,
    'system',
    'system'
  )
ON CONFLICT (chk_code) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_mandatory = EXCLUDED.is_mandatory,
  display_order = EXCLUDED.display_order,
  show_if = EXCLUDED.show_if,
  is_active = EXCLUDED.is_active,
  updt_by = 'system',
  updt_ts = NOW();

-- 3. Fail-Visible Assertion Verification
DO $$
DECLARE
  v_count INT;
BEGIN
  SELECT count(*) INTO v_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'COMPENSATION_PAYROLL'
    AND chk_code IN (
      'COMP_PAYROLL_VALUATION_RECONCILED',
      'COMP_PAYROLL_ANTI_DUP_SIGNED',
      'COMP_PAYROLL_PAN_VERIFIED',
      'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
      'COMP_PAYROLL_CMD_SANCTION_RECORD'
    );

  IF v_count < 5 THEN
    RAISE EXCEPTION 'M84_FAILED: Expected 5 checklist requirement rules for Module 4 COMPENSATION_PAYROLL, found %', v_count;
  END IF;

  RAISE NOTICE 'M84_SUCCESS: Successfully seeded and verified % statutory checklist rules for Module 4 COMPENSATION_PAYROLL.', v_count;
END $$;

COMMIT;
