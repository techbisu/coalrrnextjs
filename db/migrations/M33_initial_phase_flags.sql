-- M33: DB-driven initial workflow phase per acquisition mode
--
-- Purpose: remove the hardcoded acq_mode_id → initial phase mapping from
-- LandAcqWorkflowService.resolveInitialPhase(). After this migration,
-- the initial phase is read from master.acqu_mode.initial_phase_cd.
--
-- This is a SCHEMA + DATA migration. Run manually, then sync Prisma:
--   npx prisma db pull && npx prisma generate
--
-- Re-seed afterwards so the new column is populated:
--   npm run seed

-- 1. Schema: add the initial phase column (idempotent)
ALTER TABLE master.acqu_mode
  ADD COLUMN IF NOT EXISTS initial_phase_cd varchar(50);

COMMENT ON COLUMN master.acqu_mode.initial_phase_cd IS
  'Initial workflow phase (process_step_group.group_code) in which a proposal of this acquisition mode starts. NULL = mode not yet wired to the workflow engine.';

-- 2. Data: map each workflow-enabled mode to its initial phase
--    (values match the previous resolveInitialPhase() behavior exactly)
UPDATE master.acqu_mode SET initial_phase_cd = 'CBA_PREPARATION'      WHERE acq_mode_id = 1;
UPDATE master.acqu_mode SET initial_phase_cd = 'RFCTLARR_PREPARATION' WHERE acq_mode_id = 2;
UPDATE master.acqu_mode SET initial_phase_cd = 'DP_PREPARATION'       WHERE acq_mode_id = 6;
-- Modes 3–5 (govt transfer, lease, forest diversion) ride the DP machine —
-- their legal instrument is a negotiated deed, not a gazette notification
-- (canonical workflow-code namespace, see M34_workflow_code_consolidation.sql).
UPDATE master.acqu_mode SET initial_phase_cd = 'DP_PREPARATION'       WHERE acq_mode_id IN (3, 4, 5);

-- 3. Verification (manual review):
--    Expect: 1→CBA_PREPARATION, 2→RFCTLARR_PREPARATION, 6→DP_PREPARATION; others NULL.
-- SELECT acq_mode_id, aquisition_method, initial_phase_cd
-- FROM master.acqu_mode ORDER BY acq_mode_id;
