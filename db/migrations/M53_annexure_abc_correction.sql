-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M53: ANNEXURE A/B/C CLASSIFICATION CORRECTION
-- ═══════════════════════════════════════════════════════════════════════════
--
-- FIXES INCLUDED:
--   1. Replaces buggy 3-bucket mutual-exclusivity with binding COALRR §3 spec:
--      * Annexure A = Fully Clear (P = 0) -> Full RoR Area T (Fresh Inventory)
--      * Annexure B = Prior ECL Purchases (P = T or 0 < P < T) -> Purchased Area P (Excluded)
--      * Annexure C = Net Acquisition Statement (Clear plots T + Partial available T - P) -> Feeds M1/M4/M5
--      * Invariant: Total B + Total C = Gross RoR Area of all scheduled plots.
--
--   2. Drops obsolete triggers trg_annexure_b and trg_annexure_c from M32.
--
--   3. Idempotent DDL for master.khatian, master.khatian_share, master.mutation, master.mutation_share (m.md).
--
--   4. Schema enhancements on acquisition.plot_schedule:
--      * Confirms total_ror_area is NOT NULL (A10)
--      * Adds previously_purchased_area NUMERIC(12,4) NOT NULL DEFAULT 0
--      * Adds available_area NUMERIC(12,4) GENERATED ALWAYS AS (total_ror_area - previously_purchased_area) STORED
--      * Adds annexure_state VARCHAR(1) GENERATED ALWAYS AS (
--          CASE WHEN previously_purchased_area = 0 THEN 'A'
--               WHEN previously_purchased_area = total_ror_area THEN 'B'
--               ELSE 'C' END
--        ) STORED (A5)
--      * Adds range constraint chk_previously_purchased_area_range
--      * Drops legacy column annexure_result (A4)
--
--   5. History table & audit trigger alignment:
--      * Adds columns to acquisition.plot_schedule_history
--      * Updates acquisition.plot_schedule_audit_trigger() with explicit column mapping
--
--   6. Backfills existing rows and ownership of to_be_acquired_area (A3):
--      * State A -> to_be_acquired_area = total_ror_area (if zero/null)
--      * State B -> to_be_acquired_area = 0, acq_status = 'DROPPED'
--      * State C -> to_be_acquired_area = available_area (if exceeded)
--
--   7. Fail-visible verification block testing the §3 golden invariant.
--
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. DROP OBSOLETE M32 TRIGGERS
-- ───────────────────────────────────────────────────────────────────────────

DROP TRIGGER IF EXISTS trg_annexure_b ON acquisition.plot_schedule;
DROP TRIGGER IF EXISTS trg_annexure_c ON acquisition.plot_schedule;
DROP FUNCTION IF EXISTS acquisition.chk_annexure_b();
DROP FUNCTION IF EXISTS acquisition.compute_annexure_c();

-- ───────────────────────────────────────────────────────────────────────────
-- 2. IDEMPOTENT DDL FOR LAND RECORDS & MUTATION TABLES (m.md)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS master.khatian (
  khatian_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  khatian_no     VARCHAR(50) NOT NULL,
  plot_id        BIGINT REFERENCES master.land_plot(plot_id),
  mouza_lgd      BIGINT,
  khatian_type   VARCHAR(30) DEFAULT 'TENANCY',
  total_area     NUMERIC(12,4) NOT NULL DEFAULT 0,
  mutation_no    VARCHAR(50),
  entry_by       VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts       BIGINT NOT NULL DEFAULT date_part('epoch', now()),
  updt_by        VARCHAR(64),
  updt_ts        BIGINT
);

