-- COALRR MIGRATION: M112 — Cancellation-Aware uq_dol_once
-- Makes uq_dol_once partial so cancelled/reversed/voided orders don't
-- permanently lock payroll_line_id from re-disbursement.
-- Mirrors M110's cancellation-aware pattern for uq_compensation_payroll_line_share.
--
-- Execution Policy: Execute manually against PostgreSQL, then run:
--   npx prisma db pull && npx prisma generate

BEGIN;

-- 1. Add status column to order_line, backfilled from parent order
ALTER TABLE disbursement.order_line
  ADD COLUMN IF NOT EXISTS status VARCHAR(25) NOT NULL DEFAULT 'DRAFT';

UPDATE disbursement.order_line l
SET status = o.status
FROM disbursement.order o
WHERE l.order_id = o.order_id
  AND l.status = 'DRAFT';

-- 2. Trigger to cascade order.status changes to order_line
CREATE OR REPLACE FUNCTION disbursement.trg_cascade_order_status_to_lines()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE disbursement.order_line
  SET status = NEW.status,
      updt_ts = now()
  WHERE order_id = NEW.order_id
    AND status IS DISTINCT FROM NEW.status;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cascade_order_status_to_lines ON disbursement.order;
CREATE TRIGGER trg_cascade_order_status_to_lines
AFTER UPDATE OF status ON disbursement.order
FOR EACH ROW
EXECUTE FUNCTION disbursement.trg_cascade_order_status_to_lines();

-- 3. Drop hard uq_dol_once constraint + index, create cancellation-aware partial unique
ALTER TABLE disbursement.order_line DROP CONSTRAINT IF EXISTS uq_dol_once;
DROP INDEX IF EXISTS uq_dol_once;

CREATE UNIQUE INDEX IF NOT EXISTS uq_dol_once
ON disbursement.order_line (payroll_line_id)
WHERE (status IS NOT NULL AND status NOT IN ('CANCELLED','REVERSED','VOIDED'));

-- 4. Verification
DO $$
DECLARE v_idx_count INT;
BEGIN
  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE indexname = 'uq_dol_once';

  IF v_idx_count < 1 THEN
    RAISE EXCEPTION 'M112 Verification Failed: Expected uq_dol_once index, found %', v_idx_count;
  END IF;

  RAISE NOTICE 'M112 VERIFICATION SUCCESSFUL: uq_dol_once is now cancellation-aware.';
END $$;

COMMIT;
