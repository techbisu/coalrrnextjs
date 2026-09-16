-- M32: Fix legacy current_stage_cd values
--
-- Problem: Legacy phase codes (DOCKET_PREP, INITIATION) appear in acq_proposal
-- because they were the schema default before the workflow engine was introduced.
-- The workflow engine now sets CBA_PREPARATION, DP_PREPARATION, or
-- RFCTLARR_PREPARATION during initProposalWorkflow(). Legacy rows with
-- DOCKET_PREP or INITIATION should be updated to 'Drafting' so the
-- ProposalState mapping resolves correctly.
--
-- This is a DATA migration only — no schema changes.

UPDATE acquisition.acq_proposal
SET current_stage_cd = 'Drafting'
WHERE current_stage_cd IN ('DOCKET_PREP', 'INITIATION')
  AND overall_status = 'DRAFT';

-- Log affected rows (for verification during manual review)
-- SELECT COUNT(*) AS rows_updated FROM acquisition.acq_proposal
-- WHERE current_stage_cd = 'Drafting' AND overall_status = 'DRAFT';
