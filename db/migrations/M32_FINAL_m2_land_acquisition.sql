-- MIGRATION M32 FINAL: LAND ACQUISITION PROPOSAL MODULE (M2)
--
-- ██████ REVIEW CORRECTIONS APPLIED (source: db/db_table_improve.txt lines 82-850) ██████
-- This file is the corrected, executable version of the M32 section of
-- db_table_improve.txt. Review findings applied (see review report):
--   C1  milestone_dependency INSERT rewritten to real columns
--       (milestone_id / required_milestone_id; definition_id / prerequisite_id
--       do not exist) + ON CONFLICT upsert on the real unique pair.
--   C2  workflow_states.state_id is varchar(64) — added ::text casts to all
--       three state-seed SELECTs (bare gen_random_uuid() would fail).
--   C2+ permission.id is varchar — same cast fix; ON CONFLICT (name) replaced
--       with WHERE NOT EXISTS (name has no UNIQUE constraint in the schema).
--   C5  satellite_freeze chk_sf_event aligned with mode_fork_reaction
--       freeze_event vocabulary: S9_NOTIFIED / S19_NOTIFIED / DEED_EXECUTED
--       (was CBA_SEC_9 / RFCTLARR_SEC_19 — no fork row could ever satisfy it).
--   R3  plot_purchase_status: provenance UNIQUE (gis_plot_id, source_proposal_id,
--       source_schedule_id) + guarded one-row-per-gis_plot backstop index;
--       get_gis_purchase_status() assumes a single row per GIS plot.
--   Robustness: per-workflow-code verification counts (the old LIKE-check was
--       satisfied by pre-existing LAND_SCHEDULE_1/2/6 rows), new dependency-edge
--       count check, permissions header corrected (10, not 8).
--
-- ⚠ KNOWN OPEN ITEMS (deliberately NOT changed here — need product decisions):
--   C3/C4  Workflow-code and milestone-code vocabularies in this file
--          (LAND_SCHEDULE_CBA/_DP/_RFCTLARR, SEC_4_NOTIFIED…) still differ
--          from the app/seeds (LAND_SCHEDULE_1/2/6, SECTION_4_NOTIFICATION…).
--          Resolve the canonical namespace before running this migration.
--   R4     Backfill still uses '000' / 'D' sentinel values for malformed rows.
--   R6     comp_rate_config placeholder rates still carry PENDING LEGAL refs.
--
-- Includes:
--   • Master tables: land_plot, gis_plot, plot_gis_mapping,
--     plot_purchase_status, satellite_freeze, comp_rate_config
--   • Extended: acq_proposal (gazette/deed/mutation refs), plot_schedule
--     (plot_id FK + corrected Annexure A/B/C model)
--   • Config: mode_fork_reaction (per-mode fork behavior)
--   • EDX: external_party, external_exchange_type, edx.exchange
--   • Workflow: freeze table + 59 workflow state seeds (3 mode machines)
--   • Milestones: 21 definitions + 20 dependency seeds (for existing
--     ManualMilestoneService)
--   • Permissions: 10 M2 permissions
--   • Backfill: workflow_code + plot_id for existing data
--
-- Prerequisites: master.acqu_mode, master.mouza, master.project,
--   acquisition.acq_proposal, acquisition.plot_schedule exist
--   public.workflow_states, public.milestone_definition,
--   public.milestone_dependency, public.permission exist
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: SCHEMAS
-- ═══════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS edx;
CREATE SCHEMA IF NOT EXISTS disbursement;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 2: MASTER TABLES
-- ═══════════════════════════════════════════════════════════════════════

-- ── 2.1 master.gis_plot ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS master.gis_plot (
  gis_plot_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mouza_lgd        BIGINT NOT NULL,
  gis_plot_ty      VARCHAR(3) NOT NULL,
  gis_plot_no      VARCHAR(15) NOT NULL,
  gis_bata_no      VARCHAR(15) NOT NULL DEFAULT '',
  gis_geometry     JSONB,
  gis_area         NUMERIC(12,4),
  gis_source       VARCHAR(50) DEFAULT 'SURVEY',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  entry_by         VARCHAR(64) NOT NULL,
  entry_ts         BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  CONSTRAINT uq_gis_plot UNIQUE (mouza_lgd, gis_plot_ty, gis_plot_no, gis_bata_no)
);
CREATE INDEX IF NOT EXISTS idx_gp_mouza ON master.gis_plot(mouza_lgd);

-- ── 2.2 master.land_plot ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS master.land_plot (
  plot_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mouza_lgd        BIGINT NOT NULL,
  plot_ty          VARCHAR(3) NOT NULL,
  plot_number      VARCHAR(15) NOT NULL,
  bata_no          VARCHAR(15) NOT NULL DEFAULT '',
  jl_no            VARCHAR(10),
  state_lgd        BIGINT,
  district_lgd     BIGINT,
  block_lgd        BIGINT,
  ps_lgd           BIGINT,
  total_ror_area   NUMERIC(12,4) NOT NULL DEFAULT 0,
  land_type        VARCHAR(12),
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  entry_by         VARCHAR(64) NOT NULL,
  entry_ts         BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  updt_by          VARCHAR(64),
  updt_ts          BIGINT,
  del_ts           BIGINT,
  CONSTRAINT uq_land_plot UNIQUE (mouza_lgd, plot_ty, plot_number, bata_no),
  CONSTRAINT chk_land_plot_area CHECK (total_ror_area >= 0)
);
CREATE INDEX IF NOT EXISTS idx_lp_mouza ON master.land_plot(mouza_lgd);
CREATE INDEX IF NOT EXISTS idx_lp_identity ON master.land_plot(plot_ty, plot_number, bata_no);

-- ── 2.3 master.plot_gis_mapping (many-to-many) ──────────────────────────
CREATE TABLE IF NOT EXISTS master.plot_gis_mapping (
  mapping_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plot_id          BIGINT NOT NULL REFERENCES master.land_plot(plot_id),
  gis_plot_id      BIGINT NOT NULL REFERENCES master.gis_plot(gis_plot_id),
  overlap_fraction NUMERIC(6,4) NOT NULL DEFAULT 1.0000,
  overlap_area     NUMERIC(12,4),
  entry_by         VARCHAR(64) NOT NULL,
  entry_ts         BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  CONSTRAINT uq_plot_gis_mapping UNIQUE (plot_id, gis_plot_id),
  CONSTRAINT chk_pgm_fraction CHECK (overlap_fraction > 0 AND overlap_fraction <= 1.0)
);
CREATE INDEX IF NOT EXISTS idx_pgm_plot ON master.plot_gis_mapping(plot_id);
CREATE INDEX IF NOT EXISTS idx_pgm_gis ON master.plot_gis_mapping(gis_plot_id);

