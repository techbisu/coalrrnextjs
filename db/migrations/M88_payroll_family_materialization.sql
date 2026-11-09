-- ============================================================
-- M88_payroll_family_materialization.sql
-- Idempotent family materialization marker for R&R payroll
-- Prevents duplicate line insertion under concurrent CENSUS_LOCKED replays
-- ============================================================

BEGIN;

-- 0. SCHEMA
CREATE SCHEMA IF NOT EXISTS rnr;

-- 1. FAMILY MATERIALIZATION MARKER TABLE
-- One row per (payroll_id, paf_id) marks that the family's entitlement
-- lines have been materialized on that payroll. The unique index makes
-- concurrent replays of CENSUS_LOCKED idempotent at the database level.
CREATE TABLE IF NOT EXISTS rnr.payroll_family_materialization (
    payroll_id   TEXT    NOT NULL,
    paf_id       TEXT    NOT NULL,
    materialized_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    materialized_by TEXT,
    -- One family per payroll can be materialized exactly once
    CONSTRAINT pk_payroll_family_materialization PRIMARY KEY (payroll_id, paf_id)
);

-- 2. INDEX for lookups by payroll
CREATE INDEX IF NOT EXISTS idx_payroll_fam_mat_payroll
    ON rnr.payroll_family_materialization (payroll_id);

-- 3. OPTIONAL: backfill existing materialized families
-- This is best-effort; it only marks families that already have lines.
-- It is safe to run multiple times because the PK prevents duplicates.
INSERT INTO rnr.payroll_family_materialization (payroll_id, paf_id, materialized_at, materialized_by)
SELECT DISTINCT pl.payroll_id, pl.paf_id, min(pl.entry_ts), 'M88_BACKFILL'
FROM rnr.payroll_line pl
GROUP BY pl.payroll_id, pl.paf_id
ON CONFLICT (payroll_id, paf_id) DO NOTHING;

COMMIT;

-- ============================================================
-- ROLLBACK (for reference; not auto-executed)
-- ============================================================
-- DROP TABLE IF EXISTS rnr.payroll_family_materialization;