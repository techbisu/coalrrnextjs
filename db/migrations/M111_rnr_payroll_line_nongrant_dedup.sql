-- COALRR MIGRATION: M111 — Non-GRANT R&R Payroll Line Dedup Guard
-- Prevents duplicate manual R&R monetary lines (SUBSISTENCE, SHIFTING,
-- RESETTLEMENT_ALLOWANCE, CATTLE_SHED, HOUSE_CASH_IN_LIEU, etc.) within a payroll.
-- GRANT lines are already covered by uq_rnr_payroll_line_grant (M91).
--
-- Execution Policy: Execute manually against PostgreSQL, then run:
--   npx prisma db pull && npx prisma generate

BEGIN;

-- 1. Add partial unique index for non-GRANT lines: one line per (payroll_id, paf_id, line_kind)
-- where supersedes_id IS NULL and line_kind <> 'GRANT'
CREATE UNIQUE INDEX IF NOT EXISTS uq_rnr_payroll_line_nongrant_dedup
ON rnr.payroll_line (payroll_id, paf_id, line_kind)
WHERE (line_kind IS NOT NULL AND line_kind <> 'GRANT' AND supersedes_id IS NULL);

-- 2. Verification
DO $$
DECLARE v_idx_count INT;
BEGIN
  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE indexname = 'uq_rnr_payroll_line_nongrant_dedup';

  IF v_idx_count < 1 THEN
    RAISE EXCEPTION 'M111 Verification Failed: Expected uq_rnr_payroll_line_nongrant_dedup index, found %', v_idx_count;
  END IF;

  RAISE NOTICE 'M111 VERIFICATION SUCCESSFUL: Non-GRANT R&R payroll line dedup index created.';
END $$;

COMMIT;