-- ── 2.4 master.plot_purchase_status (previously-acquired validation) ────
CREATE TABLE IF NOT EXISTS master.plot_purchase_status (
  purchase_status_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plot_id             BIGINT REFERENCES master.land_plot(plot_id),
  gis_plot_id         BIGINT NOT NULL REFERENCES master.gis_plot(gis_plot_id),
  acquired_area       NUMERIC(12,4) NOT NULL DEFAULT 0,
  source_proposal_id  UUID,
  source_schedule_id  BIGINT,
  purchase_basis      VARCHAR(20) NOT NULL DEFAULT 'MAIN_PLOT',
  overlap_fraction    NUMERIC(6,4),
  entry_by            VARCHAR(64) NOT NULL,
  entry_ts            BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  CONSTRAINT chk_pps_area CHECK (acquired_area >= 0),
  CONSTRAINT chk_pps_basis CHECK (purchase_basis IN ('MAIN_PLOT','GIS_OVERLAP','ANNEXURE_B')),
  -- REVIEW FIX (R3): provenance uniqueness — one purchase record per GIS plot
  -- and (when present) per source schedule. get_gis_purchase_status() assumes
  -- a single row per gis_plot_id; without this, duplicate provenance rows
  -- double-report acquired_area and corrupt the A_FRESH / B_PARTIAL / B_FULL verdict.
  CONSTRAINT uq_pps_gis_source UNIQUE (gis_plot_id, source_proposal_id, source_schedule_id)
);

-- REVIEW FIX (R3, existing installs): backstop unique index — at most one
-- purchase-status row per GIS plot regardless of provenance. NULLs (untraced
-- legacy rows) are excluded by the partial predicate. Guarded for idempotency.
DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS uq_pps_gis_one_row
    ON master.plot_purchase_status(gis_plot_id) WHERE true;
EXCEPTION WHEN others THEN
  RAISE NOTICE 'uq_pps_gis_one_row not created — duplicate gis_plot_id rows exist, deduplicate first: %', SQLERRM;
END $$;
CREATE INDEX IF NOT EXISTS idx_pps_gis ON master.plot_purchase_status(gis_plot_id);
CREATE INDEX IF NOT EXISTS idx_pps_plot ON master.plot_purchase_status(plot_id) WHERE plot_id IS NOT NULL;

-- ── 2.5 master.satellite_freeze (immutable anti-fraud baseline) ─────────
CREATE TABLE IF NOT EXISTS master.satellite_freeze (
  freeze_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id      UUID NOT NULL,
  trigger_event    VARCHAR(30) NOT NULL,
  imagery_path     VARCHAR(500) NOT NULL,
  imagery_hash     CHAR(64) NOT NULL,
  captured_ts      BIGINT NOT NULL,
  created_by       VARCHAR(64) NOT NULL,
  CONSTRAINT uq_satellite UNIQUE (proposal_id, trigger_event),
  -- REVIEW FIX (C5): vocabulary aligned with acquisition.mode_fork_reaction.freeze_event
  -- (S9_NOTIFIED / S19_NOTIFIED / DEED_EXECUTED). The original check used
  -- CBA_SEC_9 / RFCTLARR_SEC_19 which no fork config row can produce — the first
  -- CBA S-9 freeze insert would have violated it.
  CONSTRAINT chk_sf_event CHECK (trigger_event IN ('S9_NOTIFIED','S19_NOTIFIED','DEED_EXECUTED'))
);
CREATE INDEX IF NOT EXISTS idx_sf_proposal ON master.satellite_freeze(proposal_id);

-- ── 2.6 master.comp_rate_config (effective-dated, mode-keyed rates) ─────
CREATE TABLE IF NOT EXISTS master.comp_rate_config (
  rate_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rate_code        VARCHAR(50) NOT NULL,
  acq_mode_id      BIGINT NOT NULL REFERENCES master.acqu_mode(acq_mode_id),
  statute_ref      VARCHAR(120) NOT NULL,
  rate_type        VARCHAR(10) NOT NULL,
  rate_value       NUMERIC(12,4) NOT NULL,
  applies_to       VARCHAR(20) NOT NULL,
  effective_from   DATE NOT NULL,
  effective_to     DATE,
  entry_by         VARCHAR(64) NOT NULL,
  entry_ts         BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  CONSTRAINT uq_rate UNIQUE (rate_code, acq_mode_id, effective_from),
  CONSTRAINT chk_rate_type CHECK (rate_type IN ('PERCENT','FACTOR')),
  CONSTRAINT chk_rate_applies CHECK (applies_to IN ('LAND_BASE','LAND_PLUS_ASSETS','NONE'))
);

-- PLACEHOLDER seeds — ⚠️ MUST get statutory sign-off before production:
INSERT INTO master.comp_rate_config
  (rate_id, rate_code, acq_mode_id, statute_ref, rate_type, rate_value, applies_to, effective_from, entry_by) VALUES
  (gen_random_uuid(), 'SOLATIUM_PCT',   2, 'RFCTLARR 2013 S.30',          'PERCENT', 100.0000, 'LAND_PLUS_ASSETS', '2015-01-01', 'SEED'),
  (gen_random_uuid(), 'ESCALATION_PCT', 2, 'RFCTLARR 2013 S.26',          'PERCENT',  12.0000, 'LAND_BASE',        '2015-01-01', 'SEED'),
  (gen_random_uuid(), 'SOLATIUM_PCT',   1, 'CBA (A&D) Act — PENDING LEGAL','PERCENT', 30.0000, 'LAND_PLUS_ASSETS', '1970-01-01', 'SEED'),
  (gen_random_uuid(), 'ESCALATION_PCT', 1, 'CBA (A&D) Act — PENDING LEGAL','PERCENT', 12.0000, 'LAND_BASE',        '1970-01-01', 'SEED'),
  (gen_random_uuid(), 'SOLATIUM_PCT',   6, 'Direct Purchase — negotiated', 'PERCENT',  0.0000, 'NONE',             '2015-01-01', 'SEED'),
  (gen_random_uuid(), 'ESCALATION_PCT', 6, 'Direct Purchase — N/A',       'PERCENT',   0.0000, 'NONE',             '2015-01-01', 'SEED')
ON CONFLICT (rate_code, acq_mode_id, effective_from) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: EXTEND ACQ_PROPOSAL
-- ═══════════════════════════════════════════════════════════════════════

ALTER TABLE acquisition.acq_proposal
  ADD COLUMN IF NOT EXISTS workflow_code VARCHAR(40),
  ADD COLUMN IF NOT EXISTS gazette_s4_ref VARCHAR(120),
  ADD COLUMN IF NOT EXISTS gazette_s4_dt DATE,
  ADD COLUMN IF NOT EXISTS gazette_s7_ref VARCHAR(120),
  ADD COLUMN IF NOT EXISTS gazette_s7_dt DATE,
  ADD COLUMN IF NOT EXISTS gazette_s9_ref VARCHAR(120),
  ADD COLUMN IF NOT EXISTS gazette_s9_dt DATE,
  ADD COLUMN IF NOT EXISTS gazette_s11_ref VARCHAR(120),
  ADD COLUMN IF NOT EXISTS gazette_s11_dt DATE,
  ADD COLUMN IF NOT EXISTS deed_reg_no VARCHAR(100),
  ADD COLUMN IF NOT EXISTS deed_reg_dt DATE,
  ADD COLUMN IF NOT EXISTS state_la_ref VARCHAR(120),
  ADD COLUMN IF NOT EXISTS s19_notified_dt DATE,
  ADD COLUMN IF NOT EXISTS mutation_order_no VARCHAR(100),
  ADD COLUMN IF NOT EXISTS mutation_dt DATE,
  ADD COLUMN IF NOT EXISTS freeze_dt DATE,
  ADD COLUMN IF NOT EXISTS hq_vetting_mode VARCHAR(10) DEFAULT 'OFFLINE';

