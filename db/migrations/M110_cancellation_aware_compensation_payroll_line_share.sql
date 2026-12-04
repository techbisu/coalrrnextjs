-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION: M110 — Cancellation-Aware Unique Index on compensation_payroll_line
-- Issue: uq_compensation_payroll_line_share is not cancellation-aware
--        (Issue 4 from COALRR Live DB Misconfig & Conformance Review)
-- Date: 2026-12-03
-- ═══════════════════════════════════════════════════════════════════════════

-- CORRECT COLUMN NAME: payment_status (not status)
-- DATABASE_ARCHITECTURE_REFERENCE.md line 873-877 confirms the column is payment_status
-- Values: PENDING, DISBURSED, FAILED, HELD, REVERSED
-- (Report's Issue 4 used "status" generically; actual DB column is payment_status)

-- Step 1: Drop existing non-cancellation-aware unique index
DROP INDEX IF EXISTS uq_compensation_payroll_line_share;

-- Step 2: Create cancellation-aware unique index
-- Rows with payment_status IN ('CANCELLED','REVERSED','VOIDED') are exempt from uniqueness,
-- allowing re-payment of shares that were previously reversed/cancelled.
CREATE UNIQUE INDEX IF NOT EXISTS uq_compensation_payroll_line_share
ON payroll.compensation_payroll_line (share_reg_id)
WHERE (share_reg_id IS NOT NULL AND payment_status NOT IN ('CANCELLED','REVERSED','VOIDED'));

-- ═══════════════════════════════════════════════════════════════════════════
-- VERIFICATION QUERIES (run after applying migration)
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Confirm index exists and is cancellation-aware:
-- SELECT indexname, indexdef FROM pg_indexes WHERE indexname = 'uq_compensation_payroll_line_share';
-- Expected: WHERE (share_reg_id IS NOT NULL AND payment_status NOT IN ('CANCELLED','REVERSED','VOIDED'))

-- 2. Test re-insertion (should succeed for previously cancelled/reversed rows):
-- INSERT INTO payroll.compensation_payroll_line (id, payroll_id, landowner_name, plot_reference, land_value, asset_value, total_award, formula_snapshot, share_reg_id, payment_status)
-- VALUES (gen_random_uuid()::text, 'existing_payroll_id', 'Test Owner', 'Test Plot', 100.00, 0.00, 100.00, 'test', 'previously_reversed_share_reg_id', 'PENDING');

-- 3. Test active constraint (should fail for active rows):
-- INSERT INTO payroll.compensation_payroll_line (id, payroll_id, landowner_name, plot_reference, land_value, asset_value, total_award, formula_snapshot, share_reg_id, payment_status)
-- VALUES (gen_random_uuid()::text, 'existing_payroll_id', 'Test Owner', 'Test Plot', 100.00, 0.00, 100.00, 'test', 'active_share_reg_id', 'PENDING');
-- Expected: ERROR: duplicate key value violates unique constraint "uq_compensation_payroll_line_share"

-- 4. Run existing tests:
-- npm test
