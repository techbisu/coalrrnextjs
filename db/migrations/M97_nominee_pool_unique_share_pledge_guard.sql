-- M97: Nominee Pool Unique Share Pledge Guard
-- Prevents double-pledging of a land share across multiple active or consumed nominee pools.
-- Cleans up duplicated shares between Rajesh Sahoo (Pool 1) and Amit Kumar Sharma (Pool 2).

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Data Remediation: Reassign Amit Kumar Sharma's pool (Pool 2)
--    - Remove duplicate contributions of Ramesh Sahoo and Savitri Sahoo
--    - Set pool owner_id to Kamal Das (b1010001-0000-4000-8000-000000000017)
--    - Retain Kamal Das's contribution (SR-235D-4101-212, 1.1000 ac)
--    - Add Nirmal Chandra Mondal's contribution (SR-235D-4101-205, 1.0000 ac)
--    - Recalculate pooled acreage to 2.1000 ac, threshold_met = true
-- ─────────────────────────────────────────────────────────────────────────────

-- Remove duplicate Ramesh & Savitri shares from Pool 2 if present
DELETE FROM employment.nominee_pool_contribution
WHERE pool_id = 'e1010001-0000-4000-8000-000000000002'
  AND share_reg_id IN ('SR-235D-4101-101', 'SR-235D-4101-102');

-- Ensure Nirmal Chandra Mondal's share is contributed to Pool 2
INSERT INTO employment.nominee_pool_contribution (
  id,
  pool_id,
  share_acres,
  status,
  nomination_source,
  share_reg_id,
  owner_id,
  plot_id,
  form_i_claim_id,
  form_i_claim_plot_id,
  xor_checked,
  entry_by,
  entry_ts,
  updt_ts
) VALUES (
  'e1010002-0000-4000-8000-000000000004',
  'e1010001-0000-4000-8000-000000000002',
  1.0000,
  'ACTIVE',
  'PORTAL',
  'SR-235D-4101-205',
  'b1010001-0000-4000-8000-000000000008',
  '46',
  'CLM-2026-4101-0205',
  'CLM-PLOT-4101-0205',
  true,
  'system',
  date_part('epoch', now())::bigint,
  date_part('epoch', now())::bigint
) ON CONFLICT (pool_id, share_reg_id) DO UPDATE SET
  share_acres = 1.0000,
  status = 'ACTIVE',
  owner_id = 'b1010001-0000-4000-8000-000000000008',
  plot_id = '46',
  form_i_claim_id = 'CLM-2026-4101-0205',
  form_i_claim_plot_id = 'CLM-PLOT-4101-0205',
  xor_checked = true,
  updt_ts = date_part('epoch', now())::bigint;

-- Update Amit's pool owner_id to Kamal Das and ensure state is THRESHOLD_MET
UPDATE employment.nominee_pool
SET owner_id = 'b1010001-0000-4000-8000-000000000017',
    pooled_acreage = 2.1000,
    threshold_met = true,
    status = 'THRESHOLD_MET',
    apply_button_unlocked = true,
    updt_ts = date_part('epoch', now())::bigint
WHERE pool_id = 'e1010001-0000-4000-8000-000000000002';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Create Trigger Function to Enforce Unique Land Share Pledging
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION employment.fn_check_nominee_share_unique()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'REVOKED' THEN
    IF EXISTS (
      SELECT 1
      FROM employment.nominee_pool_contribution
      WHERE share_reg_id = NEW.share_reg_id
        AND status <> 'REVOKED'
        AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
      RAISE EXCEPTION 'STATUTORY_VIOLATION: Share % is already pledged to another active or consumed nominee pool', NEW.share_reg_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Attach BEFORE Trigger on nominee_pool_contribution
-- ─────────────────────────────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_chk_nominee_pool_share_unique ON employment.nominee_pool_contribution;
CREATE TRIGGER trg_chk_nominee_pool_share_unique
  BEFORE INSERT OR UPDATE OF share_reg_id, status
  ON employment.nominee_pool_contribution
  FOR EACH ROW
  EXECUTE FUNCTION employment.fn_check_nominee_share_unique();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Create Partial Unique Index (Hard Database Invariant)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS uq_nominee_pool_contrib_share_active
ON employment.nominee_pool_contribution (share_reg_id)
WHERE status != 'REVOKED';

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Verification Assertions
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_idx_count INT;
  v_trg_count INT;
  v_dup_count INT;
BEGIN
  -- Verify no duplicate active/consumed shares exist
  SELECT COUNT(*) INTO v_dup_count
  FROM (
    SELECT share_reg_id
    FROM employment.nominee_pool_contribution
    WHERE status <> 'REVOKED'
    GROUP BY share_reg_id
    HAVING COUNT(*) > 1
  ) d;
  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'M97: Found % duplicate pledged shares', v_dup_count;
  END IF;

  -- Verify unique index exists
  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE schemaname = 'employment'
    AND tablename = 'nominee_pool_contribution'
    AND indexname = 'uq_nominee_pool_contrib_share_active';
  IF v_idx_count <> 1 THEN
    RAISE EXCEPTION 'M97: uq_nominee_pool_contrib_share_active index missing';
  END IF;

  -- Verify trigger exists
  SELECT COUNT(*) INTO v_trg_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'employment'
    AND c.relname = 'nominee_pool_contribution'
    AND t.tgname = 'trg_chk_nominee_pool_share_unique'
    AND NOT t.tgisinternal;
  IF v_trg_count <> 1 THEN
    RAISE EXCEPTION 'M97: trg_chk_nominee_pool_share_unique trigger missing';
  END IF;

  RAISE NOTICE 'M97 verified: Nominee pool share double-pledging guard and index installed successfully.';
END $$;

COMMIT;
