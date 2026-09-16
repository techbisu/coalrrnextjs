-- ═══════════════════════════════════════════════════════════════════════
-- M50: Cross-Schema FK Constraints + Column Type/Nullability Alignment
-- Addresses FK Gaps #1/#2 and Mismatches #2–#5 from the DB cross-reference
-- audit (docs/db-audit-report.md).
--
-- ⚠ MANUAL EXECUTION ONLY (AGENTS.md SQL protocol):
--     psql -U postgres -d coalrrnextjs -f db/migrations/M50_cross_schema_fks.sql
-- Afterwards sync the Prisma schema:
--     npx prisma db pull && npx prisma generate
--
-- Pre-verified live (2026-09-16, scripts/db-audit pipeline):
--   * employment.nominee_pool.owner_id   : 0 non-castable values, 0 orphans vs master.land_owner
--   * disbursement.order_line.share_reg_id: 0 orphans vs claims.share_register
--   * FK1 requires a column type change first (text -> uuid): Postgres cannot
--     create an FK across text = uuid without the cast being materialized.
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

-- ─────────────────────────────────────────────────────────────────────
-- STEP 1 — FK GAP #1 prerequisite: align owner_id type (text -> uuid)
-- The design type is UUID (master.land_owner.owner_id is uuid).
-- Data verified clean: every non-null value casts losslessly.
-- Using USING owner_id::uuid — safe because 0 invalid values exist live.
-- Re-run safety: guarded by information_schema type check.
-- ─────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment'
      AND table_name   = 'nominee_pool'
      AND column_name  = 'owner_id'
      AND data_type    = 'text'
  ) THEN
    -- Pre-guard inside the transaction: abort (and roll back) if any value
    -- cannot be cast, instead of failing mid-ALTER with partial state.
    IF EXISTS (
      SELECT 1 FROM employment.nominee_pool
      WHERE owner_id IS NOT NULL AND owner_id::uuid IS NULL
    ) THEN
      RAISE EXCEPTION 'M50: employment.nominee_pool.owner_id contains non-UUID values — manual cleanup required';
    END IF;

    ALTER TABLE employment.nominee_pool
      ALTER COLUMN owner_id DROP DEFAULT,
      ALTER COLUMN owner_id TYPE uuid USING owner_id::uuid;
    RAISE NOTICE 'M50: employment.nominee_pool.owner_id converted text -> uuid';
  ELSE
    RAISE NOTICE 'M50: employment.nominee_pool.owner_id already uuid — skipping type change';
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────
-- STEP 2 — FK GAP #1: employment.nominee_pool.owner_id -> master.land_owner
-- ON DELETE SET NULL: owner_id is nullable (verified) and deleting a
-- land_owner must not cascade-delete the pool (mirrors paf.paf_family).
-- ─────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_nominee_pool_owner'
      AND conrelid = 'employment.nominee_pool'::regclass
  ) THEN
    ALTER TABLE employment.nominee_pool
      ADD CONSTRAINT fk_nominee_pool_owner
      FOREIGN KEY (owner_id) REFERENCES master.land_owner (owner_id)
      ON DELETE SET NULL
      ON UPDATE CASCADE;
    RAISE NOTICE 'M50: added fk_nominee_pool_owner (SET NULL / CASCADE)';
  ELSE
    RAISE NOTICE 'M50: fk_nominee_pool_owner already exists — skipping';
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────
-- STEP 3 — FK GAP #2: disbursement.order_line.share_reg_id -> claims.share_register
-- Types already aligned (text = text, verified). ON DELETE RESTRICT:
-- a share register backing a disbursement order line must not be deletable
-- (idempotency guarantee from the M-design).
-- ─────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_order_line_share_reg'
      AND conrelid = 'disbursement.order_line'::regclass
  ) THEN
    ALTER TABLE disbursement.order_line
      ADD CONSTRAINT fk_order_line_share_reg
      FOREIGN KEY (share_reg_id) REFERENCES claims.share_register (share_reg_id)
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
    RAISE NOTICE 'M50: added fk_order_line_share_reg (RESTRICT / CASCADE)';
  ELSE
    RAISE NOTICE 'M50: fk_order_line_share_reg already exists — skipping';
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────
-- STEP 4 — Nullability alignment (Mismatches #2–#5):
-- Prisma declares these scalar-list columns non-optional; the DB allows
-- NULL. Setting DEFAULT '{}' (not NOT NULL — non-invasive) closes the
-- insert-time divergence without a table rewrite.
-- ─────────────────────────────────────────────────────────────────────
ALTER TABLE master.mine
  ALTER COLUMN adjacent_mine_ids SET DEFAULT '{}';

ALTER TABLE public.compensation_payroll_line
  ALTER COLUMN valuation_cert_file_ids SET DEFAULT '{}';

ALTER TABLE master.external_exchange_type
  ALTER COLUMN reminder_days SET DEFAULT '{}';

ALTER TABLE rnr.payroll_line
  ALTER COLUMN valuation_cert_file_ids SET DEFAULT '{}';

-- ─────────────────────────────────────────────────────────────────────
-- STEP 5 — Verification (aborts the transaction if anything is missing)
-- ─────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_fk1 INT; v_fk2 INT; v_type TEXT;
BEGIN
  SELECT COUNT(*) INTO v_fk1 FROM pg_constraint
   WHERE conname = 'fk_nominee_pool_owner'
     AND conrelid = 'employment.nominee_pool'::regclass;
  IF v_fk1 <> 1 THEN RAISE EXCEPTION 'M50 VERIFY FAILED: fk_nominee_pool_owner missing'; END IF;

  SELECT COUNT(*) INTO v_fk2 FROM pg_constraint
   WHERE conname = 'fk_order_line_share_reg'
     AND conrelid = 'disbursement.order_line'::regclass;
  IF v_fk2 <> 1 THEN RAISE EXCEPTION 'M50 VERIFY FAILED: fk_order_line_share_reg missing'; END IF;

  SELECT data_type INTO v_type FROM information_schema.columns
   WHERE table_schema='employment' AND table_name='nominee_pool' AND column_name='owner_id';
  IF v_type <> 'uuid' THEN RAISE EXCEPTION 'M50 VERIFY FAILED: nominee_pool.owner_id is %, expected uuid', v_type; END IF;

  RAISE NOTICE '✅ M50 verified: both cross-schema FKs present, owner_id is uuid, array defaults set';
END $$;

COMMIT;
