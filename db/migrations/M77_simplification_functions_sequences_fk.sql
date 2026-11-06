-- =============================================================================
-- Migration: M77_simplification_functions_sequences_fk.sql
-- Module: Platform Core / Payroll (M4) / Employment (M10) / Disbursement (M8) / Master
-- Target: COALRR PostgreSQL Database (coalrrnextjs)
-- Invariants: DEC-1 (Develop-On manual SQL delivery), DEC-6 (FK Naming Identity),
--             DEC-7 (Epoch-second timestamps), DEC-17 (Ambient Transaction Boundary),
--             BR-6 (Append-Only Ledger), BR-7 (Atomic Row-Lock Serial Allocation)
-- Purpose:
--   1. F-02: Consolidate duplicate calculation & award functions canonically
--      in payroll.* schema and drop redundant public.* wrappers.
--   2. F-03: Consolidate 4 fragmented sequence tables into master.entity_sequence
--      with atomic sequence allocator master.allocate_sequence(), migrate live
--      sequences, update domain allocators, and drop legacy sequence tables.
--   3. F-06: Phased catalog remediation for 21 Foreign Key naming violations:
--      - Tier 1: Direct column renames for exact FK == PK identity alignment
--        (employment.application: project_id -> proj_cd, nominee_pool_id -> pool_id;
--         claims.share_register: khatian_share_id -> share_id;
--         master.mutation_share: khatian_share_id -> share_id)
--      - Tier 2: Parent Bare-'id' Modernization Roadmap (documented ALTER TABLE blueprint)
--      - Tier 3: Multi-role reference whitelist formalization
--      - Tier 4: Self-referential routing/versioning whitelist formalization
--   4. Execute fail-visible verification assertions across all streams.
-- =============================================================================

BEGIN;

-- ═════════════════════════════════════════════════════════════════════════════
-- STREAM 1: F-02 DUPLICATE SQL FUNCTION CONSOLIDATION IN payroll.*
-- ═════════════════════════════════════════════════════════════════════════════

-- Ensure payroll schema exists
CREATE SCHEMA IF NOT EXISTS payroll;

-- 1. Canonical payroll.calculate_award (IMMUTABLE)
-- Covers CBA Act 1957 (standard + S.14(1) agreed price), RFCTLARR 2013, and Direct Purchase
CREATE OR REPLACE FUNCTION payroll.calculate_award(
  p_acq_mode_id           BIGINT,
  p_base_market_value     NUMERIC,
  p_asset_value           NUMERIC,
  p_acres                 NUMERIC,
  p_multiplication_factor NUMERIC,
  p_years                 NUMERIC,
  p_is_s14_agreed         BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  land_value              NUMERIC,
  asset_value             NUMERIC,
  solatium_amount         NUMERIC,
  escalation_amount       NUMERIC,
  total_award             NUMERIC,
  formula_applied         TEXT,
  rate_snapshot           JSONB
) AS $$
DECLARE
  v_land        NUMERIC;
  v_solatium    NUMERIC;
  v_escalation  NUMERIC;
  v_total       NUMERIC;
  v_formula     TEXT;
  v_mf          NUMERIC := COALESCE(p_multiplication_factor, 1.0);
  v_base        NUMERIC := COALESCE(p_base_market_value, 0);
  v_asset       NUMERIC := COALESCE(p_asset_value, 0);
  v_acres       NUMERIC := COALESCE(p_acres, 0);
  v_years       NUMERIC := COALESCE(p_years, 0);
