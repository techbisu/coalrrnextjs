-- =========================================================================================
-- COALRR MIGRATION M108: RESETTLEMENT COLONY FOUNDATION & CANDIDATE PIPELINE
-- =========================================================================================
-- Migration File : db/migrations/M108_resettlement_colony_foundation.sql
-- Purpose        :
--   1. Add paf.paf_family.resettlement_option ('PLOT' | 'CASH_IN_LIEU' | 'UNDECIDED')
--   2. Create rnr.resettlement_candidate (BR-19 compliant PK/FKs, idempotent upsert indexes)
--   3. Fix rnr.plot_allotment defaults ('DRAFT' / 'PENDING'), deed & audit columns,
--      and convert uq_rnr_plot_allotment_paf + uq_colony_plot_allotment to partial unique
--      indexes so CANCELLED dockets do not block re-allotment
--   4. Fix rnr.colony status default ('PENDING_APPROVAL') + civic amenities & audit columns
--   5. Widen rnr.payroll_line chk_rnl_kind to allow HOUSE_CASH_IN_LIEU, SUBSISTENCE, CATTLE_SHED
--   6. Seed RNR_COLONY in master.app_modules and RNR_CMD_SANCTION / RNR_BOARD_APPROVAL in
--      public.milestone_definition (module_code = 'RNR_COLONY', entity_type = 'rnr_colony')
--
-- Execution Policy (AGENTS.md):
--   - DO NOT run via prisma migrate dev. Review and execute manually against PostgreSQL,
--     then run: npx prisma db pull && npx prisma generate
--   - Safe to re-run (transaction-wrapped and 100% idempotent).
-- =========================================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS paf;
CREATE SCHEMA IF NOT EXISTS rnr;
CREATE SCHEMA IF NOT EXISTS master;

-- -----------------------------------------------------------------------------------------
-- 1. PAF FAMILY RESETTLEMENT OPTION (paf.paf_family)
-- -----------------------------------------------------------------------------------------
ALTER TABLE paf.paf_family
  ADD COLUMN IF NOT EXISTS resettlement_option VARCHAR(20);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_paf_family_resettlement_option'
  ) THEN
    ALTER TABLE paf.paf_family
      ADD CONSTRAINT chk_paf_family_resettlement_option
      CHECK (
        resettlement_option IS NULL
        OR resettlement_option IN ('PLOT', 'CASH_IN_LIEU', 'UNDECIDED')
      );
  END IF;
END $$;

COMMENT ON COLUMN paf.paf_family.resettlement_option IS
  'Statutory housing/resettlement option chosen by displaced PAF: PLOT | CASH_IN_LIEU | UNDECIDED.';

