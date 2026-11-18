-- ===========================================================================
-- COALRR PLATFORM — M96: DEACTIVATE OBSOLETE EMPLOYMENT INVOLVEMENT CHECKLIST RULE
-- ===========================================================================
-- In Module 2 (Land Acquisition / LAND_SCHEDULE), employment involvement is
-- already tracked directly on acq_proposal.employment_proposed_count and
-- prominently displayed via the Proposal KPI Strip (Proposed Employment).
-- The redundant manual numeric checklist input requirement (INVOLVEMENT_EMPLOYMENT_COUNT)
-- is hereby deactivated.
-- ===========================================================================

BEGIN;

UPDATE master.checklist_requirement_rule
SET is_active = false,
    updated_at = NOW()
WHERE module_code = 'LAND_SCHEDULE'
  AND (
    chk_code = 'INVOLVEMENT_EMPLOYMENT_COUNT'
    OR id = 'INVOLVEMENT_EMPLOYMENT_COUNT'
    OR name ILIKE '%Involvement of Employment%'
    OR description ILIKE '%Specify Number of employment%'
  );

COMMIT;