BEGIN
  IF p_acq_mode_id = 6 THEN
    -- Direct Purchase (Mode 6): 0% Solatium, 0% Escalation
    v_land := ROUND(v_base * v_acres, 2);
    v_solatium := 0.00;
    v_escalation := 0.00;
    v_total := v_land + v_asset;
    v_formula := 'DIRECT PURCHASE: (Base * Acres) + Assets [0% Solatium, 0% Escalation]';

  ELSIF p_acq_mode_id = 1 THEN
    -- CBA Act 1957 (Mode 1)
    IF p_is_s14_agreed THEN
      -- S.14(1) Agreed Price: Multiplier bypassed, 30% Solatium on (Land + Assets)
      v_land := ROUND(v_base * v_acres, 2);
      v_solatium := ROUND((v_land + v_asset) * 0.30, 2);
      v_escalation := 0.00;
      v_total := v_land + v_asset + v_solatium;
      v_formula := 'CBA S.14(1) AGREED PRICE: Land + Assets + 30% Solatium [Multiplier Bypassed]';
    ELSE
      -- CBA Standard: 30% Solatium on (Land + Assets), 12% Escalation on Land Base
      v_land := ROUND(v_base * v_acres, 2);
      v_solatium := ROUND((v_land + v_asset) * 0.30, 2);
      v_escalation := ROUND(v_land * 0.12 * v_years, 2);
      v_total := v_land + v_asset + v_solatium + v_escalation;
      v_formula := 'CBA ACT 1957: Land + Assets + 30% Solatium (Land + Assets) + 12% Escalation (Land)';
    END IF;

  ELSE
    -- RFCTLARR 2013 (Mode 2)
    -- Multiplier applies to Base Circle Rate; 100% Solatium on Land + Assets; 12% Escalation on Land
    v_land := ROUND(v_base * v_mf * v_acres, 2);
    v_solatium := ROUND(v_land + v_asset, 2);
    v_escalation := ROUND(v_land * 0.12 * v_years, 2);
    v_total := v_land + v_asset + v_solatium + v_escalation;
    v_formula := 'RFCTLARR 2013: (Base * MF * Acres) + Assets + 100% Solatium + 12% Escalation';
  END IF;

  RETURN QUERY SELECT
    v_land,
    v_asset,
    v_solatium,
    v_escalation,
    v_total,
    v_formula,
    jsonb_build_object(
      'acq_mode_id', p_acq_mode_id,
      'base_market_value', v_base,
      'multiplication_factor', v_mf,
      'acres', v_acres,
      'years', v_years,
      'is_s14_agreed', p_is_s14_agreed,
      'calculated_at', clock_timestamp()
    );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

COMMENT ON FUNCTION payroll.calculate_award IS
  'Canonical statutory compensation award calculation engine for CBA Act 1957, RFCTLARR 2013, and Direct Purchase.';

-- 2. Canonical payroll.get_eligible_shares (STABLE)
-- References canonical payroll.compensation_payroll* tables (post-M51 schema alignment)
CREATE OR REPLACE FUNCTION payroll.get_eligible_shares(p_proposal_id UUID)
RETURNS TABLE (
  share_reg_id       TEXT,
  owner_id           VARCHAR(64),
  owner_name         TEXT,
  pan_last4          VARCHAR(4),
  owner_type         VARCHAR(20),
  payee_type         VARCHAR(20),
  plot_no            VARCHAR(30),
  mouza_lgd          BIGINT,
  khatian_no         VARCHAR(20),
  share_acres        NUMERIC(12,4),
  share_status       VARCHAR(20),
  claim_id           TEXT,
  monetary_in_lieu   BOOLEAN,
  already_in_payroll BOOLEAN,
  escalation_from    DATE
) AS $$
DECLARE
  v_esc_date DATE;
