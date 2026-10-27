-- ==============================================================================
-- Migration M70: Khatian-Plot M:N Junction, Share Register Slice & Claim Tally Alignment
-- Module: M2 (Land Acquisition / RoR) & M3 (Claims / Share Register)
-- Author: Antigravity Agent
-- Date: 2026-10-13
-- Protocol: DEC-1, DEC-2, DEC-6, DEC-7, DEC-17, BR-14, BR-19
-- ==============================================================================

BEGIN;

-- 1. Create master.khatian_plot junction table (Document <-> Plot M:N mapping)
CREATE TABLE IF NOT EXISTS master.khatian_plot (
  khatian_plot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  khatian_id VARCHAR(64) NOT NULL REFERENCES master.khatian(khatian_id) ON DELETE CASCADE,
  plot_id BIGINT NOT NULL REFERENCES master.land_plot(plot_id) ON DELETE RESTRICT,
  plot_share_acres NUMERIC(12, 4) NOT NULL CHECK (plot_share_acres > 0),
  entry_by VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM clock_timestamp()))::BIGINT,
  updt_by VARCHAR(64),
  updt_ts BIGINT,
  CONSTRAINT uq_khatian_plot UNIQUE (khatian_id, plot_id)
);

CREATE INDEX IF NOT EXISTS idx_khatian_plot_plot_id ON master.khatian_plot(plot_id);
CREATE INDEX IF NOT EXISTS idx_khatian_plot_khatian_id ON master.khatian_plot(khatian_id);

-- 2. Decouple 1:N plot_id from master.khatian
-- (Plot associations live in master.khatian_plot to allow khatians spanning multiple plots)
ALTER TABLE master.khatian DROP CONSTRAINT IF EXISTS khatian_plot_id_fkey;
ALTER TABLE master.khatian DROP COLUMN IF EXISTS plot_id;

-- 3. Realign master.khatian_share with khatian_plot_id
ALTER TABLE master.khatian_share 
  ADD COLUMN IF NOT EXISTS khatian_plot_id UUID REFERENCES master.khatian_plot(khatian_plot_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_khatian_share_kp ON master.khatian_share(khatian_plot_id);

-- 4. Augment claims.share_register with khatian_share_id and pan_hash
ALTER TABLE claims.share_register
  ADD COLUMN IF NOT EXISTS khatian_share_id UUID REFERENCES master.khatian_share(share_id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS pan_hash CHAR(64);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_share_register_proposal_slice'
  ) THEN
    ALTER TABLE claims.share_register
      ADD CONSTRAINT uq_share_register_proposal_slice UNIQUE (proposal_id, khatian_share_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_share_register_pan_hash ON claims.share_register(pan_hash);
CREATE INDEX IF NOT EXISTS idx_share_register_khatian_share_id ON claims.share_register(khatian_share_id);

-- 5. Augment claims.form_i_claim with Tally Engine columns
ALTER TABLE claims.form_i_claim
  ADD COLUMN IF NOT EXISTS match_status VARCHAR(30) DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS match_score NUMERIC(5, 4) DEFAULT 0.0000,
  ADD COLUMN IF NOT EXISTS match_detail JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_form_i_claim_match_status ON claims.form_i_claim(match_status);

-- 6. Verification Assertion Block
DO $$
DECLARE
  v_kp_exists BOOLEAN;
  v_khat_col_exists BOOLEAN;
  v_ks_col_exists BOOLEAN;
  v_sr_col_exists BOOLEAN;
  v_fic_col_exists BOOLEAN;
BEGIN
  -- Verify master.khatian_plot exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'master' AND table_name = 'khatian_plot'
  ) INTO v_kp_exists;

  IF NOT v_kp_exists THEN
    RAISE EXCEPTION 'M70 verification failed: master.khatian_plot table does not exist';
  END IF;

  -- Verify master.khatian.plot_id is dropped
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'master' AND table_name = 'khatian' AND column_name = 'plot_id'
  ) INTO v_khat_col_exists;

  IF v_khat_col_exists THEN
    RAISE EXCEPTION 'M70 verification failed: master.khatian.plot_id was not dropped';
  END IF;

  -- Verify master.khatian_share.khatian_plot_id exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'master' AND table_name = 'khatian_share' AND column_name = 'khatian_plot_id'
  ) INTO v_ks_col_exists;

  IF NOT v_ks_col_exists THEN
    RAISE EXCEPTION 'M70 verification failed: master.khatian_share.khatian_plot_id does not exist';
  END IF;

  -- Verify claims.share_register columns exist
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'claims' AND table_name = 'share_register' AND column_name = 'khatian_share_id'
  ) INTO v_sr_col_exists;

  IF NOT v_sr_col_exists THEN
    RAISE EXCEPTION 'M70 verification failed: claims.share_register.khatian_share_id does not exist';
  END IF;

  -- Verify claims.form_i_claim.match_status exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'claims' AND table_name = 'form_i_claim' AND column_name = 'match_status'
  ) INTO v_fic_col_exists;

  IF NOT v_fic_col_exists THEN
    RAISE EXCEPTION 'M70 verification failed: claims.form_i_claim.match_status does not exist';
  END IF;

  RAISE NOTICE '✅ M70 verification passed: all master and claims topology changes successfully applied!';
END $$;

COMMIT;