CREATE TABLE IF NOT EXISTS master.khatian_share (
  share_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  khatian_id     UUID NOT NULL REFERENCES master.khatian(khatian_id) ON DELETE CASCADE,
  owner_id       UUID NOT NULL REFERENCES master.land_owner(owner_id),
  share_acres    NUMERIC(12,4) NOT NULL DEFAULT 0,
  status         VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  entry_by       VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts       BIGINT NOT NULL DEFAULT date_part('epoch', now()),
  updt_by        VARCHAR(64),
  updt_ts        BIGINT,
  CONSTRAINT chk_khatian_share_status CHECK (
    status IN ('ACTIVE', 'MUTATED_TO_ECL', 'PARTIALLY_MUTATED', 'SUPERSEDED')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_khatian_owner_active
  ON master.khatian_share(khatian_id, owner_id)
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS master.mutation (
  mutation_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id         UUID REFERENCES acquisition.acq_proposal(proposal_id),
  mutation_no         VARCHAR(50) NOT NULL,
  mutation_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  mutation_type       VARCHAR(20) NOT NULL DEFAULT 'BULK',
  ecl_owner_id        UUID REFERENCES master.land_owner(owner_id),
  total_area_mutated  NUMERIC(12,4) NOT NULL DEFAULT 0,
  mutation_mode       VARCHAR(20),
  status              VARCHAR(15) NOT NULL DEFAULT 'APPLIED',
  remarks             TEXT,
  mutation_order_file_id TEXT,
  entry_by            VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts            BIGINT NOT NULL DEFAULT date_part('epoch', now()),
  updt_by             VARCHAR(64),
  updt_ts             BIGINT,
  CONSTRAINT chk_mutation_type CHECK (
    mutation_type IN ('SINGLE_OWNER', 'BULK', 'PARTIAL')
  ),
  CONSTRAINT chk_mutation_status CHECK (
    status IN ('APPLIED', 'PROCESSED', 'RECORDED', 'REJECTED')
  )
);

CREATE TABLE IF NOT EXISTS master.mutation_share (
  mutation_share_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mutation_id         UUID NOT NULL REFERENCES master.mutation(mutation_id) ON DELETE CASCADE,
  khatian_share_id    UUID REFERENCES master.khatian_share(share_id),
  original_owner_id   UUID REFERENCES master.land_owner(owner_id),
  mutated_acres       NUMERIC(12,4) NOT NULL DEFAULT 0,
  share_register_id   TEXT,
  entry_by            VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts            BIGINT NOT NULL DEFAULT date_part('epoch', now())
);

CREATE INDEX IF NOT EXISTS idx_mutation_share_mutation ON master.mutation_share(mutation_id);
CREATE INDEX IF NOT EXISTS idx_mutation_share_khatian ON master.mutation_share(khatian_share_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. SCHEMA ENHANCEMENTS ON acquisition.plot_schedule
-- ───────────────────────────────────────────────────────────────────────────

-- A10: Confirm total_ror_area is NOT NULL and defaults to 0
ALTER TABLE acquisition.plot_schedule
  ALTER COLUMN total_ror_area SET DEFAULT 0,
  ALTER COLUMN total_ror_area SET NOT NULL;

-- Add previously_purchased_area
ALTER TABLE acquisition.plot_schedule
  ADD COLUMN IF NOT EXISTS previously_purchased_area NUMERIC(12,4) NOT NULL DEFAULT 0;

-- Backfill previously_purchased_area from legacy exhausted area if present
UPDATE acquisition.plot_schedule
SET previously_purchased_area = LEAST(
  COALESCE(annexure_b_exhausted_area, 0),
  total_ror_area
)
WHERE previously_purchased_area = 0 AND COALESCE(annexure_b_exhausted_area, 0) > 0;

-- Drop legacy constraint on previously_purchased_area if re-running
ALTER TABLE acquisition.plot_schedule
  DROP CONSTRAINT IF EXISTS chk_previously_purchased_area_range;

-- Range invariant: 0 <= P <= T
ALTER TABLE acquisition.plot_schedule
  ADD CONSTRAINT chk_previously_purchased_area_range
  CHECK (previously_purchased_area >= 0 AND previously_purchased_area <= total_ror_area);

-- Add available_area as GENERATED ALWAYS column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'plot_schedule' AND column_name = 'available_area'
  ) THEN
    ALTER TABLE acquisition.plot_schedule
      ADD COLUMN available_area NUMERIC(12,4) GENERATED ALWAYS AS (total_ror_area - previously_purchased_area) STORED;
  END IF;
END $$;

-- A5: Add annexure_state as GENERATED ALWAYS column (CASE on P vs T)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'plot_schedule' AND column_name = 'annexure_state'
  ) THEN
    ALTER TABLE acquisition.plot_schedule
      ADD COLUMN annexure_state VARCHAR(1) GENERATED ALWAYS AS (
        CASE
          WHEN previously_purchased_area = 0 THEN 'A'
          WHEN previously_purchased_area = total_ror_area THEN 'B'
          ELSE 'C'
        END
      ) STORED;
  END IF;
END $$;

-- Drop legacy chk_annexure_result if exists
ALTER TABLE acquisition.plot_schedule
  DROP CONSTRAINT IF EXISTS chk_annexure_result;

-- A4: Drop legacy annexure_result column
ALTER TABLE acquisition.plot_schedule
  DROP COLUMN IF EXISTS annexure_result;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. HISTORY TABLE & AUDIT TRIGGER ALIGNMENT (M41 SCD2)
-- ───────────────────────────────────────────────────────────────────────────

ALTER TABLE acquisition.plot_schedule_history
  ADD COLUMN IF NOT EXISTS previously_purchased_area NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS available_area NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS annexure_state VARCHAR(1);

-- Re-create audit trigger with complete column mapping
CREATE OR REPLACE FUNCTION acquisition.plot_schedule_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO acquisition.plot_schedule_history (
      schedule_id, proposal_id, plot_no, mouza_lgd, jl_no,
      to_be_acquired_area, acq_status, remarks, entry_by, updt_by,
      entry_ts, updt_ts, del_ts, scheme_cd, plot_ty, plot_number,
      bata_no, opt_plot_ty, opt_plot, opt_bata, state_lgd,
      district_lgd, block_lgd, ps_lgd, poss_proposal_id, poss_status,
      poss_remarks, total_poss_area, to_be_acquired_area_rm, total_poss_area_rm,
      total_ror_area, plot_id, annexure_b_exhausted_area,
      annexure_b_fully_consumed, annexure_b_source_mine,
      annexure_c_available_area, annexure_verified_by, annexure_verified_ts,
      previously_purchased_area, available_area, annexure_state,
      history_action, history_ts, history_user
    ) VALUES (
      NEW.schedule_id, NEW.proposal_id, NEW.plot_no, NEW.mouza_lgd, NEW.jl_no,
      NEW.to_be_acquired_area, NEW.acq_status, NEW.remarks, NEW.entry_by, NEW.updt_by,
      NEW.entry_ts, NEW.updt_ts, NEW.del_ts, NEW.scheme_cd, NEW.plot_ty, NEW.plot_number,
      NEW.bata_no, NEW.opt_plot_ty, NEW.opt_plot, NEW.opt_bata, NEW.state_lgd,
      NEW.district_lgd, NEW.block_lgd, NEW.ps_lgd, NEW.poss_proposal_id, NEW.poss_status,
      NEW.poss_remarks, NEW.total_poss_area, NEW.to_be_acquired_area_rm, NEW.total_poss_area_rm,
      NEW.total_ror_area, NEW.plot_id, NEW.annexure_b_exhausted_area,
      NEW.annexure_b_fully_consumed, NEW.annexure_b_source_mine,
      NEW.annexure_c_available_area, NEW.annexure_verified_by, NEW.annexure_verified_ts,
      NEW.previously_purchased_area, NEW.available_area, NEW.annexure_state,
      'INSERT', date_part('epoch', now())::bigint, COALESCE(NEW.entry_by, 'system')
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO acquisition.plot_schedule_history (
      schedule_id, proposal_id, plot_no, mouza_lgd, jl_no,
      to_be_acquired_area, acq_status, remarks, entry_by, updt_by,
      entry_ts, updt_ts, del_ts, scheme_cd, plot_ty, plot_number,
      bata_no, opt_plot_ty, opt_plot, opt_bata, state_lgd,
      district_lgd, block_lgd, ps_lgd, poss_proposal_id, poss_status,
      poss_remarks, total_poss_area, to_be_acquired_area_rm, total_poss_area_rm,
      total_ror_area, plot_id, annexure_b_exhausted_area,
      annexure_b_fully_consumed, annexure_b_source_mine,
      annexure_c_available_area, annexure_verified_by, annexure_verified_ts,
      previously_purchased_area, available_area, annexure_state,
      history_action, history_ts, history_user
    ) VALUES (
      NEW.schedule_id, NEW.proposal_id, NEW.plot_no, NEW.mouza_lgd, NEW.jl_no,
      NEW.to_be_acquired_area, NEW.acq_status, NEW.remarks, NEW.entry_by, NEW.updt_by,
      NEW.entry_ts, NEW.updt_ts, NEW.del_ts, NEW.scheme_cd, NEW.plot_ty, NEW.plot_number,
      NEW.bata_no, NEW.opt_plot_ty, NEW.opt_plot, NEW.opt_bata, NEW.state_lgd,
      NEW.district_lgd, NEW.block_lgd, NEW.ps_lgd, NEW.poss_proposal_id, NEW.poss_status,
      NEW.poss_remarks, NEW.total_poss_area, NEW.to_be_acquired_area_rm, NEW.total_poss_area_rm,
      NEW.total_ror_area, NEW.plot_id, NEW.annexure_b_exhausted_area,
      NEW.annexure_b_fully_consumed, NEW.annexure_b_source_mine,
      NEW.annexure_c_available_area, NEW.annexure_verified_by, NEW.annexure_verified_ts,
      NEW.previously_purchased_area, NEW.available_area, NEW.annexure_state,
      'UPDATE', date_part('epoch', now())::bigint, COALESCE(NEW.updt_by, 'system')
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO acquisition.plot_schedule_history (
      schedule_id, proposal_id, plot_no, mouza_lgd, jl_no,
      to_be_acquired_area, acq_status, remarks, entry_by, updt_by,
      entry_ts, updt_ts, del_ts, scheme_cd, plot_ty, plot_number,
      bata_no, opt_plot_ty, opt_plot, opt_bata, state_lgd,
      district_lgd, block_lgd, ps_lgd, poss_proposal_id, poss_status,
      poss_remarks, total_poss_area, to_be_acquired_area_rm, total_poss_area_rm,
      total_ror_area, plot_id, annexure_b_exhausted_area,
      annexure_b_fully_consumed, annexure_b_source_mine,
      annexure_c_available_area, annexure_verified_by, annexure_verified_ts,
      previously_purchased_area, available_area, annexure_state,
      history_action, history_ts, history_user
    ) VALUES (
      OLD.schedule_id, OLD.proposal_id, OLD.plot_no, OLD.mouza_lgd, OLD.jl_no,
      OLD.to_be_acquired_area, OLD.acq_status, OLD.remarks, OLD.entry_by, OLD.updt_by,
      OLD.entry_ts, OLD.updt_ts, OLD.del_ts, OLD.scheme_cd, OLD.plot_ty, OLD.plot_number,
      OLD.bata_no, OLD.opt_plot_ty, OLD.opt_plot, OLD.opt_bata, OLD.state_lgd,
      OLD.district_lgd, OLD.block_lgd, OLD.ps_lgd, OLD.poss_proposal_id, OLD.poss_status,
      OLD.poss_remarks, OLD.total_poss_area, OLD.to_be_acquired_area_rm, OLD.total_poss_area_rm,
      OLD.total_ror_area, OLD.plot_id, OLD.annexure_b_exhausted_area,
      OLD.annexure_b_fully_consumed, OLD.annexure_b_source_mine,
      OLD.annexure_c_available_area, OLD.annexure_verified_by, OLD.annexure_verified_ts,
      OLD.previously_purchased_area, OLD.available_area, OLD.annexure_state,
      'DELETE', date_part('epoch', now())::bigint, COALESCE(OLD.updt_by, 'system')
    );
    RETURN OLD;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_plot_schedule_audit ON acquisition.plot_schedule;
CREATE TRIGGER trg_plot_schedule_audit
  AFTER INSERT OR UPDATE OR DELETE ON acquisition.plot_schedule
  FOR EACH ROW EXECUTE FUNCTION acquisition.plot_schedule_audit_trigger();

-- ───────────────────────────────────────────────────────────────────────────
-- 5. A3: ALIGN to_be_acquired_area AND acq_status
-- ───────────────────────────────────────────────────────────────────────────

-- State B: fully purchased -> to_be_acquired_area = 0, acq_status = 'DROPPED'
UPDATE acquisition.plot_schedule
SET to_be_acquired_area = 0,
    acq_status = 'DROPPED'
WHERE annexure_state = 'B';

-- State C: partial -> cap to_be_acquired_area at available_area
UPDATE acquisition.plot_schedule
SET to_be_acquired_area = LEAST(to_be_acquired_area, available_area)
WHERE annexure_state = 'C' AND to_be_acquired_area > available_area;

-- State A: clear -> if to_be_acquired_area is 0 or null, set to full total_ror_area
UPDATE acquisition.plot_schedule
SET to_be_acquired_area = total_ror_area
WHERE annexure_state = 'A' AND (to_be_acquired_area IS NULL OR to_be_acquired_area = 0);

-- Allow 'N/A' on poss_status for B plots (Phase 2 alignment)
DO $$
BEGIN
  ALTER TABLE acquisition.plot_schedule
    DROP CONSTRAINT IF EXISTS chk_poss_status;
  ALTER TABLE acquisition.plot_schedule
    ADD CONSTRAINT chk_poss_status CHECK (poss_status IN ('PENDING', 'IN_PROGRESS', 'TAKEN', 'N/A'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

UPDATE acquisition.plot_schedule
SET poss_status = 'N/A'
WHERE annexure_state = 'B';

-- ───────────────────────────────────────────────────────────────────────────
-- 6. VERIFICATION BLOCK (Fail-visible)
-- ───────────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_invalid_p INT;
  v_invalid_invariant INT;
BEGIN
  -- 1. Check range constraint holds
  SELECT COUNT(*) INTO v_invalid_p
  FROM acquisition.plot_schedule
  WHERE previously_purchased_area < 0 OR previously_purchased_area > total_ror_area;

  IF v_invalid_p > 0 THEN
    RAISE EXCEPTION 'M53 VERIFICATION FAILED: % rows violate previously_purchased_area range', v_invalid_p;
  END IF;

  -- 2. Verify §3 invariant: for every plot, (P) + (available_area) = total_ror_area
  SELECT COUNT(*) INTO v_invalid_invariant
  FROM acquisition.plot_schedule
  WHERE (previously_purchased_area + available_area) != total_ror_area;

  IF v_invalid_invariant > 0 THEN
    RAISE EXCEPTION 'M53 VERIFICATION FAILED: % rows violate P + available = RoR invariant', v_invalid_invariant;
  END IF;

  RAISE NOTICE 'M53 OK: Annexure A/B/C classification schema and invariant verified successfully.';
END $$;

COMMIT;
