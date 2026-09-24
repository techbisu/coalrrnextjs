-- M47 (M9) - nominee-pool schema gap. Applied 2026-09-15; recorded for reproducibility.
-- Replaces prisma/migrations/manual_sql/M41_nominee_pool_schema_gap.sql which used
-- unqualified table names (search_path roulette) and non-idempotent ADD COLUMN.
BEGIN;
ALTER TABLE employment.nominee_pool
  ADD COLUMN IF NOT EXISTS threshold_met_ts            BIGINT,
  ADD COLUMN IF NOT EXISTS nominee_pan_last4            TEXT,
  ADD COLUMN IF NOT EXISTS relationship_with_landloser  TEXT,
  ADD COLUMN IF NOT EXISTS owner_id                     TEXT;
CREATE TABLE IF NOT EXISTS employment.nominee_pool_contribution (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL,
  share_acres NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  nomination_source TEXT NOT NULL DEFAULT 'PORTAL',
  share_reg_id TEXT, owner_id TEXT, plot_id TEXT, form_i_claim_id TEXT,
  revoked_reason TEXT, revoked_at BIGINT,
  entry_by VARCHAR(10), updt_by VARCHAR(10),
  entry_ts BIGINT NOT NULL DEFAULT date_part('epoch'::text, now()),
  updt_ts  BIGINT NOT NULL DEFAULT date_part('epoch'::text, now()),
  CONSTRAINT nominee_pool_contribution_pkey PRIMARY KEY (id),
  CONSTRAINT nominee_pool_contribution_pool_id_fkey FOREIGN KEY (pool_id)
    REFERENCES employment.nominee_pool(pool_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_contribution_status CHECK (status IN ('ACTIVE','REVOKED','CONSUMED')),
  CONSTRAINT uq_contribution_pool_claim UNIQUE (pool_id, form_i_claim_id)
);
CREATE INDEX IF NOT EXISTS idx_contribution_pool_status
  ON employment.nominee_pool_contribution (pool_id, status);
DO $$
DECLARE v_n INT;
BEGIN
  SELECT COUNT(*) INTO v_n FROM information_schema.columns WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool'
    AND column_name IN ('threshold_met_ts','nominee_pan_last4','relationship_with_landloser','owner_id');
  IF v_n <> 4 THEN RAISE EXCEPTION 'M47: only % of 4 nominee_pool columns present', v_n; END IF;
  SELECT COUNT(*) INTO v_n FROM information_schema.tables WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool_contribution';
  IF v_n <> 1 THEN RAISE EXCEPTION 'M47: employment.nominee_pool_contribution missing'; END IF;
  RAISE NOTICE 'M47 verified: employment gap closed; public twins untouched';
END $$;
COMMIT;
