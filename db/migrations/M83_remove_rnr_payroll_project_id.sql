-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M83: REMOVE RNR PAYROLL PROJECT_ID
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: Remove redundant project_id column from rnr.payroll.
--       Payroll belongs directly to an acquisition proposal (proposal_id),
--       which already resolves the project (proj_cd).
--
-- CHANGES:
--   - Drop index idx_rp_project IF EXISTS.
--   - Drop column project_id IF EXISTS from rnr.payroll.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

DROP INDEX IF EXISTS rnr.idx_rp_project;
ALTER TABLE IF EXISTS rnr.payroll DROP COLUMN IF EXISTS project_id;

COMMIT;