-- -----------------------------------------------------------------------------------------
-- 2. RESETTLEMENT CANDIDATE PIPELINE TABLE (rnr.resettlement_candidate)
-- -----------------------------------------------------------------------------------------
-- Ensure existing rnr.payroll_line families have materialization marker rows so the
-- composite FK (payroll_id, paf_id) -> rnr.payroll_family_materialization(payroll_id, paf_id)
-- is satisfied for historical payrolls as well as PopulateRnrPayrollLinesUseCase runs.
INSERT INTO rnr.payroll_family_materialization (payroll_id, paf_id, materialized_at, materialized_by)
SELECT pl.payroll_id, pl.paf_id, COALESCE(MIN(pl.entry_ts), NOW()), 'M108_BACKFILL'
FROM rnr.payroll_line pl
WHERE pl.paf_id IS NOT NULL AND pl.paf_id <> ''
GROUP BY pl.payroll_id, pl.paf_id
ON CONFLICT (payroll_id, paf_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS rnr.resettlement_candidate (
  candidate_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paf_id       TEXT NOT NULL REFERENCES paf.paf_family(paf_id) ON DELETE RESTRICT,
  payroll_id   TEXT NOT NULL,
  proposal_id  UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE RESTRICT,
  proj_cd      VARCHAR(30) REFERENCES master.project(proj_cd) ON DELETE RESTRICT,
  award_no     VARCHAR(100),
  status       VARCHAR(30) NOT NULL DEFAULT 'ELIGIBLE',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by   VARCHAR(64),
  CONSTRAINT fk_resettlement_candidate_mat
    FOREIGN KEY (payroll_id, paf_id)
    REFERENCES rnr.payroll_family_materialization(payroll_id, paf_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_resettlement_candidate_status
    CHECK (status IN ('ELIGIBLE', 'DOCKET_DRAFTED', 'ALLOTTED', 'CANCELLED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_resettlement_candidate_payroll_paf
  ON rnr.resettlement_candidate (payroll_id, paf_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_resettlement_candidate_active_paf
  ON rnr.resettlement_candidate (paf_id)
  WHERE status <> 'CANCELLED';

CREATE INDEX IF NOT EXISTS idx_resettlement_candidate_proj_status
  ON rnr.resettlement_candidate (proj_cd, status);

CREATE INDEX IF NOT EXISTS idx_resettlement_candidate_payroll
  ON rnr.resettlement_candidate (payroll_id);

CREATE INDEX IF NOT EXISTS idx_resettlement_candidate_proposal
  ON rnr.resettlement_candidate (proposal_id);

COMMENT ON TABLE rnr.resettlement_candidate IS
  'Materialized queue of displaced PAFs opting for PLOT whose R&R Award has been published (RNR_AWARD_PUBLISHED). Source of truth for colony plot allotment eligibility.';

-- -----------------------------------------------------------------------------------------
-- 3. PLOT ALLOTMENT & COLONY PLOT FIXES (rnr.plot_allotment, rnr.colony_plot)
-- -----------------------------------------------------------------------------------------
ALTER TABLE rnr.plot_allotment
  ALTER COLUMN possession_status SET DEFAULT 'PENDING';

ALTER TABLE rnr.plot_allotment
  ALTER COLUMN status SET DEFAULT 'DRAFT';

ALTER TABLE rnr.plot_allotment
  ADD COLUMN IF NOT EXISTS deed_reg_no VARCHAR(100),
  ADD COLUMN IF NOT EXISTS deed_reg_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updt_by VARCHAR(64),
  ADD COLUMN IF NOT EXISTS updt_ts TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS remarks TEXT;

-- Replace blocking unique constraint/index so CANCELLED allotments do not block re-allotment
ALTER TABLE rnr.plot_allotment
  DROP CONSTRAINT IF EXISTS uq_rnr_plot_allotment_paf;
DROP INDEX IF EXISTS rnr.uq_rnr_plot_allotment_paf;

CREATE UNIQUE INDEX IF NOT EXISTS uq_rnr_plot_allotment_paf
  ON rnr.plot_allotment (paf_id)
  WHERE (paf_id IS NOT NULL AND status NOT IN ('CANCELLED', 'Cancelled'));

-- Replace blocking unique constraint/index on rnr.colony_plot so VACANT/CANCELLED rows do not block re-allotment
ALTER TABLE rnr.colony_plot
  DROP CONSTRAINT IF EXISTS uq_colony_plot_allotment;
DROP INDEX IF EXISTS rnr.uq_colony_plot_allotment;

CREATE UNIQUE INDEX IF NOT EXISTS uq_colony_plot_allotment
  ON rnr.colony_plot (allotted_paf_id)
  WHERE (allotted_paf_id IS NOT NULL AND status NOT IN ('CANCELLED', 'Cancelled', 'VACANT'));

-- -----------------------------------------------------------------------------------------
-- 4. COLONY MASTER FIXES (rnr.colony — Step 2 & Step 4 Prep)
-- -----------------------------------------------------------------------------------------
ALTER TABLE rnr.colony
  ALTER COLUMN status TYPE VARCHAR(40);

ALTER TABLE rnr.colony
  ALTER COLUMN status SET DEFAULT 'PENDING_APPROVAL';

ALTER TABLE rnr.colony
  ADD COLUMN IF NOT EXISTS updt_by VARCHAR(64),
  ADD COLUMN IF NOT EXISTS updt_ts TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS civic_amenities_certified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS civic_amenities_certified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS civic_amenities_certified_by VARCHAR(64);

-- -----------------------------------------------------------------------------------------
-- 5. R&R PAYROLL LINE KIND WIDENING (rnr.payroll_line.chk_rnl_kind)
-- -----------------------------------------------------------------------------------------
ALTER TABLE rnr.payroll_line
  DROP CONSTRAINT IF EXISTS chk_rnl_kind;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_rnl_kind'
  ) THEN
    ALTER TABLE rnr.payroll_line
      ADD CONSTRAINT chk_rnl_kind CHECK (
        line_kind IN (
          'ASSET',
          'SHIFTING',
          'VULNERABLE',
          'ANNUITY_CONVERSION',
          'HOUSE_CASH_IN_LIEU',
          'SUBSISTENCE',
          'CATTLE_SHED',
          'RESETTLEMENT_ALLOWANCE',
          'SC_ST_ADDITIONAL',
          'ARTISAN_TOOLKIT',
          'LIVELIHOOD_DISRUPTION',
          'CASH_IN_LIEU_EMPLOYMENT',
          'ST_SPECIAL_REHAB_LAND',
          'WIDOW_TOPUP',
          'CPI_ADJUSTMENT',
          'GRANT'
        )
      );
  END IF;
EXCEPTION
  WHEN check_violation THEN
    RAISE WARNING 'chk_rnl_kind check violation on existing data — constraint skipped';
END $$;

-- -----------------------------------------------------------------------------------------
-- 6. MODULE & MILESTONE SEEDS FOR RESETTLEMENT COLONY (RNR_COLONY)
-- -----------------------------------------------------------------------------------------
INSERT INTO master.app_modules (
  module_code,
  name,
  description,
  is_active,
  entry_by,
  updt_by
)
VALUES (
  'RNR_COLONY',
  'Resettlement Colony',
  'Resettlement colony planning, civic amenities certification, and displaced PAF plot allotment',
  TRUE,
  'M108',
  'M108'
)
ON CONFLICT (module_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_active = TRUE,
  updt_by = 'M108',
  updt_ts = NOW();

INSERT INTO public.milestone_definition (
  id,
  module_code,
  milestone_code,
  name,
  description,
  entity_type,
  metadata_schema,
  is_active,
  entry_by,
  updt_by,
  entry_ts,
  updt_ts
)
VALUES
  (
    gen_random_uuid(),
    'RNR_COLONY',
    'RNR_CMD_SANCTION',
    'CMD Administrative Sanction for Resettlement Colony',
    'Offline CMD Administrative Sanction Order approving resettlement colony layout, budget, and civic infrastructure',
    'rnr_colony',
    '{"category":"FINANCIAL","required_roles":["GM LRE","Land Officer LRE","Super Administrator"]}'::jsonb,
    TRUE,
    'M108',
    'M108',
    NOW(),
    EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  ),
  (
    gen_random_uuid(),
    'RNR_COLONY',
    'RNR_BOARD_APPROVAL',
    'Corporate Board Resolution for Resettlement Colony',
    'Offline Corporate Board of Directors approval resolution for resettlement colony establishment',
    'rnr_colony',
    '{"category":"FINANCIAL","required_roles":["GM LRE","Land Officer LRE","Super Administrator"]}'::jsonb,
    TRUE,
    'M108',
    'M108',
    NOW(),
    EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  )
ON CONFLICT (module_code, milestone_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  entity_type = EXCLUDED.entity_type,
  metadata_schema = EXCLUDED.metadata_schema,
  is_active = TRUE,
  updt_by = 'M108',
  updt_ts = EXTRACT(EPOCH FROM clock_timestamp())::BIGINT;

COMMIT;
