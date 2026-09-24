-- M48 (M9) - nominee_pool_contribution invariants. Applied 2026-09-15 (verified live).
--  (1) UNIQUE(pool_id, form_i_claim_id) -> UNIQUE(pool_id, share_reg_id)      [db/M9.md]
--  (2) share_reg_id NOT NULL => makes (1) NULL-proof (PG UNIQUE allows NULLs)
--  (3) FK share_reg_id -> claims.share_register(share_reg_id)                 [db/M10.md]
--  (4) + xor_checked, consumed_ts, form_i_claim_plot_id                      [M9/M10]
--  (5) index names aligned with the M41 design (npc_*_idx)
BEGIN;
DO $$ DECLARE v_rows INT; BEGIN
  SELECT COUNT(*) INTO v_rows FROM employment.nominee_pool_contribution;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'M48: table has % rows - resolve data first', v_rows; END IF;
END $$;
ALTER TABLE employment.nominee_pool_contribution DROP CONSTRAINT IF EXISTS uq_contribution_pool_claim;
ALTER TABLE employment.nominee_pool_contribution DROP CONSTRAINT IF EXISTS uq_contribution_pool_share;
ALTER TABLE employment.nominee_pool_contribution
  ADD CONSTRAINT uq_contribution_pool_share UNIQUE (pool_id, share_reg_id);
ALTER TABLE employment.nominee_pool_contribution ALTER COLUMN share_reg_id SET NOT NULL;
ALTER TABLE employment.nominee_pool_contribution DROP CONSTRAINT IF EXISTS fk_contribution_share_reg;
ALTER TABLE employment.nominee_pool_contribution
  ADD CONSTRAINT fk_contribution_share_reg FOREIGN KEY (share_reg_id)
  REFERENCES claims.share_register(share_reg_id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE employment.nominee_pool_contribution
  ADD COLUMN IF NOT EXISTS xor_checked          BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consumed_ts          BIGINT,
  ADD COLUMN IF NOT EXISTS form_i_claim_plot_id TEXT;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'employment' AND c.relname = 'idx_contribution_pool_status') THEN
    ALTER INDEX employment.idx_contribution_pool_status RENAME TO npc_pool_status_idx;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS npc_pool_status_idx
  ON employment.nominee_pool_contribution (pool_id, status);
CREATE INDEX IF NOT EXISTS npc_share_reg_status_idx
  ON employment.nominee_pool_contribution (share_reg_id, status);
DO $$ DECLARE v_n INT; v_null TEXT; BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool_contribution'
                AND con.conname = 'uq_contribution_pool_claim')
  THEN RAISE EXCEPTION 'M48: wrong constraint still present'; END IF;
  SELECT COUNT(*) INTO v_n FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool_contribution'
     AND con.conname = 'uq_contribution_pool_share'
     AND pg_get_constraintdef(con.oid) LIKE '%(pool_id, share_reg_id)%';
  IF v_n <> 1 THEN RAISE EXCEPTION 'M48: uq_contribution_pool_share missing'; END IF;
  SELECT COUNT(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'employment' AND table_name = 'nominee_pool_contribution'
     AND column_name IN ('xor_checked','consumed_ts','form_i_claim_plot_id');
  IF v_n <> 3 THEN RAISE EXCEPTION 'M48: only % of 3 columns present', v_n; END IF;
  SELECT is_nullable INTO v_null FROM information_schema.columns
   WHERE table_schema = 'employment' AND table_name = 'nominee_pool_contribution'
     AND column_name = 'share_reg_id';
  IF v_null <> 'NO' THEN RAISE EXCEPTION 'M48: share_reg_id still nullable'; END IF;
  SELECT COUNT(*) INTO v_n FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool_contribution'
     AND con.contype = 'f' AND pg_get_constraintdef(con.oid) LIKE '%claims.share_register%';
  IF v_n <> 1 THEN RAISE EXCEPTION 'M48: FK to claims.share_register missing'; END IF;
  RAISE NOTICE 'M48 verified: one-share-one-contribution enforced (NULL-proof)';
END $$;
COMMIT;