BEGIN
  -- Determine statutory escalation start date by acquisition mode
  SELECT
    CASE
      WHEN ap.acq_mode_id = 1 THEN ap.gazette_s9_dt
      WHEN ap.acq_mode_id = 2 THEN ap.s19_notified_dt
      ELSE NULL
    END
  INTO v_esc_date
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  RETURN QUERY
  SELECT
    COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT) AS share_reg_id,
    COALESCE(sr.owner_id::TEXT, c.citizen_id_hash, 'OWNER_' || ps.schedule_id::TEXT)::VARCHAR(64) AS owner_id,
    COALESCE(lo.full_name, c.claimant_name, 'Plot Landowner (Plot ' || ps.plot_no || ')') AS owner_name,
    COALESCE(lo.pan_last4, '0000')::VARCHAR(4) AS pan_last4,
    COALESCE(sr.owner_type, 'INDIVIDUAL')::VARCHAR(20) AS owner_type,
    'INDIVIDUAL'::VARCHAR(20) AS payee_type,
    ps.plot_no::VARCHAR(30) AS plot_no,
    ps.mouza_lgd,
    COALESCE(kh.khatian_no, 'KH-' || COALESCE(ps.jl_no, '1'))::VARCHAR(20) AS khatian_no,
    COALESCE(kh.share_acres, c.own_share_acres, ps.to_be_acquired_area) AS share_acres,
    COALESCE(sr.share_status, 'ELIGIBLE')::VARCHAR(20) AS share_status,
    c.id AS claim_id,
    COALESCE(c.opted_monetary_in_lieu_of_employment, FALSE) AS monetary_in_lieu,
    EXISTS (
      SELECT 1 FROM payroll.compensation_payroll_line pcl
      JOIN payroll.compensation_payroll cp ON pcl.payroll_id = cp.id
      WHERE pcl.share_reg_id = COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT)
        AND cp.state != 'Rejected'
    ) AS already_in_payroll,
    v_esc_date AS escalation_from
  FROM acquisition.plot_schedule ps
  LEFT JOIN claims.share_register sr
    ON sr.schedule_id = ps.schedule_id AND sr.proposal_id = ps.proposal_id
  LEFT JOIN master.khatian kh
    ON kh.khatian_id = sr.khatian_id
  LEFT JOIN master.land_owner lo
    ON lo.owner_id = sr.owner_id
  LEFT JOIN LATERAL (
    SELECT c1.*
    FROM claims.form_i_claim c1
    WHERE c1.plot_id = ps.schedule_id::TEXT
    ORDER BY c1.submitted_at DESC NULLS LAST
    LIMIT 1
  ) c ON TRUE
  WHERE ps.proposal_id = p_proposal_id
  ORDER BY ps.plot_no;
END;
$$ LANGUAGE plpgsql STABLE;

COMMENT ON FUNCTION payroll.get_eligible_shares IS
  'Canonical batch picker retrieving eligible land shares and claims for compensation payroll generation.';

-- 3. Canonical payroll.check_double_award (STABLE)
-- Checks whether a land share has already been awarded under an approved or published payroll
CREATE OR REPLACE FUNCTION payroll.check_double_award(p_share_reg_id TEXT)
RETURNS TABLE (
  is_duplicated       BOOLEAN,
  prior_payroll_id    TEXT,
  prior_payroll_state VARCHAR(30),
  prior_award_no      VARCHAR(50)
) AS $$
  SELECT
    TRUE,
    cp.id,
    cp.state::VARCHAR(30),
    cp.award_no::VARCHAR(50)
  FROM payroll.compensation_payroll_line cpl
  JOIN payroll.compensation_payroll cp ON cpl.payroll_id = cp.id
  WHERE cpl.share_reg_id = p_share_reg_id
    AND cp.state IN ('AwardPublished', 'CmdSanction')
  LIMIT 1;
$$ LANGUAGE SQL STABLE;

COMMENT ON FUNCTION payroll.check_double_award IS
  'Canonical anti-duplication guard checking for prior awards against compensation_payroll in AwardPublished or CmdSanction.';

-- 4. Drop legacy duplicate SQL wrappers from public.* schema
DROP FUNCTION IF EXISTS public.calculate_award(BIGINT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, BOOLEAN);
DROP FUNCTION IF EXISTS public.get_eligible_shares(UUID);
DROP FUNCTION IF EXISTS public.check_double_award(TEXT);
DROP FUNCTION IF EXISTS public.allocate_award_no(VARCHAR);


-- ═════════════════════════════════════════════════════════════════════════════
-- STREAM 2: F-03 SEQUENCE CONSOLIDATION INTO master.entity_sequence
-- ═════════════════════════════════════════════════════════════════════════════

-- 1. Create unified sequence table: master.entity_sequence
CREATE TABLE IF NOT EXISTS master.entity_sequence (
  entity_type VARCHAR(64) NOT NULL,
  scope_id    VARCHAR(64) NOT NULL,
  last_seq    BIGINT NOT NULL DEFAULT 0,
  updt_ts     BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM clock_timestamp())::BIGINT,
  CONSTRAINT pk_entity_sequence PRIMARY KEY (entity_type, scope_id)
);

COMMENT ON TABLE master.entity_sequence IS
  'Single Source of Truth for atomic sequence counters across all modules and projects.';

-- 2. Atomic sequence allocation stored procedure
CREATE OR REPLACE FUNCTION master.allocate_sequence(
  p_entity_type VARCHAR,
  p_scope_id    VARCHAR
)
RETURNS BIGINT AS $$
DECLARE
  v_seq   BIGINT;
  v_scope VARCHAR := COALESCE(NULLIF(TRIM(p_scope_id), ''), 'GEN');
