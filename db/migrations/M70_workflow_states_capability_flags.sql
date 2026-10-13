-- ═══════════════════════════════════════════════════════════════════════════
-- M70: Workflow States Capability Flags & Categorization
-- ═══════════════════════════════════════════════════════════════════════════
-- Architecture: Eliminates hardcoded drafting/preparation/editing string heuristics
-- (like DRAFTING_PHASES Set in module-codes.config.ts) by adding explicit capability
-- flags directly to public.workflow_states:
--   - allows_edit:    BOOLEAN NOT NULL DEFAULT false
--   - is_initial:     BOOLEAN NOT NULL DEFAULT false
--   - phase_category: VARCHAR(40) NOT NULL DEFAULT 'OPERATIONAL'
--
-- Single Source of Truth (SSoT): DEC-4 & DEC-21
--
-- Manual Review Execution:
--   psql -d coalrr -f db/migrations/M70_workflow_states_capability_flags.sql
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Add capability columns to public.workflow_states
ALTER TABLE public.workflow_states 
  ADD COLUMN IF NOT EXISTS allows_edit BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_initial BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS phase_category VARCHAR(40) NOT NULL DEFAULT 'OPERATIONAL';

-- 2. Backfill initial & editable states (macro drafting / intake)
UPDATE public.workflow_states
SET is_initial = true, allows_edit = true, phase_category = 'DRAFTING'
WHERE state_code IN ('Drafting', 'DRAFT', 'PAF_INTAKE', 'AWAITING_DISPATCH', 'POOLING');

-- 3. Backfill other editable preparation phases
UPDATE public.workflow_states
SET allows_edit = true, phase_category = 'DRAFTING'
WHERE state_code IN ('Sec7Preparation', 'THRESHOLD_MET');

-- 4. Backfill vetting categories
UPDATE public.workflow_states
SET phase_category = 'VETTING'
WHERE state_code IN (
  'UnitSubmitted', 'CrossCollieryVerification', 'Reconciled', 'AreaVetting', 'HqVetting',
  'UNIT_VERIFICATION', 'AREA_VERIFICATION', 'HQ_SCREENING',
  'PAF_FIELDSURVEY', 'PAF_VERIFICATION', 'CONVERGENCE_VERIFIED'
);

-- 5. Backfill sanction & approval categories
UPDATE public.workflow_states
SET phase_category = 'SANCTION'
WHERE state_code IN (
  'DirectorConsentPending', 'DirectorConsent', 'CmdSanctionPending', 'CmdSanction',
  'AdministrativeApproval', 'BoardEscalation', 'FINANCE_APPROVED'
);

-- 6. Backfill statutory notice categories
UPDATE public.workflow_states
SET phase_category = 'STATUTORY_NOTICE'
WHERE state_code IN (
  'GazetteS4Pending', 'GazetteS4Published', 'GazetteS7Pending', 'GazetteS7Published',
  'GazetteS9Pending', 'GazetteS9Published', 'GazetteS11Pending', 'GazetteS11Published',
  'StateLaApplicationPending', 'CostDepositPending', 'Sec19Pending', 'Sec19Published',
  'WEBSITE_PUBLICATION'
);

-- 7. Backfill settlement, execution & vesting categories
UPDATE public.workflow_states
SET phase_category = 'SETTLEMENT'
WHERE state_code IN (
  'DocketIssued', 'NegotiationInProgress', 'RateFinalized', 'DeedExecutionPending',
  'DeedExecuted', 'CompensationPending', 'MutationPending', 'EXECUTED',
  'CAPTURED', 'GEOTAG_VERIFIED', 'AwardPublished', 'RnRAwardApproved'
);

-- 8. Backfill terminal categories
UPDATE public.workflow_states
SET phase_category = 'TERMINAL'
WHERE is_terminal = true;

-- 9. Verification assertion
DO $$
DECLARE
  v_initial_count INT;
  v_editable_count INT;
BEGIN
  SELECT COUNT(*) INTO v_initial_count FROM public.workflow_states WHERE is_initial = true;
  SELECT COUNT(*) INTO v_editable_count FROM public.workflow_states WHERE allows_edit = true;

  IF v_initial_count < 8 THEN
    RAISE EXCEPTION 'M70 verification failed: expected >= 8 initial states across workflows, found %', v_initial_count;
  END IF;

  IF v_editable_count < 8 THEN
    RAISE EXCEPTION 'M70 verification failed: expected >= 8 editable states across workflows, found %', v_editable_count;
  END IF;

  RAISE NOTICE '✅ M70 applied successfully: % initial states, % editable states flagged', v_initial_count, v_editable_count;
END $$;

COMMIT;