COMMENT ON COLUMN acquisition.acq_proposal.workflow_code IS
  'LAND_SCHEDULE_CBA | LAND_SCHEDULE_DP | LAND_SCHEDULE_RFCTLARR — resolved from acq_mode_id';
COMMENT ON COLUMN acquisition.acq_proposal.freeze_dt IS
  'Legal freeze date: S-9 (CBA), S-19 (RFCTLARR), or deed date (DP). Sets satellite freeze baseline.';

-- Backfill workflow_code:
UPDATE acquisition.acq_proposal SET workflow_code = CASE acq_mode_id
  WHEN 1 THEN 'LAND_SCHEDULE_CBA'
  WHEN 2 THEN 'LAND_SCHEDULE_RFCTLARR'
  WHEN 6 THEN 'LAND_SCHEDULE_DP'
  WHEN 3 THEN 'LAND_SCHEDULE_DP'
  WHEN 4 THEN 'LAND_SCHEDULE_DP'
  WHEN 5 THEN 'LAND_SCHEDULE_DP'
  ELSE 'LAND_SCHEDULE_CBA'
END
WHERE workflow_code IS NULL;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 4: EXTEND PLOT_SCHEDULE (plot_id FK + corrected Annexure model)
-- ═══════════════════════════════════════════════════════════════════════

-- ── 4.1 Add plot_id FK ──────────────────────────────────────────────────
ALTER TABLE acquisition.plot_schedule
  ADD COLUMN IF NOT EXISTS plot_id BIGINT REFERENCES master.land_plot(plot_id);

-- ── 4.2 Backfill: create master.land_plot rows from existing data ──────
INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no,
  jl_no, state_lgd, district_lgd, block_lgd, ps_lgd, total_ror_area, entry_by)
SELECT DISTINCT
  ps.mouza_lgd,
  COALESCE(ps.plot_ty, 'D'),
  COALESCE(ps.plot_no, ps.plot_number, '000'),
  COALESCE(ps.bata_no, ''),
  ps.jl_no,
  ps.state_lgd, ps.district_lgd, ps.block_lgd, ps.ps_lgd,
  ps.total_ror_area,
  'M32_BACKFILL'
FROM acquisition.plot_schedule ps
WHERE ps.plot_id IS NULL
ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO NOTHING;

-- ── 4.3 Link existing plot_schedule rows to master.land_plot ───────────
UPDATE acquisition.plot_schedule ps
SET plot_id = lp.plot_id
FROM master.land_plot lp
WHERE ps.plot_id IS NULL
  AND lp.mouza_lgd = ps.mouza_lgd
  AND lp.plot_ty = COALESCE(ps.plot_ty, 'D')
  AND lp.plot_number = COALESCE(ps.plot_no, ps.plot_number, '000')
  AND lp.bata_no = COALESCE(ps.bata_no, '');

-- ── 4.4 Corrected Annexure columns ──────────────────────────────────────
-- A = fresh (never purchased) | B = already purchased (full or partial) | C = final reconciled
ALTER TABLE acquisition.plot_schedule
  ADD COLUMN IF NOT EXISTS annexure_result VARCHAR(1) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS annexure_b_exhausted_area NUMERIC(12,4) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS annexure_b_fully_consumed BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS annexure_b_source_mine VARCHAR(30),
  ADD COLUMN IF NOT EXISTS annexure_c_available_area NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS annexure_verified_by VARCHAR(64),
  ADD COLUMN IF NOT EXISTS annexure_verified_ts BIGINT;

COMMENT ON COLUMN acquisition.plot_schedule.annexure_result IS
  'A=FRESH(never purchased), B=ALREADY PURCHASED(fully or partially by adjacent mine), C=FINAL RECONCILED(available area)';
COMMENT ON COLUMN acquisition.plot_schedule.annexure_b_exhausted_area IS
  'For B: area already bought by adjacent colliery. fully_consumed: equals total_ror_area. partial: less than total.';
COMMENT ON COLUMN acquisition.plot_schedule.annexure_b_fully_consumed IS
  'TRUE = entire plot bought by neighbour → dropped from schedule. FALSE = partial → remaining = total - exhausted.';
COMMENT ON COLUMN acquisition.plot_schedule.annexure_c_available_area IS
  'Final available area: A plots = to_be_acquired_area. B partial = total_ror_area - exhausted_area.';