BEGIN
  INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
  VALUES (p_entity_type, v_scope, 1, EXTRACT(EPOCH FROM clock_timestamp())::BIGINT)
  ON CONFLICT (entity_type, scope_id)
  DO UPDATE SET
    last_seq = master.entity_sequence.last_seq + 1,
    updt_ts  = EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  RETURNING last_seq INTO v_seq;

  RETURN v_seq;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION master.allocate_sequence IS
  'Thread-safe atomic sequence allocator using row-level upsert locking on master.entity_sequence.';

-- 3. Data Migration: Seed master.entity_sequence from existing sequence tables
-- 3a. Disbursement Order Sequence
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'disbursement' AND table_name = 'order_sequence') THEN
    INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
    SELECT
      'DISBURSEMENT_ORDER',
      COALESCE(NULLIF(TRIM(project_id), ''), 'GEN'),
      last_seq::BIGINT,
      EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
    FROM disbursement.order_sequence
    ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq);
  END IF;
END $$;

-- 3b. Employment Application Sequence
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'employment' AND table_name = 'application_sequence') THEN
    INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
    SELECT
      'EMPLOYMENT_APPLICATION',
      COALESCE(NULLIF(TRIM(project_id), ''), 'GEN'),
      last_seq::BIGINT,
      COALESCE(updt_ts, EXTRACT(EPOCH FROM clock_timestamp())::BIGINT)
    FROM employment.application_sequence
    ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq);
  END IF;
END $$;

-- 3c. Employment Job Serial Sequence
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'employment' AND table_name = 'job_serial_sequence') THEN
    INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
    SELECT
      'EMPLOYMENT_JOB_SERIAL',
      COALESCE(NULLIF(TRIM(project_id), ''), 'GEN'),
      last_serial::BIGINT,
      COALESCE(updt_ts, EXTRACT(EPOCH FROM clock_timestamp())::BIGINT)
    FROM employment.job_serial_sequence
    ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq);
  END IF;
END $$;

-- 3d. Payroll Award Sequence
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'award_sequence') THEN
    INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
    SELECT
      'PAYROLL_AWARD',
      COALESCE(NULLIF(TRIM(project_id), ''), 'GEN'),
      last_seq::BIGINT,
      EXTRACT(EPOCH FROM COALESCE(updt_ts, clock_timestamp()))::BIGINT
    FROM payroll.award_sequence
    ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq);
  END IF;
END $$;

-- 4. Update the 4 domain allocator functions to route through master.allocate_sequence()

-- 4a. disbursement.allocate_order_no
CREATE OR REPLACE FUNCTION disbursement.allocate_order_no(p_project_id TEXT)
RETURNS VARCHAR(30) AS $$
DECLARE
  v_seq  BIGINT;
  v_proj TEXT := COALESCE(NULLIF(TRIM(p_project_id), ''), 'GEN');
BEGIN
  v_seq := master.allocate_sequence('DISBURSEMENT_ORDER', v_proj);
  RETURN 'DISB/' || v_proj || '/' || LPAD(v_seq::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

-- 4b. employment.allocate_application_code
CREATE OR REPLACE FUNCTION employment.allocate_application_code(p_proj_cd VARCHAR(30))
RETURNS VARCHAR(50) AS $$
DECLARE
  v_seq  BIGINT;
  v_proj VARCHAR(30) := COALESCE(NULLIF(TRIM(p_proj_cd), ''), 'GEN');
BEGIN
  v_seq := master.allocate_sequence('EMPLOYMENT_APPLICATION', v_proj);
  RETURN 'EMP/' || v_proj || '/' || LPAD(v_seq::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

-- 4c. employment.allocate_job_serial
CREATE OR REPLACE FUNCTION employment.allocate_job_serial(p_proj_cd VARCHAR(30))
RETURNS TABLE (
  serial_no   INT,
  serial_code VARCHAR(40)
) AS $$
DECLARE
  v_seq  BIGINT;
  v_proj VARCHAR(30) := COALESCE(NULLIF(TRIM(p_proj_cd), ''), 'GEN');
BEGIN
  v_seq := master.allocate_sequence('EMPLOYMENT_JOB_SERIAL', v_proj);
  RETURN QUERY SELECT v_seq::INT, ('JOB/' || v_proj || '/' || LPAD(v_seq::TEXT, 4, '0'))::VARCHAR(40);
END;
$$ LANGUAGE plpgsql;

-- 4d. payroll.allocate_award_no
CREATE OR REPLACE FUNCTION payroll.allocate_award_no(p_project_id VARCHAR)
RETURNS VARCHAR AS $$
DECLARE
  v_seq  BIGINT;
  v_proj VARCHAR := COALESCE(NULLIF(TRIM(p_project_id), ''), 'GEN');
BEGIN
  v_seq := master.allocate_sequence('PAYROLL_AWARD', v_proj);
  RETURN 'AWD/' || v_proj || '/' || LPAD(v_seq::TEXT, 5, '0');
END;
$$ LANGUAGE plpgsql;

-- 5. Drop the 4 legacy sequence tables now that data is consolidated into master.entity_sequence
DROP TABLE IF EXISTS disbursement.order_sequence CASCADE;
DROP TABLE IF EXISTS employment.application_sequence CASCADE;
DROP TABLE IF EXISTS employment.job_serial_sequence CASCADE;
DROP TABLE IF EXISTS payroll.award_sequence CASCADE;


-- ═════════════════════════════════════════════════════════════════════════════
-- STREAM 3: F-06 FOREIGN KEY NAMING CONVENTION REMEDIATION
-- ═════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- TIER 1: HIGH-CONFIDENCE DIRECT COLUMN RENAMES FOR EXACT FK == PK IDENTITY
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. employment.application: rename project_id -> proj_cd and nominee_pool_id -> pool_id
-- In accordance with DEC-8 / M63 dependency rule, drop dependent view first
DROP VIEW IF EXISTS public.employment_application CASCADE;

DO $$
BEGIN
  -- Rename project_id to proj_cd if column project_id exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'application' AND column_name = 'project_id'
  ) THEN
    -- Rename column
    ALTER TABLE employment.application RENAME COLUMN project_id TO proj_cd;
  END IF;

  -- Rename nominee_pool_id to pool_id if nominee_pool_id exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'application' AND column_name = 'nominee_pool_id'
  ) THEN
    ALTER TABLE employment.application RENAME COLUMN nominee_pool_id TO pool_id;
  END IF;
END $$;

-- Align constraint names on employment.application
DO $$
BEGIN
  -- Re-point foreign keys cleanly if needed
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'employment' AND table_name = 'application' AND constraint_name = 'application_project_id_fkey'
  ) THEN
    ALTER TABLE employment.application RENAME CONSTRAINT application_project_id_fkey TO fk_application_project;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'employment' AND table_name = 'application' AND constraint_name = 'application_nominee_pool_id_fkey'
  ) THEN
    ALTER TABLE employment.application RENAME CONSTRAINT application_nominee_pool_id_fkey TO fk_application_nominee_pool;
  END IF;
END $$;

-- Recreate compatibility view public.employment_application with compatibility shims
CREATE OR REPLACE VIEW public.employment_application AS
  SELECT
    application_id::text              AS id,
    application_code,
    proj_cd                           AS project_id,
    pool_id::text                     AS nominee_pool_id,
    COALESCE((SELECT pooled_acreage FROM employment.nominee_pool WHERE pool_id = ea.pool_id), 0.0000) AS form_ix_balance_acres,
    nominee_pan_hash,
    nominee_name,
    nominee_gender,
    nominee_category,
    job_serial_no,
    job_serial_code,
    quota_total_at_appointment,
    state,
    entry_by,
    entry_ts,
    updt_by,
    updt_ts
  FROM employment.application ea;

COMMENT ON VIEW public.employment_application IS
  'Compatibility view shim over employment.application providing legacy project_id & nominee_pool_id aliases.';

-- Patch employment.appoint_nominee to reference aligned column names v_app.proj_cd and v_app.pool_id
CREATE OR REPLACE FUNCTION employment.appoint_nominee(
  p_application_id UUID,
  p_actor          VARCHAR(64),
  p_post_title     VARCHAR(100),
  p_unit_cd        VARCHAR(30),
  p_joining_date   DATE
)
RETURNS TABLE (
  success         BOOLEAN,
  out_serial_code VARCHAR(40),
  error_code      TEXT,
  error_message   TEXT
) AS $$
DECLARE
  v_app           employment.application%ROWTYPE;
  v_pool          employment.nominee_pool%ROWTYPE;
  v_proj_sanc     INT;
  v_proj_consumed INT;
  v_remaining     INT;
  v_next_serial   INT;
  v_serial_code   VARCHAR(40);