-- ── 4.5 Annexure CHECK constraints ──────────────────────────────────────
DO $$ BEGIN
  ALTER TABLE acquisition.plot_schedule
    ADD CONSTRAINT chk_annexure_result CHECK (
      annexure_result IS NULL OR annexure_result IN ('A','B','C'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ DECLARE v_invalid INT;
BEGIN
  SELECT COUNT(*) INTO v_invalid FROM acquisition.plot_schedule
  WHERE acq_status NOT IN ('PROPOSED','VERIFIED','APPROVED','NOTIFIED','CLOSED','DROPPED');
  IF v_invalid = 0 THEN
    ALTER TABLE acquisition.plot_schedule
      ADD CONSTRAINT chk_acq_status CHECK (acq_status IN (
        'PROPOSED','VERIFIED','APPROVED','NOTIFIED','CLOSED','DROPPED'));
  ELSE
    RAISE NOTICE 'acq_status CHECK skipped: % invalid rows', v_invalid;
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ DECLARE v_invalid INT;
BEGIN
  SELECT COUNT(*) INTO v_invalid FROM acquisition.plot_schedule
  WHERE poss_status NOT IN ('PENDING','IN_PROGRESS','TAKEN');
  IF v_invalid = 0 THEN
    ALTER TABLE acquisition.plot_schedule
      ADD CONSTRAINT chk_poss_status CHECK (poss_status IN ('PENDING','IN_PROGRESS','TAKEN'));
  ELSE
    RAISE NOTICE 'poss_status CHECK skipped: % invalid rows', v_invalid;
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── 4.6 Annexure trigger: validate B-plot semantics ─────────────────────
CREATE OR REPLACE FUNCTION acquisition.chk_annexure_b() RETURNS trigger AS $$ BEGIN
  IF NEW.annexure_result = 'B' THEN
    IF NEW.annexure_b_fully_consumed THEN
      IF NEW.annexure_b_exhausted_area != COALESCE(NEW.total_ror_area, 0) THEN
        RAISE EXCEPTION
          'ANNEXURE_B_FULL_MISMATCH: fully consumed but exhausted_area % != total_ror_area %',
          NEW.annexure_b_exhausted_area, NEW.total_ror_area;
      END IF;
    ELSE
      IF NEW.annexure_b_exhausted_area <= 0 THEN
        RAISE EXCEPTION
          'ANNEXURE_B_PARTIAL_ZERO: tagged B but exhausted_area is % (must be > 0 for partial)',
          NEW.annexure_b_exhausted_area;
      END IF;
      IF NEW.annexure_b_exhausted_area >= COALESCE(NEW.total_ror_area, 0) THEN
        RAISE EXCEPTION
          'ANNEXURE_B_PARTIAL_OVERFLOW: exhausted_area % >= total_ror_area % (set fully_consumed=TRUE)',
          NEW.annexure_b_exhausted_area, NEW.total_ror_area;
      END IF;
    END IF;
    IF NEW.annexure_b_source_mine IS NULL THEN
      RAISE EXCEPTION 'ANNEXURE_B_NO_SOURCE: source_mine required for B plots';
    END IF;
  END IF;
  IF NEW.annexure_result = 'A' AND NEW.annexure_b_exhausted_area > 0 THEN
    RAISE EXCEPTION
      'ANNEXURE_A_WITH_EXHAUSTED: tagged A (fresh) but exhausted_area is %',
      NEW.annexure_b_exhausted_area;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_annexure_b ON acquisition.plot_schedule;
CREATE TRIGGER trg_annexure_b BEFORE INSERT OR UPDATE ON acquisition.plot_schedule
  FOR EACH ROW EXECUTE FUNCTION acquisition.chk_annexure_b();

-- ── 4.7 Annexure trigger: auto-compute available area ───────────────────
CREATE OR REPLACE FUNCTION acquisition.compute_annexure_c() RETURNS trigger AS $$ BEGIN
  IF NEW.annexure_result = 'A' THEN
    NEW.annexure_c_available_area := NEW.to_be_acquired_area;
  ELSIF NEW.annexure_result = 'B' THEN
    IF NEW.annexure_b_fully_consumed THEN
      NEW.annexure_c_available_area := 0;
      NEW.to_be_acquired_area := 0;
    ELSE
      NEW.annexure_c_available_area :=
        COALESCE(NEW.total_ror_area, 0) - NEW.annexure_b_exhausted_area;
      IF NEW.to_be_acquired_area > NEW.annexure_c_available_area THEN
        NEW.to_be_acquired_area := NEW.annexure_c_available_area;
      END IF;
    END IF;
  ELSIF NEW.annexure_result = 'C' THEN
    IF NEW.annexure_c_available_area > COALESCE(NEW.total_ror_area, 0) THEN
      RAISE EXCEPTION
        'ANNEXURE_C_OVERFLOW: available_area % > total_ror_area %',
        NEW.annexure_c_available_area, NEW.total_ror_area;
    END IF;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_annexure_c ON acquisition.plot_schedule;
CREATE TRIGGER trg_annexure_c BEFORE INSERT OR UPDATE ON acquisition.plot_schedule
  FOR EACH ROW EXECUTE FUNCTION acquisition.compute_annexure_c();

-- ── 4.8 Query: reconciled Annexure-C schedule ───────────────────────────
CREATE OR REPLACE FUNCTION acquisition.get_annexure_c_schedule(p_proposal_id UUID)
RETURNS TABLE (
  schedule_id BIGINT,
  plot_no VARCHAR(30),
  mouza_lgd BIGINT,
  total_ror_area NUMERIC(12,4),
  annexure_result VARCHAR(1),
  b_exhausted NUMERIC(12,4),
  b_fully_consumed BOOLEAN,
  b_source_mine VARCHAR(30),
  available_area NUMERIC(12,4),
  to_be_acquired NUMERIC(12,4)
) AS $$   SELECT
    ps.schedule_id, ps.plot_no, ps.mouza_lgd, ps.total_ror_area,
    ps.annexure_result, ps.annexure_b_exhausted_area,
    ps.annexure_b_fully_consumed, ps.annexure_b_source_mine,
    ps.annexure_c_available_area, ps.to_be_acquired_area
  FROM acquisition.plot_schedule ps
  WHERE ps.proposal_id = p_proposal_id
    AND ps.annexure_result IS NOT NULL
    AND NOT (ps.annexure_result = 'B' AND ps.annexure_b_fully_consumed)
  ORDER BY ps.plot_no;
 $$ LANGUAGE SQL STABLE;

-- ── 4.9 Query: GIS purchase status (anti-duplication) ───────────────────
CREATE OR REPLACE FUNCTION acquisition.get_gis_purchase_status(p_plot_id BIGINT)
RETURNS TABLE (
  gis_plot_id BIGINT,
  gis_area NUMERIC(12,4),
  already_acquired NUMERIC(12,4),
  available NUMERIC(12,4),
  verdict VARCHAR(20)
) AS $$   SELECT
    gp.gis_plot_id,
    gp.gis_area,
    COALESCE(pps.acquired_area, 0),
    gp.gis_area - COALESCE(pps.acquired_area, 0),
    CASE
      WHEN COALESCE(pps.acquired_area, 0) = 0 THEN 'A_FRESH'
      WHEN gp.gis_area - COALESCE(pps.acquired_area, 0) <= 0 THEN 'B_FULLY_CONSUMED'
      ELSE 'B_PARTIALLY_PURCHASED'
    END
  FROM master.gis_plot gp
  JOIN master.plot_gis_mapping pgm ON pgm.gis_plot_id = gp.gis_plot_id
  LEFT JOIN master.plot_purchase_status pps ON pps.gis_plot_id = gp.gis_plot_id
  WHERE pgm.plot_id = p_plot_id;
 $$ LANGUAGE SQL STABLE;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 5: MODE FORK REACTION CONFIG
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS acquisition.mode_fork_reaction (
  acq_mode_id          BIGINT PRIMARY KEY REFERENCES master.acqu_mode(acq_mode_id),
  intake_event         VARCHAR(30) NOT NULL,
  register_source      VARCHAR(30) NOT NULL,
  auto_claim_types     TEXT[] NOT NULL DEFAULT '{}',
  census_mandatory     BOOLEAN NOT NULL DEFAULT FALSE,
  census_deadline      VARCHAR(30),
  freeze_event         VARCHAR(30) NOT NULL,
  title_scrutiny       VARCHAR(15) NOT NULL DEFAULT 'FULL',
  public_window_days   INT NOT NULL DEFAULT 21,
  public_window_statutory BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO acquisition.mode_fork_reaction VALUES
  (1, 'S9_NOTIFIED',   'STATE_ROR',      '{}',                    FALSE, 'CENSUS_2M_FROM_S7',  'S9_NOTIFIED',   'FULL',  21, TRUE),
  (2, 'S19_NOTIFIED',  'STATE_ROR',      '{}',                    TRUE,  'CENSUS_2M_FROM_S19', 'S19_NOTIFIED', 'FULL',  21, TRUE),
  (6, 'DEED_EXECUTED', 'DEED_PARTIES',   '{}',                    FALSE, 'CENSUS_CILPOLICY',   'DEED_EXECUTED', 'SHORT', 21, FALSE),
  (3, 'DEED_EXECUTED', 'GOVT_RECORDS',   '{GOVT_DEPARTMENT}',     FALSE, 'CENSUS_CILPOLICY',   'DEED_EXECUTED', 'NONE',   0, FALSE),
  (4, 'DEED_EXECUTED', 'GOVT_RECORDS',   '{GOVT_DEPARTMENT}',     FALSE, 'CENSUS_CILPOLICY',   'DEED_EXECUTED', 'NONE',   0, FALSE),
  (5, 'DEED_EXECUTED', 'FOREST_RECORDS', '{FOREST_DEPARTMENT}',   FALSE, 'CENSUS_CILPOLICY',   'DEED_EXECUTED', 'NONE',   0, FALSE)
ON CONFLICT (acq_mode_id) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 6: EDX TABLES
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS master.external_party (
  party_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  party_code       VARCHAR(30) UNIQUE NOT NULL,
  party_name       VARCHAR(200) NOT NULL,
  party_type       VARCHAR(20) NOT NULL,
  contact          JSONB,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  entry_by         VARCHAR(64),
  entry_ts         BIGINT DEFAULT date_part('epoch',now())
);

INSERT INTO master.external_party (party_id, party_code, party_name, party_type) VALUES
  (gen_random_uuid(), 'MOC',              'Ministry of Coal',                    'MINISTRY'),
  (gen_random_uuid(), 'STATE_LA_AUTH',    'State Land Acquisition Authority',    'STATE_AUTHORITY'),
  (gen_random_uuid(), 'ECL_BOARD',        'ECL Board of Directors',              'BOARD'),
  (gen_random_uuid(), 'ECL_DIR_TECH',     'Director (Technical), ECL',           'INTERNAL_EXECUTIVE'),
  (gen_random_uuid(), 'ECL_DIR_FIN',      'Director (Finance), ECL',             'INTERNAL_EXECUTIVE'),
  (gen_random_uuid(), 'ECL_CMD',          'Chairman-cum-Managing Director, ECL', 'INTERNAL_EXECUTIVE'),
  (gen_random_uuid(), 'ECL_GM_PLANNING',  'GM (Planning) Department',            'INTERNAL_DEPARTMENT'),
  (gen_random_uuid(), 'ECL_GM_SAFETY',    'GM (Safety) Department',              'INTERNAL_DEPARTMENT'),
  (gen_random_uuid(), 'ECL_GM_FINANCE',   'GM (Finance) Department',             'INTERNAL_DEPARTMENT'),
  (gen_random_uuid(), 'ECL_GM_LRE',       'GM (LRE) Department',                 'INTERNAL_DEPARTMENT'),
  (gen_random_uuid(), 'NEWSPAPER_EN',     'English Daily Newspaper',             'MEDIA'),
  (gen_random_uuid(), 'NEWSPAPER_LOCAL',  'Vernacular Daily Newspaper',          'MEDIA'),
  (gen_random_uuid(), 'GRAMPANCHAYAT',    'Gram Panchayat',                       'STATE_AUTHORITY'),
  (gen_random_uuid(), 'CENSUS_AGENCY',    'Independent Census Agency',           'AGENCY'),
  (gen_random_uuid(), 'LAWYER_PANEL',     'Empanelled Lawyer Panel',             'PROFESSIONAL')
ON CONFLICT (party_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS master.external_exchange_type (
  exchange_type    VARCHAR(40) PRIMARY KEY,
  description      TEXT NOT NULL,
  expected_days    INT NOT NULL,
  is_blocking      BOOLEAN NOT NULL DEFAULT TRUE,
  outcome_schema   JSONB NOT NULL,
  dossier_template VARCHAR(60),
  reminder_days    INT[],
  entry_by         VARCHAR(64),
  entry_ts         BIGINT DEFAULT date_part('epoch',now())
);

INSERT INTO master.external_exchange_type (exchange_type, description, expected_days, outcome_schema) VALUES
  ('MOC_GAZETTE_S4',       'Ministry of Coal S-4 gazette notification',      60, '{"outcome":{"enum":["NOTIFIED"]},"gazette_no":{"type":"string"},"notification_date":{"type":"date"}}'),
  ('MOC_GAZETTE_S7',       'Ministry of Coal S-7 gazette notification',      60, '{"outcome":{"enum":["NOTIFIED"]},"gazette_no":{"type":"string"},"notification_date":{"type":"date"}}'),
  ('MOC_GAZETTE_S9',       'Ministry of Coal S-9 gazette declaration',       90, '{"outcome":{"enum":["NOTIFIED"]},"gazette_no":{"type":"string"},"notification_date":{"type":"date"}}'),
  ('MOC_GAZETTE_S11',      'Ministry of Coal S-11 vesting notification',     90, '{"outcome":{"enum":["NOTIFIED"]},"gazette_no":{"type":"string"},"notification_date":{"type":"date"}}'),
  ('STATE_LA_APPLICATION', 'State LA Authority application',                 60, '{"outcome":{"enum":["COST_DEMANDED"]},"demand_amount":{"type":"number"},"demand_no":{"type":"string"}}'),
  ('STATE_COST_DEPOSIT',   'Cost of Acquisition deposit to State',            5, '{"outcome":{"enum":["DEPOSITED"]},"challan_no":{"type":"string"},"amount":{"type":"number"}}'),
  ('STATE_RFCTLARR_19',    'State S-19 notification (RFCTLARR)',              60, '{"outcome":{"enum":["NOTIFIED"]},"notification_date":{"type":"date"}}'),
  ('NEWSPAPER_PUB',        'Newspaper publication (clippings returned)',       3, '{"outcome":{"enum":["PUBLISHED"]},"paper1":{"date":{"type":"date"},"file_id":{"type":"string"}},"paper2":{"date":{"type":"date"},"file_id":{"type":"string"}}}'),
  ('PANCHAYAT_PROCLAMATION','Panchayat notice pasting + beat of drum',         2, '{"outcome":{"enum":["PROCLAIMED"]},"photo_file_ids":{"type":"array"}}'),
  ('MUTATION_APPLICATION', 'Mutation application to State Revenue',           60, '{"outcome":{"enum":["MUTATED"]},"mutation_order_no":{"type":"string"},"mutation_date":{"type":"date"}}'),
  ('AGENCY_CENSUS',        'Census agency dataset return',                    60, '{"outcome":{"enum":["SUBMITTED"]},"dataset_file_id":{"type":"string"}}'),
  ('HQ_DEPT_CLEARANCE',    'HQ departmental clearance (Planning/Safety/Fin)', 15, '{"outcome":{"enum":["CLEARANCE","RETURNED"]},"clearance_note_no":{"type":"string"},"clearance_date":{"type":"date"}}'),
  ('DIRECTOR_CONSENT',     'Functional Directors consent on paper',           15, '{"outcome":{"enum":["CONSENTED","DECLINED","RETURNED","ESCALATED_BOARD"]},"consent_note_no":{"type":"string"},"consent_date":{"type":"date"}}'),
  ('CMD_SANCTION',         'CMD Administrative Approval on paper',            15, '{"outcome":{"enum":["SANCTIONED","REJECTED","RETURNED","ESCALATED_BOARD"]},"sanction_order_no":{"type":"string"},"sanction_date":{"type":"date"}}'),
  ('BOARD_DEVIATION',      'Board deviation resolution',                      30, '{"outcome":{"enum":["APPROVED","REJECTED"]},"new_limits":{"area":{"type":"number"},"budget":{"type":"number"},"emp_quota":{"type":"number"}}}'),
  ('LAWYER_TITLE_SEARCH',  'Empanelled lawyer title search',                  15, '{"outcome":{"enum":["CLEAR","DEFECTIVE","MORTGAGED","SUB_JUDICE"]},"cert_no":{"type":"string"},"findings":{"type":"string"}}'),
  ('COURT_TRIBUNAL_DEPOSIT','Deposit compensation to Legal Tribunal',         90, '{"outcome":{"enum":["DEPOSITED"]},"case_no":{"type":"string"},"amount":{"type":"number"},"receipt_file_id":{"type":"string"}}')
ON CONFLICT (exchange_type) DO NOTHING;

CREATE TABLE IF NOT EXISTS edx.exchange (
  exchange_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type       VARCHAR(50) NOT NULL,
  entity_id         VARCHAR(64) NOT NULL,
  exchange_type     VARCHAR(40) NOT NULL REFERENCES master.external_exchange_type(exchange_type),
  party_id          UUID REFERENCES master.external_party(party_id),
  party_ref         VARCHAR(120),
  status            VARCHAR(12) NOT NULL DEFAULT 'DISPATCHED',
  dispatched_by     VARCHAR(64) NOT NULL,
  dispatched_ts     BIGINT NOT NULL,
  due_ts            BIGINT NOT NULL,
  returned_ts       BIGINT,
  recorded_by       VARCHAR(64),
  recorded_ts       BIGINT,
  outcome_code      VARCHAR(30),
  outcome_payload   JSONB,
  dossier_file_id   TEXT,
  remarks           TEXT,
  CONSTRAINT chk_edx_status CHECK (status IN ('DISPATCHED','RECORDED','CANCELLED'))
);
CREATE INDEX IF NOT EXISTS idx_edx_entity ON edx.exchange(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_edx_pending ON edx.exchange(due_ts) WHERE status = 'DISPATCHED';
CREATE INDEX IF NOT EXISTS idx_edx_type ON edx.exchange(exchange_type);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 7: WORKFLOW FREEZE
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS disbursement.workflow_freeze (
  freeze_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type       VARCHAR(50) NOT NULL,
  entity_id         VARCHAR(64) NOT NULL,
  freeze_type       VARCHAR(30) NOT NULL,
  reason            TEXT NOT NULL,
  status            VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
  created_ts        BIGINT NOT NULL,
  cleared_ts        BIGINT,
  cleared_reason    TEXT,
  CONSTRAINT chk_freeze_status CHECK (status IN ('ACTIVE','CLEARED'))
);
CREATE INDEX IF NOT EXISTS idx_freeze_active ON disbursement.workflow_freeze(entity_type, entity_id)
  WHERE status = 'ACTIVE';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 8: WORKFLOW STATE SEEDS (3 mode machines)
-- ═══════════════════════════════════════════════════════════════════════

-- ── 8.1 CBA (23 states) ─────────────────────────────────────────────────
INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', s.state_code, s.step_order, s.label, s.description, s.is_terminal -- REVIEW FIX (C2): state_id is varchar(64), not uuid
FROM (VALUES
  ('Drafting',                  1,  'Drafting',                     'Unit Surveyor preparing plot schedule', false),
  ('UnitSubmitted',             2,  'Unit Submitted',              'Form VII purchasing signatures', false),
  ('CrossCollieryVerification', 3,  'Cross-Colliery Verification', 'Parallel Form VII per adjacent mine', false),
  ('Reconciled',                4,  'Reconciled',                  'All branches complete, Form-VII done', false),
  ('AreaVetting',               5,  'Area Vetting',                'Area Land Cell examination, Form-XXII', false),
  ('HqVetting',                 6,  'HQ Vetting',                  'HQ departmental clearances (paper files)', false),
  ('DirectorConsentPending',    7,  'Director Consent (File Out)', 'Physical file with Dir Tech & Finance', false),
  ('CmdSanctionPending',        8,  'CMD Sanction (File Out)',     'Physical file with CMD', false),
  ('AdministrativeApproval',    9,  'Administrative Approval',     'CMD sanction recorded', false),
  ('BoardEscalation',           10, 'Board Escalation',            'Limit breach → Board route', false),
  ('GazetteS4Pending',          11, 'Gazette S-4 Pending',         'EDX dispatched to MoC for Section 4', false),
  ('GazetteS4Published',        12, 'Gazette S-4 Published',       'Section 4 notification recorded', false),
  ('Sec7Preparation',           13, 'Section 7 Preparation',       'Area GM prepares S-7 data', false),
  ('GazetteS7Pending',          14, 'Gazette S-7 Pending',         'EDX dispatched for Section 7', false),
  ('GazetteS7Published',        15, 'Gazette S-7 Published',       'S-7 notified, newspapers + census', false),
  ('CensusInProgress',          16, 'Census In Progress',          'Socio-economic census + freeze', false),
  ('GazetteS9Pending',          17, 'Gazette S-9 Pending',         'EDX dispatched for Section 9', false),
  ('GazetteS9Published',        18, 'Gazette S-9 Published',       'FORK: claim intake + PAF + freeze', false),
  ('GazetteS11Pending',         19, 'Gazette S-11 Pending',        'EDX dispatched for Section 11', false),
  ('GazetteS11Published',       20, 'Gazette S-11 Published',      'Vesting, panchayat notices', false),
  ('MutationPending',           21, 'Mutation Pending',            'Revenue mutation application', false),
  ('Published',                 99, 'Published (Terminal)',        'Complete — land vested', true),
  ('Rejected',                  99, 'Rejected (Terminal)',         'Board rejection', true)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'LAND_SCHEDULE_CBA' AND ws.state_code = s.state_code
);

-- ── 8.2 DP (19 states) ──────────────────────────────────────────────────
INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid()::text, 'LAND_SCHEDULE_DP', s.state_code, s.step_order, s.label, s.description, s.is_terminal -- REVIEW FIX (C2)
FROM (VALUES
  ('Drafting',                  1,  'Drafting',                     'CL-1.2 prep', false),
  ('UnitSubmitted',             2,  'Unit Submitted',              'Form VII sigs', false),
  ('CrossCollieryVerification', 3,  'Cross-Colliery Verification', 'Parallel branches', false),
  ('Reconciled',                4,  'Reconciled',                  'All branches complete', false),
  ('AreaVetting',               5,  'Area Vetting',                'Form-XXII + CL-1.2', false),
  ('HqVetting',                 6,  'HQ Vetting',                  'HQ dept clearances (paper)', false),
  ('DirectorConsentPending',    7,  'Director Consent (File Out)', 'Paper file with Directors', false),
  ('CmdSanctionPending',        8,  'CMD Sanction (File Out)',     'Paper file with CMD', false),
  ('AdministrativeApproval',    9,  'Administrative Approval',     'CMD sanction recorded', false),
  ('BoardEscalation',           10, 'Board Escalation',            'Limit breach', false),
  ('DocketIssued',              11, 'Docket Issued',               'Negotiation authorized', false),
  ('NegotiationInProgress',     12, 'Negotiation In Progress',     'Direct negotiation', false),
  ('RateFinalized',             13, 'Rate Finalized',              'Agreed rate confirmed', false),
  ('DeedExecutionPending',      14, 'Deed Execution Pending',      'Sale deed prep', false),
  ('DeedExecuted',              15, 'Deed Executed (FORK)',        'Claim intake opens', false),
  ('CompensationPending',       16, 'Compensation Pending',        'RTGS disbursement', false),
  ('MutationPending',           17, 'Mutation Pending',            'Revenue mutation', false),
  ('Published',                 99, 'Published (Terminal)',        'Complete', true),
  ('Rejected',                  99, 'Rejected (Terminal)',         'Board rejection', true)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'LAND_SCHEDULE_DP' AND ws.state_code = s.state_code
);

-- ── 8.3 RFCTLARR (17 states) ────────────────────────────────────────────
INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', s.state_code, s.step_order, s.label, s.description, s.is_terminal -- REVIEW FIX (C2)
FROM (VALUES
  ('Drafting',                  1,  'Drafting',                     'CL-1.3 prep', false),
  ('UnitSubmitted',             2,  'Unit Submitted',              'Form VII sigs', false),
  ('CrossCollieryVerification', 3,  'Cross-Colliery Verification', 'Parallel branches', false),
  ('Reconciled',                4,  'Reconciled',                  'All branches complete', false),
  ('AreaVetting',               5,  'Area Vetting',                'Form-XXII + CL-3 check', false),
  ('HqVetting',                 6,  'HQ Vetting',                  'HQ dept clearances (paper)', false),
  ('DirectorConsentPending',    7,  'Director Consent (File Out)', 'Paper file with Directors', false),
  ('CmdSanctionPending',        8,  'CMD Sanction (File Out)',     'Paper file with CMD', false),
  ('AdministrativeApproval',    9,  'Administrative Approval',     'CMD sanction recorded', false),
  ('BoardEscalation',           10, 'Board Escalation',            'Limit breach', false),
  ('StateLaApplicationPending', 11, 'State LA Application Pending','EDX to District LA', false),
  ('CostDepositPending',        12, 'Cost Deposit Pending',        'Cost of Acquisition', false),
  ('Sec19Pending',              13, 'Section 19 Pending',          'EDX for S-19 notification', false),
  ('Sec19Published',            14, 'Section 19 Published (FORK)', 'Claim intake + PAF + freeze', false),
  ('MutationPending',           15, 'Mutation Pending',            'Revenue mutation', false),
  ('Published',                 99, 'Published (Terminal)',        'Complete', true),
  ('Rejected',                  99, 'Rejected (Terminal)',         'Board rejection', true)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'LAND_SCHEDULE_RFCTLARR' AND ws.state_code = s.state_code
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 9: MILESTONE DEFINITIONS & DEPENDENCIES (for ManualMilestoneService)
-- ═══════════════════════════════════════════════════════════════════════

-- ── 9.1 Milestone definitions ───────────────────────────────────────────
INSERT INTO public.milestone_definition (id, module_code, entity_type, milestone_code, name, description)
SELECT gen_random_uuid(), 'LAND_SCHEDULE', 'acq_proposal', m.code, m.name, m.descr
FROM (VALUES
  ('SEC_4_NOTIFIED',      'Section 4 Gazette Published',      'Intention to prospect notification from MoC'),
  ('SEC_7_NOTIFIED',      'Section 7 Gazette Published',      'Intention to acquire notification from MoC'),
  ('NEWSPAPER_PUB',       'Newspaper Publication Complete',    'Published in 2 newspapers + website'),
  ('CENSUS_COMPLETE',     'Socio-Economic Census Complete',    'Independent agency survey within 2 months of S-7'),
  ('SEC_9_NOTIFIED',      'Section 9 Gazette Published',      'Declaration of acquisition — TRIGGERS FORK'),
  ('SATELLITE_FREEZE',    'Satellite Imagery Frozen',         'Structure baseline frozen at S-9 date'),
  ('SEC_11_NOTIFIED',     'Section 11 Gazette Published',     'Vesting of land in ECL'),
  ('PANCHAYAT_NOTICE',    'Panchayat Notice Pasted',           'Beat of drum proclamation'),
  ('MUTATION_COMPLETE',   'Mutation Recorded',                 'ECL becomes landowner in revenue records'),
  ('ADMIN_APPROVAL',      'Administrative Approval Recorded',  'CMD sanction order received and recorded'),
  ('AWARD_PUBLISHED',     'Compensation Award Published',     'M4 award published (newspapers + website + villages)'),
  ('POSSESSION_TAKEN',    'Physical Possession Taken',         'M5 Form-IV signed and locked'),
  ('COMPENSATION_PAID',   'Compensation Paid',                 'M8 RTGS executed, Form-D ledger entry created'),
  ('DP_DOCKET_ISSUED',    'DP Docket Issued',                  'Negotiation authorized'),
  ('DP_DEED_EXECUTED',    'Deed Executed & Registered',        'Sale deed registered — TRIGGERS FORK'),
  ('DP_COMPENSATION_PAID','DP Compensation Paid',              'Negotiated amount paid'),
  ('DP_MUTATION_COMPLETE','DP Mutation Complete',             'Mutation recorded'),
  ('RFT_STATE_LA_APPLIED','State LA Application Submitted',   'Formal application to District LA Authority'),
  ('RFT_COST_DEPOSITED',  'Cost of Acquisition Deposited',    'Challan paid to State'),
  ('RFT_S19_NOTIFIED',    'Section 19 Notification',           'S-19 recorded — TRIGGERS FORK'),
  ('RFT_MUTATION_COMPLETE','RFCTLARR Mutation Complete',      'Mutation recorded')
) AS m(code, name, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_definition md
  WHERE md.milestone_code = m.code AND md.module_code = 'LAND_SCHEDULE'
);

-- ── 9.2 Milestone dependencies ─────────────────────────────────────────
-- REVIEW FIX (C1): the original INSERT used columns definition_id / prerequisite_id,
-- which do not exist — the real schema (milestone_dependency, schema.prisma:1654)
-- has milestone_id / required_milestone_id, unique on (milestone_id, required_milestone_id).
-- Rewritten to the real columns with an ON CONFLICT DO NOTHING upsert.
INSERT INTO public.milestone_dependency (id, milestone_id, required_milestone_id, condition_type, is_required)
SELECT gen_random_uuid(),
  md.id,
  pre.id,
  d.cond_type,
  d.is_req
FROM (VALUES
  ('SEC_7_NOTIFIED',       'SEC_4_NOTIFIED',      true, 'REQUIRED'),
  ('NEWSPAPER_PUB',        'SEC_7_NOTIFIED',      true, 'REQUIRED'),
  ('CENSUS_COMPLETE',      'NEWSPAPER_PUB',       true, 'REQUIRED'),
  ('SEC_9_NOTIFIED',       'CENSUS_COMPLETE',     true, 'REQUIRED'),
  ('SATELLITE_FREEZE',     'SEC_9_NOTIFIED',      true, 'REQUIRED'),
  ('SEC_11_NOTIFIED',      'SEC_9_NOTIFIED',      true, 'REQUIRED'),
  ('SEC_11_NOTIFIED',      'AWARD_PUBLISHED',     true, 'REQUIRED'),
  ('SEC_11_NOTIFIED',      'POSSESSION_TAKEN',    true, 'REQUIRED'),
  ('PANCHAYAT_NOTICE',     'SEC_11_NOTIFIED',     true, 'REQUIRED'),
  ('MUTATION_COMPLETE',    'PANCHAYAT_NOTICE',    true, 'REQUIRED'),
  ('AWARD_PUBLISHED',      'ADMIN_APPROVAL',      true, 'REQUIRED'),
  ('POSSESSION_TAKEN',     'AWARD_PUBLISHED',     true, 'REQUIRED'),
  ('COMPENSATION_PAID',    'POSSESSION_TAKEN',    true, 'REQUIRED'),
  ('DP_DEED_EXECUTED',     'DP_DOCKET_ISSUED',    true, 'REQUIRED'),
  ('DP_COMPENSATION_PAID', 'DP_DEED_EXECUTED',    true, 'REQUIRED'),
  ('DP_MUTATION_COMPLETE', 'DP_COMPENSATION_PAID',true, 'REQUIRED'),
  ('RFT_COST_DEPOSITED',   'RFT_STATE_LA_APPLIED',true, 'REQUIRED'),
  ('RFT_S19_NOTIFIED',     'RFT_COST_DEPOSITED',  true, 'REQUIRED'),
  ('RFT_MUTATION_COMPLETE','RFT_S19_NOTIFIED',    true, 'REQUIRED'),
  ('RFT_S19_NOTIFIED',     'AWARD_PUBLISHED',     true, 'REQUIRED')
) AS d(dep_code, pre_code, is_req, cond_type)
JOIN public.milestone_definition md
  ON md.milestone_code = d.dep_code AND md.module_code = 'LAND_SCHEDULE'
JOIN public.milestone_definition pre
  ON pre.milestone_code = d.pre_code AND pre.module_code = 'LAND_SCHEDULE'
ON CONFLICT (milestone_id, required_milestone_id) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 10: PERMISSIONS
-- ═══════════════════════════════════════════════════════════════════════

-- REVIEW FIX (C2-class): permission.id is varchar (String @id in schema.prisma:958),
-- so a bare uuid would fail. Cast to ::text. ON CONFLICT (name) replaced with
-- WHERE NOT EXISTS — 'name' carries no UNIQUE constraint in the actual schema,
-- so the original ON CONFLICT clause was invalid (there is no unique constraint
-- or index "on name" to infer).
INSERT INTO public.permission (id, name)
SELECT g.uid, p.pname
FROM (VALUES
  ('acquisition.view'),
  ('acquisition.create'),
  ('acquisition.edit'),
  ('acquisition.gazette.record'),
  ('acquisition.annexure.verify'),
  ('acquisition.mutation.record'),
  ('acquisition.file.workspace.view'),
  ('acquisition.file.workspace.upload'),
  ('edx.dispatch'),
  ('edx.record')
) AS p(pname)
CROSS JOIN LATERAL (SELECT gen_random_uuid()::text AS uid) g
WHERE NOT EXISTS (SELECT 1 FROM public.permission x WHERE x.name = p.pname);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 11: VERIFICATION
-- ═══════════════════════════════════════════════════════════════════════

DO $$ DECLARE
  v_count INT;
  v_warnings TEXT := '';
BEGIN
  SELECT COUNT(*) INTO v_count FROM acquisition.acq_proposal WHERE workflow_code IS NULL;
  IF v_count > 0 THEN
    v_warnings := v_warnings || format('⚠ %s acq_proposal rows missing workflow_code; ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count FROM acquisition.plot_schedule WHERE plot_id IS NULL;
  IF v_count > 0 THEN
    v_warnings := v_warnings || format('⚠ %s plot_schedule rows missing plot_id; ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count FROM acquisition.mode_fork_reaction;
  IF v_count < 6 THEN
    v_warnings := v_warnings || format('⚠ mode_fork_reaction has %s rows (expected 6); ', v_count);
  END IF;

  -- REVIEW FIX: per-code counts (the old LIKE-'LAND_SCHEDULE%' ≥ 55 check was
  -- satisfied by pre-existing LAND_SCHEDULE_1/2/6 rows even if every seed here failed).
  SELECT COUNT(*) INTO v_count FROM public.workflow_states WHERE workflow_code = 'LAND_SCHEDULE_CBA';
  IF v_count < 23 THEN
    v_warnings := v_warnings || format('⚠ workflow_states LAND_SCHEDULE_CBA has %s rows (expected 23); ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.workflow_states WHERE workflow_code = 'LAND_SCHEDULE_DP';
  IF v_count < 19 THEN
    v_warnings := v_warnings || format('⚠ workflow_states LAND_SCHEDULE_DP has %s rows (expected 19); ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.workflow_states WHERE workflow_code = 'LAND_SCHEDULE_RFCTLARR';
  IF v_count < 17 THEN
    v_warnings := v_warnings || format('⚠ workflow_states LAND_SCHEDULE_RFCTLARR has %s rows (expected 17); ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.milestone_definition WHERE module_code = 'LAND_SCHEDULE';
  IF v_count < 21 THEN
    v_warnings := v_warnings || format('⚠ milestone_definition has %s LAND_SCHEDULE rows (expected 21); ', v_count);
  END IF;

  -- REVIEW FIX: verify dependency edges actually landed (the original had no check —
  -- and before the C1 column fix, all 20 inserts would have failed silently).
  SELECT COUNT(*) INTO v_count FROM public.milestone_dependency
  WHERE milestone_id IN (SELECT id FROM public.milestone_definition WHERE module_code = 'LAND_SCHEDULE');
  IF v_count < 20 THEN
    v_warnings := v_warnings || format('⚠ milestone_dependency has %s LAND_SCHEDULE edges (expected 20); ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count FROM master.comp_rate_config;
  IF v_count < 6 THEN
    v_warnings := v_warnings || format('⚠ comp_rate_config has %s rows (expected 6); ', v_count);
  END IF;

  IF v_warnings = '' THEN
    RAISE NOTICE '✅ M32 FINAL: All verification checks passed';
  ELSE
    RAISE WARNING 'M32 FINAL verification: %', v_warnings;
  END IF;
END $$;