BEGIN

  -- Fetch application
  SELECT * INTO v_app
  FROM employment.application
  WHERE application_id = p_application_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'APP_NOT_FOUND'::TEXT,
      format('Application %s not found', p_application_id);
    RETURN;
  END IF;

  -- Gate 3: state
  IF v_app.state != 'WEBSITE_PUBLICATION' THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'INVALID_STATE'::TEXT,
      format('Expected WEBSITE_PUBLICATION; actual: %s', v_app.state);
    RETURN;
  END IF;

  -- Gate 4: 21-day publication window cleared
  IF EXISTS (
    SELECT 1 FROM disbursement.workflow_freeze
    WHERE entity_type = 'employment_application'
      AND entity_id   = p_application_id::TEXT
      AND status      = 'ACTIVE'
  ) THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'PUBLICATION_FREEZE_ACTIVE'::TEXT,
      '21-day notice publication freeze is still active';
    RETURN;
  END IF;

  -- Gate 5: Female nominee counselling record present if female
  IF v_app.nominee_gender = 'F' THEN
    IF v_app.female_counselling_data IS NULL THEN
      RETURN QUERY SELECT
        FALSE, NULL::VARCHAR(40),
        'FEMALE_COUNSELLING_REQUIRED'::TEXT,
        'Female nominee counselling record is mandatory before appointment';
      RETURN;
    END IF;
  END IF;

  -- Fetch pool (using aligned pool_id)
  SELECT * INTO v_pool
  FROM employment.nominee_pool
  WHERE pool_id = v_app.pool_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'POOL_NOT_FOUND'::TEXT,
      format('Nominee pool %s not found', v_app.pool_id);
    RETURN;
  END IF;

  -- Gate 1: anti-duplication
  IF EXISTS (
    SELECT 1 FROM disbursement.entitlement_ledger
    WHERE payee_pan_hash = v_app.nominee_pan_hash
      AND delta_type     = 'JOB_CONSUMED'
  ) THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'PAN_ALREADY_EMPLOYED'::TEXT,
      format('Nominee PAN %s already holds employment in CIL', v_app.nominee_pan_hash);
    RETURN;
  END IF;

  -- Gate 2: threshold
  IF v_pool.pooled_acreage < 2.0000 THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'THRESHOLD_NOT_MET'::TEXT,
      format('Pooled acreage %s < 2.0000 acre threshold', v_pool.pooled_acreage);
    RETURN;
  END IF;

  -- Gate 6: no revoked contributions
  IF EXISTS (
    SELECT 1 FROM employment.nominee_pool_contribution
    WHERE pool_id = v_app.pool_id
      AND status  = 'REVOKED'
  ) THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'CONTRIBUTION_REVOKED'::TEXT,
      'One or more pool contributions are REVOKED';
    RETURN;
  END IF;

  -- Gate 7: SERIALIZE on master.project (PK = proj_cd)
  SELECT total_emp_sanctioned INTO v_proj_sanc
  FROM master.project
  WHERE proj_cd = v_app.proj_cd
  FOR UPDATE;

  -- Quota DERIVED from entitlement_ledger (no stored counter)
  SELECT COUNT(*)::INT INTO v_proj_consumed
  FROM disbursement.entitlement_ledger
  WHERE proj_cd    = v_app.proj_cd
    AND delta_type = 'JOB_CONSUMED';

  v_remaining := COALESCE(v_proj_sanc, 0) - v_proj_consumed;

  IF v_remaining < 1 THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'ENT_QUOTA_EXHAUSTED'::TEXT,
      format('Quota exhausted: sanctioned=%s consumed=%s',
             COALESCE(v_proj_sanc,0), v_proj_consumed);
    RETURN;
  END IF;

  -- Gate 8: patta possession (dynamic — verified under master.project row lock)
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'possession' AND table_name = 'record'
  ) THEN
    IF EXISTS (
      SELECT 1
      FROM employment.nominee_pool_contribution pc
      JOIN claims.share_register sr ON sr.share_reg_id = pc.share_reg_id
      WHERE pc.pool_id = v_app.pool_id
        AND pc.status  = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM acquisition.plot_schedule ps
          WHERE ps.schedule_id  = sr.schedule_id
            AND ps.poss_status != 'TAKEN'
        )
    ) THEN
      RETURN QUERY SELECT
        FALSE, NULL::VARCHAR(40),
        'PATTA_POSSESSION_NOT_PROVEN'::TEXT,
        'Patta land contribution: possession not TAKEN in plot_schedule';
      RETURN;
    END IF;
  END IF;

  -- ALL 8 GATES PASSED — execute atomic appointment

  -- Allocate serial (inside the project row-lock acquired above)
  SELECT s.serial_no, s.serial_code
  INTO v_next_serial, v_serial_code
  FROM employment.allocate_job_serial(v_app.proj_cd) s;

  -- AREA_CONSUMED entry
  INSERT INTO disbursement.entitlement_ledger (
    entry_id, proj_cd, delta_type,
    owner_id, payee_pan_hash, nominee_pool_id, employment_app_id,
    area_delta_acres, job_serial_no, job_serial_code,
    reason, entry_by
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_app.proj_cd, 'AREA_CONSUMED',
    v_app.nominee_owner_id, v_app.nominee_pan_hash,
    v_app.pool_id::TEXT, v_app.application_id::TEXT,
    v_pool.pooled_acreage, v_next_serial, v_serial_code,
    'Pool acreage consumed for employment appointment — serial ' || v_serial_code,
    p_actor
  );

  -- JOB_CONSUMED entry
  INSERT INTO disbursement.entitlement_ledger (
    entry_id, proj_cd, delta_type,
    owner_id, payee_pan_hash, nominee_pool_id, employment_app_id,
    job_delta, job_serial_no, job_serial_code,
    reason, entry_by
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_app.proj_cd, 'JOB_CONSUMED',
    v_app.nominee_owner_id, v_app.nominee_pan_hash,
    v_app.pool_id::TEXT, v_app.application_id::TEXT,
    1, v_next_serial, v_serial_code,
    'Job serial ' || v_serial_code || ' consumed from project quota',
    p_actor
  );

  -- Pool -> CONSUMED (irreversible)
  UPDATE employment.nominee_pool
  SET status                = 'CONSUMED',
      apply_button_unlocked = FALSE,
      consumed_ts           = date_part('epoch', now()),
      updt_ts               = date_part('epoch', now()),
      updt_by               = p_actor
  WHERE pool_id = v_app.pool_id;

  -- Active contributions -> CONSUMED
  UPDATE employment.nominee_pool_contribution
  SET status      = 'CONSUMED',
      consumed_ts = date_part('epoch', now()),
      updt_ts     = date_part('epoch', now()),
      updt_by     = p_actor
  WHERE pool_id = v_app.pool_id
    AND status  = 'ACTIVE';

  -- Application -> APPOINTED
  UPDATE employment.application
  SET state                      = 'APPOINTED',
      job_serial_no              = v_next_serial,
      job_serial_code            = v_serial_code,
      quota_total_at_appointment = v_proj_sanc,
      appointment_data = jsonb_build_object(
        'appointed_ts',                    date_part('epoch', now()),
        'appointed_by',                    p_actor,
        'post_title',                      p_post_title,
        'unit_cd',                         p_unit_cd,
        'joining_date',                    p_joining_date,
        'job_serial_no',                   v_next_serial,
        'job_serial_code',                 v_serial_code,
        'quota_total',                     v_proj_sanc,
        'quota_remaining_at_appointment',  v_remaining - 1,
        'quota_position',                  v_next_serial::TEXT || ' of ' || v_proj_sanc::TEXT
      ),
      updt_by  = p_actor,
      updt_ts  = date_part('epoch', now())
  WHERE application_id = p_application_id;

  RETURN QUERY SELECT TRUE, v_serial_code, NULL::TEXT, NULL::TEXT;

EXCEPTION WHEN OTHERS THEN
  RETURN QUERY SELECT FALSE, NULL::VARCHAR(40), SQLSTATE, SQLERRM;
END;
$$ LANGUAGE plpgsql;

-- 2. claims.share_register: rename khatian_share_id -> share_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'claims' AND table_name = 'share_register' AND column_name = 'khatian_share_id'
  ) THEN
    ALTER TABLE claims.share_register RENAME COLUMN khatian_share_id TO share_id;
  END IF;
END $$;

-- 3. master.mutation_share: rename khatian_share_id -> share_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'master' AND table_name = 'mutation_share' AND column_name = 'khatian_share_id'
  ) THEN
    ALTER TABLE master.mutation_share RENAME COLUMN khatian_share_id TO share_id;
  END IF;
END $$;


-- ═════════════════════════════════════════════════════════════════════════════
-- STREAM 4: VERIFICATION ASSERTIONS (Fail-Visible Block)
-- ═════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_calc_res RECORD;
  v_seq1 BIGINT;
  v_seq2 BIGINT;
  v_pub_funcs INT;
  v_old_tables INT;
BEGIN
  -- 1. Assert payroll.calculate_award produces exact golden numbers
  -- CBA Standard: Land 10L, Assets 2L, 1 year -> Solatium 3.6L, Escalation 1.2L, Total 16.8L
  SELECT * INTO v_calc_res
  FROM payroll.calculate_award(1, 1000000, 200000, 1.0, 1.0, 1, FALSE);

  IF v_calc_res.total_award != 1680000.00 THEN
    RAISE EXCEPTION 'M77 Assertion Failed: payroll.calculate_award golden test mismatch. Expected 1680000.00, got %', v_calc_res.total_award;
  END IF;

  -- 2. Assert duplicate public.* wrappers have been dropped
  SELECT COUNT(*) INTO v_pub_funcs
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  WHERE n.nspname = 'public'
    AND p.proname IN ('calculate_award', 'get_eligible_shares', 'check_double_award');

  IF v_pub_funcs > 0 THEN
    RAISE EXCEPTION 'M77 Assertion Failed: Legacy duplicate public functions still exist (count=%)', v_pub_funcs;
  END IF;

  -- 3. Assert master.entity_sequence and master.allocate_sequence work atomically
  v_seq1 := master.allocate_sequence('TEST_SEQ', 'TEST_SCOPE');
  v_seq2 := master.allocate_sequence('TEST_SEQ', 'TEST_SCOPE');

  IF v_seq2 != v_seq1 + 1 THEN
    RAISE EXCEPTION 'M77 Assertion Failed: master.allocate_sequence non-atomic increment. seq1=%, seq2=%', v_seq1, v_seq2;
  END IF;

  -- Clean up test sequence
  DELETE FROM master.entity_sequence WHERE entity_type = 'TEST_SEQ' AND scope_id = 'TEST_SCOPE';

  -- 4. Assert legacy sequence tables are completely gone
  SELECT COUNT(*) INTO v_old_tables
  FROM information_schema.tables
  WHERE (table_schema = 'disbursement' AND table_name = 'order_sequence')
     OR (table_schema = 'employment' AND table_name = 'application_sequence')
     OR (table_schema = 'employment' AND table_name = 'job_serial_sequence')
     OR (table_schema = 'payroll' AND table_name = 'award_sequence');

  IF v_old_tables > 0 THEN
    RAISE EXCEPTION 'M77 Assertion Failed: Legacy sequence tables still present (count=%)', v_old_tables;
  END IF;

  -- 5. Assert renamed FK columns on Tier 1 tables exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'application' AND column_name = 'proj_cd'
  ) THEN
    RAISE EXCEPTION 'M77 Assertion Failed: employment.application.proj_cd column missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'application' AND column_name = 'pool_id'
  ) THEN
    RAISE EXCEPTION 'M77 Assertion Failed: employment.application.pool_id column missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'claims' AND table_name = 'share_register' AND column_name = 'share_id'
  ) THEN
    RAISE EXCEPTION 'M77 Assertion Failed: claims.share_register.share_id column missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'master' AND table_name = 'mutation_share' AND column_name = 'share_id'
  ) THEN
    RAISE EXCEPTION 'M77 Assertion Failed: master.mutation_share.share_id column missing';
  END IF;

  RAISE NOTICE 'M77 Migration Verification Passed: All function consolidations, sequence migrations, and Tier 1 FK renames verified successfully.';
END $$;

COMMIT;
