-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M107: CANONICAL UPPER_SNAKE_CASE WORKFLOW STATES & DB FUNCTION PARITY
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Purpose:
--   Eliminates all PascalCase / camelCase / lowercase workflow state literals from
--   live PostgreSQL tables, column DEFAULTs, CHECK constraints, partial indexes,
--   checklist JSONB conditions, and PL/pgSQL gate/query functions so the database
--   uses 100% canonical UPPER_SNAKE_CASE state codes matching application enums.
--   This is Step 1 prerequisite before deleting dbValueToWorkflowStage() /
--   workflowStageToDbValue() from application code (see workflow-state-naming.md).
--
-- Pre-requisites & Execution Policy:
--   - Per AGENTS.md SQL Delivery Preference: DO NOT auto-execute via Prisma.
--     Review and run manually against PostgreSQL, then run:
--       npx prisma db pull && npx prisma generate
--   - Safe to re-run (idempotent, wrapped in a single BEGIN; ... COMMIT; transaction).
--   - Note on immutable Form-D ledger (BR-6): disbursement.form_d_ledger has
--     REVOKE UPDATE, DELETE; its legacy lowercase 'executed' / 'reversed' values
--     are NOT mutated here and remain handled case-insensitively where read.
--
-- Verified against live catalog (.agent-memory/schema-map.md) & prisma/schema.prisma.
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────────
-- 0. SESSION-LOCAL CANONICAL STATE MAPPER (pg_temp — dropped at session end)
-- ───────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION pg_temp.normalize_workflow_state(
  p_val     TEXT,
  p_context TEXT DEFAULT 'GENERIC'
) RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v TEXT;
BEGIN
  IF p_val IS NULL THEN
    RETURN NULL;
  END IF;

  v := btrim(p_val);
  IF v = '' THEN
    RETURN p_val;
  END IF;

  -- Context-specific semantic collisions (must resolve BEFORE generic map)
  IF p_context = 'COMPENSATION_PAYROLL' THEN
    IF v IN ('AwardPublished', 'AWARD_PUBLISHED', 'Published', 'published', 'Approved', 'approved') THEN
      RETURN 'AWARD_PUBLISHED';
    ELSIF v IN ('Submitted', 'UnitSubmitted') THEN
      RETURN 'UNIT_SUBMITTED';
    ELSIF v IN ('UnderReview', 'AreaVetting') THEN
      RETURN 'AREA_VETTING';
    END IF;
  ELSIF p_context = 'RNR_PAYROLL' THEN
    IF v IN ('RnRAwardApproved', 'RNR_AWARD_APPROVED', 'Published', 'published', 'Approved', 'approved') THEN
      RETURN 'RNR_AWARD_APPROVED';
    ELSIF v IN ('Submitted', 'UnitSubmitted') THEN
      RETURN 'UNIT_SUBMITTED';
    ELSIF v IN ('UnderReview', 'AreaVetting') THEN
      RETURN 'AREA_VETTING';
    END IF;
  ELSIF p_context = 'LAND_PROPOSAL' THEN
    IF v IN ('Approved', 'approved', 'Published', 'published') THEN
      RETURN 'PUBLISHED';
    END IF;
  END IF;

  -- Explicit canonical dictionary covering all active & historical COALRR state machines
  RETURN CASE v
    -- Land Acquisition (CBA / DP / RFCTLARR)
    WHEN 'Drafting'                    THEN 'DRAFTING'
    WHEN 'UnitSubmitted'               THEN 'UNIT_SUBMITTED'
    WHEN 'CrossCollieryVerification'   THEN 'CROSS_COLLIERY_VERIFICATION'
    WHEN 'Reconciled'                  THEN 'RECONCILED'
    WHEN 'AreaVetting'                 THEN 'AREA_VETTING'
    WHEN 'HqVetting'                   THEN 'HQ_VETTING'
    WHEN 'DirectorConsentPending'      THEN 'DIRECTOR_CONSENT_PENDING'
    WHEN 'CmdSanctionPending'          THEN 'CMD_SANCTION_PENDING'
    WHEN 'AdministrativeApproval'      THEN 'ADMINISTRATIVE_APPROVAL'
    WHEN 'BoardEscalation'             THEN 'BOARD_ESCALATION'
    WHEN 'GazetteS4Pending'            THEN 'GAZETTE_S4_PENDING'
    WHEN 'GazetteS4Published'          THEN 'GAZETTE_S4_PUBLISHED'
    WHEN 'Sec7Preparation'             THEN 'SEC7_PREPARATION'
    WHEN 'GazetteS7Pending'            THEN 'GAZETTE_S7_PENDING'
    WHEN 'GazetteS7Published'          THEN 'GAZETTE_S7_PUBLISHED'
    WHEN 'CensusInProgress'            THEN 'CENSUS_IN_PROGRESS'
    WHEN 'GazetteS9Pending'            THEN 'GAZETTE_S9_PENDING'
    WHEN 'GazetteS9Published'          THEN 'GAZETTE_S9_PUBLISHED'
    WHEN 'GazetteS11Pending'           THEN 'GAZETTE_S11_PENDING'
    WHEN 'GazetteS11Published'         THEN 'GAZETTE_S11_PUBLISHED'
    WHEN 'DocketIssued'                THEN 'DOCKET_ISSUED'
    WHEN 'NegotiationInProgress'       THEN 'NEGOTIATION_IN_PROGRESS'
    WHEN 'RateFinalized'               THEN 'RATE_FINALIZED'
    WHEN 'DeedExecutionPending'        THEN 'DEED_EXECUTION_PENDING'
    WHEN 'DeedExecuted'                THEN 'DEED_EXECUTED'
    WHEN 'CompensationPending'         THEN 'COMPENSATION_PENDING'
    WHEN 'StateLaApplicationPending'   THEN 'STATE_LA_APPLICATION_PENDING'
    WHEN 'CostDepositPending'          THEN 'COST_DEPOSIT_PENDING'
    WHEN 'Sec19Pending'                THEN 'SEC19_PENDING'
    WHEN 'Sec19Published'              THEN 'SEC19_PUBLISHED'
    WHEN 'MutationPending'             THEN 'MUTATION_PENDING'
    WHEN 'LimitBreached'               THEN 'LIMIT_BREACHED'
    WHEN 'Published'                   THEN 'PUBLISHED'
    WHEN 'published'                   THEN 'PUBLISHED'
    WHEN 'Rejected'                    THEN 'REJECTED'
    WHEN 'rejected'                    THEN 'REJECTED'

    -- Compensation Payroll & Direct Purchase Payroll
    WHEN 'DirectorConsent'             THEN 'DIRECTOR_CONSENT'
    WHEN 'CmdSanction'                 THEN 'CMD_SANCTION'
    WHEN 'AwardPublished'              THEN 'AWARD_PUBLISHED'
    WHEN 'ApcVetting'                  THEN 'APC_VETTING'
    WHEN 'SanctionApproved'            THEN 'SANCTION_APPROVED'
    WHEN 'PaymentReady'                THEN 'PAYMENT_READY'

    -- R&R Payroll & R&R Allotment
    WHEN 'RnRAwardApproved'            THEN 'RNR_AWARD_APPROVED'
    WHEN 'PAFEligibilityVerified'      THEN 'PAF_ELIGIBILITY_VERIFIED'
    WHEN 'DisplacedStatusConfirmed'    THEN 'DISPLACED_STATUS_CONFIRMED'
    WHEN 'ColonyPlotDrafted'           THEN 'COLONY_PLOT_DRAFTED'
    WHEN 'PlotSelected'                THEN 'PLOT_SELECTED'
    WHEN 'AllotmentOrderDrafted'       THEN 'ALLOTMENT_ORDER_DRAFTED'
    WHEN 'Sanctioned'                  THEN 'SANCTIONED'
    WHEN 'PossessionGiven'             THEN 'POSSESSION_GIVEN'
    WHEN 'Closed'                      THEN 'CLOSED'
    WHEN 'Cancelled'                   THEN 'CANCELLED'
    WHEN 'cancelled'                   THEN 'CANCELLED'

    -- Form-I Claims (M106 parity)
    WHEN 'TitleScrutiny'               THEN 'TITLE_SCRUTINY'
    WHEN 'TitleCleared'                THEN 'TITLE_CLEARED'
    WHEN 'FormIISigned'                THEN 'FORM_II_SIGNED'
    WHEN 'TransparencyWindow'          THEN 'TRANSPARENCY_WINDOW'
    WHEN 'PaymentEligible'             THEN 'PAYMENT_ELIGIBLE'
    WHEN 'ApprovedForCompensation'     THEN 'APPROVED_FOR_COMPENSATION'
    WHEN 'Paid'                        THEN 'PAID'
    WHEN 'TribunalDeposited'           THEN 'TRIBUNAL_DEPOSITED'
    WHEN 'Withdrawn'                   THEN 'WITHDRAWN'
    WHEN 'withdrawn'                   THEN 'WITHDRAWN'

    -- PAF Census Roll & Project Master
    WHEN 'Draft'                       THEN 'DRAFT'
    WHEN 'draft'                       THEN 'DRAFT'
    WHEN 'EnumerationStarted'          THEN 'ENUMERATION_STARTED'
    WHEN 'SocioEconomicSurveyed'       THEN 'SOCIO_ECONOMIC_SURVEYED'
    WHEN 'HomesteadClassified'         THEN 'HOMESTEAD_CLASSIFIED'
    WHEN 'DraftPublished'              THEN 'DRAFT_PUBLISHED'
    WHEN 'ObjectionPeriodOpen'         THEN 'OBJECTION_PERIOD_OPEN'
    WHEN 'ObjectionsDisposed'          THEN 'OBJECTIONS_DISPOSED'
    WHEN 'FinalCensusApproved'         THEN 'FINAL_CENSUS_APPROVED'
    WHEN 'CardsIssued'                 THEN 'CARDS_ISSUED'
    WHEN 'Locked'                      THEN 'LOCKED'
    WHEN 'Superseded'                  THEN 'SUPERSEDED'
    WHEN 'ReviewPending'               THEN 'REVIEW_PENDING'
    WHEN 'Approved'                    THEN 'APPROVED'
    WHEN 'approved'                    THEN 'APPROVED'
    WHEN 'Active'                      THEN 'ACTIVE'

    -- Legacy Employment / Possession / Forest Clearance / Checklist AST states
    WHEN 'PendingSurvey'               THEN 'PENDING_SURVEY'
    WHEN 'PossessionTaken'             THEN 'POSSESSION_TAKEN'
    WHEN 'JointInspectionPending'      THEN 'JOINT_INSPECTION_PENDING'
    WHEN 'UnitVerification'            THEN 'UNIT_VERIFICATION'
    WHEN 'FormXXIIClearance'           THEN 'FORM_XXII_CLEARANCE'
    WHEN 'Section4Unit'                THEN 'SECTION_4_UNIT'
    WHEN 'Section4Area'                THEN 'SECTION_4_AREA'
    WHEN 'Section4Hq'                  THEN 'SECTION_4_HQ'
    WHEN 'Section7Unit'                THEN 'SECTION_7_UNIT'
    WHEN 'Section7Area'                THEN 'SECTION_7_AREA'
    WHEN 'Section7Hq'                  THEN 'SECTION_7_HQ'
    WHEN 'Section9Unit'                THEN 'SECTION_9_UNIT'
    WHEN 'Section9Area'                THEN 'SECTION_9_AREA'
    WHEN 'Section9Hq'                  THEN 'SECTION_9_HQ'
    WHEN 'Submitted'                   THEN 'SUBMITTED'
    WHEN 'UnderReview'                 THEN 'UNDER_REVIEW'
    WHEN 'Cl4Checklist'                THEN 'FORM_V_SUBMITTED'
    WHEN 'MathVerification'            THEN 'UNIT_VERIFICATION'
    WHEN 'AwaitingHQ'                  THEN 'HQ_SCREENING'
    WHEN 'Completed'                   THEN 'APPOINTED'
    WHEN 'NomineePooled'               THEN 'NOMINEE_POOLED'
    WHEN 'OneJobPerPanCleared'         THEN 'ONE_JOB_PER_PAN_CLEARED'
    WHEN 'ScrutinyPassed'              THEN 'SCRUTINY_PASSED'
    WHEN 'MedicalScheduled'            THEN 'MEDICAL_SCHEDULED'
    WHEN 'MedicalPassed'               THEN 'MEDICAL_PASSED'
    WHEN 'AppointmentLetterDrafted'    THEN 'APPOINTMENT_LETTER_DRAFTED'
    WHEN 'DirectorPersonnelSanctioned' THEN 'DIRECTOR_PERSONNEL_SANCTIONED'
    WHEN 'Appointed'                   THEN 'APPOINTED'

    ELSE v
  END;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.normalize_show_if_jsonb(p_node JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_type TEXT;
  v_key  TEXT;
  v_val  JSONB;
  v_out  JSONB;
BEGIN
  IF p_node IS NULL THEN
    RETURN NULL;
  END IF;

  v_type := jsonb_typeof(p_node);

  IF v_type = 'string' THEN
    RETURN to_jsonb(pg_temp.normalize_workflow_state(p_node #>> '{}', 'GENERIC'));
  ELSIF v_type = 'array' THEN
    SELECT COALESCE(jsonb_agg(pg_temp.normalize_show_if_jsonb(elem)), '[]'::jsonb)
      INTO v_out
      FROM jsonb_array_elements(p_node) AS elem;
    RETURN v_out;
  ELSIF v_type = 'object' THEN
    v_out := '{}'::jsonb;
    FOR v_key, v_val IN SELECT * FROM jsonb_each(p_node)
    LOOP
      IF v_key IN ('and', 'or', 'not') THEN
        v_out := v_out || jsonb_build_object(v_key, pg_temp.normalize_show_if_jsonb(v_val));
      ELSIF v_key = 'value'
        AND (p_node->>'field') IN ('current_state', 'state', 'current_stage_cd', 'stage_code', 'workflow_state') THEN
        v_out := v_out || jsonb_build_object(v_key, pg_temp.normalize_show_if_jsonb(v_val));
      ELSIF v_key <> 'value' AND jsonb_typeof(v_val) IN ('object', 'array') THEN
        v_out := v_out || jsonb_build_object(v_key, pg_temp.normalize_show_if_jsonb(v_val));
      ELSE
        v_out := v_out || jsonb_build_object(v_key, v_val);
      END IF;
    END LOOP;
    RETURN v_out;
  ELSE
    RETURN p_node;
  END IF;
END;
$$;


-- ───────────────────────────────────────────────────────────────────────────────
-- 1. PRE-FLIGHT DIAGNOSTIC NOTICE (READ-ONLY)
-- ───────────────────────────────────────────────────────────────────────────────
DO $preflight$
DECLARE
  v_proc_mixed   INT;
  v_prop_mixed   INT;
  v_comp_mixed   INT;
  v_rnr_mixed    INT;
  v_claim_mixed  INT;
  v_sig_mixed    INT;
BEGIN
  SELECT COUNT(*) INTO v_proc_mixed  FROM public.process WHERE state <> UPPER(state) OR state ~ '[a-z]';
  SELECT COUNT(*) INTO v_prop_mixed  FROM acquisition.acq_proposal WHERE overall_status <> UPPER(overall_status) OR overall_status ~ '[a-z]';
  SELECT COUNT(*) INTO v_comp_mixed  FROM payroll.compensation_payroll WHERE state <> UPPER(state) OR state ~ '[a-z]';
  SELECT COUNT(*) INTO v_rnr_mixed   FROM rnr.payroll WHERE state <> UPPER(state) OR state ~ '[a-z]';
  SELECT COUNT(*) INTO v_claim_mixed FROM claims.form_i_claim WHERE state IS NOT NULL AND (state <> UPPER(state) OR state ~ '[a-z]');
  SELECT COUNT(*) INTO v_sig_mixed   FROM public.document_template_signature WHERE workflow_state IS NOT NULL AND (workflow_state <> UPPER(workflow_state) OR workflow_state ~ '[a-z]');

  RAISE NOTICE 'M107 preflight mixed-case counts -> process: %, acq_proposal: %, comp_payroll: %, rnr_payroll: %, form_i_claim: %, doc_sig: %',
    v_proc_mixed, v_prop_mixed, v_comp_mixed, v_rnr_mixed, v_claim_mixed, v_sig_mixed;
END;
$preflight$;


-- ───────────────────────────────────────────────────────────────────────────────
-- 2. R&R PAYROLL (rnr.payroll) — DROP CHECK -> NORMALIZE -> DEFAULT -> RECREATE CHECK
-- ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE rnr.payroll DROP CONSTRAINT IF EXISTS chk_rp_state;

UPDATE rnr.payroll
   SET state = pg_temp.normalize_workflow_state(state, 'RNR_PAYROLL')
 WHERE state IS DISTINCT FROM pg_temp.normalize_workflow_state(state, 'RNR_PAYROLL');

ALTER TABLE rnr.payroll
  ALTER COLUMN state SET DEFAULT 'DRAFTING';

ALTER TABLE rnr.payroll
  ADD CONSTRAINT chk_rp_state CHECK (state IN (
    'DRAFTING',
    'UNIT_SUBMITTED',
    'AREA_VETTING',
    'HQ_VETTING',
    'DIRECTOR_CONSENT',
    'CMD_SANCTION',
    'RNR_AWARD_APPROVED',
    'REJECTED'
  ));


-- ───────────────────────────────────────────────────────────────────────────────
-- 3. COMPENSATION PAYROLL (payroll.compensation_payroll)
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE payroll.compensation_payroll
   SET state = pg_temp.normalize_workflow_state(state, 'COMPENSATION_PAYROLL')
 WHERE state IS DISTINCT FROM pg_temp.normalize_workflow_state(state, 'COMPENSATION_PAYROLL');

ALTER TABLE payroll.compensation_payroll
  ALTER COLUMN state SET DEFAULT 'DRAFTING';


-- ───────────────────────────────────────────────────────────────────────────────
-- 4. FORM-I CLAIMS (claims.form_i_claim) — RESIDUAL ROWS + DEFAULT ALIGNMENT
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE claims.form_i_claim
   SET state = pg_temp.normalize_workflow_state(state, 'GENERIC')
 WHERE state IS NOT NULL
   AND state IS DISTINCT FROM pg_temp.normalize_workflow_state(state, 'GENERIC');

ALTER TABLE claims.form_i_claim
  ALTER COLUMN state SET DEFAULT 'DRAFTING';

-- Re-assert canonical UPPER_SNAKE_CASE partial index predicate (idempotent with M106)
DROP INDEX IF EXISTS claims.uq_form_i_claim_active_share_reg;
CREATE UNIQUE INDEX uq_form_i_claim_active_share_reg
  ON claims.form_i_claim (share_reg_id)
  WHERE (
    share_reg_id IS NOT NULL
    AND state NOT IN ('REJECTED', 'WITHDRAWN', 'CANCELLED')
  );


-- ───────────────────────────────────────────────────────────────────────────────
-- 5. LAND ACQUISITION PROPOSALS (acquisition.acq_proposal)
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE acquisition.acq_proposal
   SET overall_status = pg_temp.normalize_workflow_state(overall_status, 'LAND_PROPOSAL')
 WHERE overall_status IS DISTINCT FROM pg_temp.normalize_workflow_state(overall_status, 'LAND_PROPOSAL');

ALTER TABLE acquisition.acq_proposal
  ALTER COLUMN overall_status SET DEFAULT 'DRAFT';


-- ───────────────────────────────────────────────────────────────────────────────
-- 6. R&R ALLOTMENT / COLONY PLOTS / PAF CENSUS (IF ANY MIXED-CASE ROWS)
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE rnr.plot_allotment
   SET status = pg_temp.normalize_workflow_state(status, 'GENERIC')
 WHERE status IS DISTINCT FROM pg_temp.normalize_workflow_state(status, 'GENERIC');

UPDATE rnr.plot_allotment
   SET possession_status = pg_temp.normalize_workflow_state(possession_status, 'GENERIC')
 WHERE possession_status IS NOT NULL
   AND possession_status IS DISTINCT FROM pg_temp.normalize_workflow_state(possession_status, 'GENERIC');

UPDATE rnr.colony_plot
   SET status = pg_temp.normalize_workflow_state(status, 'GENERIC')
 WHERE status IS DISTINCT FROM pg_temp.normalize_workflow_state(status, 'GENERIC');

UPDATE rnr.colony_plot
   SET possession_status = pg_temp.normalize_workflow_state(possession_status, 'GENERIC')
 WHERE possession_status IS NOT NULL
   AND possession_status IS DISTINCT FROM pg_temp.normalize_workflow_state(possession_status, 'GENERIC');

UPDATE paf.paf_family
   SET census_state = pg_temp.normalize_workflow_state(census_state, 'GENERIC')
 WHERE census_state IS DISTINCT FROM pg_temp.normalize_workflow_state(census_state, 'GENERIC');


-- ───────────────────────────────────────────────────────────────────────────────
-- 7. UNIFIED WORKFLOW SPINE (public.process & public.workflow_action)
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE public.process
   SET state = pg_temp.normalize_workflow_state(
         state,
         CASE
           WHEN flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
           WHEN flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
           WHEN flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
           ELSE 'GENERIC'
         END
       )
 WHERE state IS DISTINCT FROM pg_temp.normalize_workflow_state(
         state,
         CASE
           WHEN flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
           WHEN flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
           WHEN flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
           ELSE 'GENERIC'
         END
       );

UPDATE public.workflow_action wa
   SET from_state = pg_temp.normalize_workflow_state(
         wa.from_state,
         CASE
           WHEN p.flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
           WHEN p.flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
           WHEN p.flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
           ELSE 'GENERIC'
         END
       ),
       to_state = pg_temp.normalize_workflow_state(
         wa.to_state,
         CASE
           WHEN p.flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
           WHEN p.flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
           WHEN p.flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
           ELSE 'GENERIC'
         END
       )
  FROM public.process p
 WHERE wa.process_id = p.id
   AND (
     wa.from_state IS DISTINCT FROM pg_temp.normalize_workflow_state(
       wa.from_state,
       CASE
         WHEN p.flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
         WHEN p.flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
         WHEN p.flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
         ELSE 'GENERIC'
       END
     )
     OR wa.to_state IS DISTINCT FROM pg_temp.normalize_workflow_state(
       wa.to_state,
       CASE
         WHEN p.flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
         WHEN p.flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
         WHEN p.flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
         ELSE 'GENERIC'
       END
     )
   );


-- ───────────────────────────────────────────────────────────────────────────────
-- 8. DOCUMENT ENGINE, SIGNATURES, CHECKLIST SUBMISSIONS & TIMELINE EVENTS
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE public.document_template_signature
   SET workflow_state = pg_temp.normalize_workflow_state(workflow_state, 'GENERIC')
 WHERE workflow_state IS NOT NULL
   AND workflow_state IS DISTINCT FROM pg_temp.normalize_workflow_state(workflow_state, 'GENERIC');

UPDATE public.document_instance
   SET state = pg_temp.normalize_workflow_state(
         state,
         CASE
           WHEN flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
           WHEN flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
           WHEN flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
           ELSE 'GENERIC'
         END
       )
 WHERE state IS NOT NULL
   AND state IS DISTINCT FROM pg_temp.normalize_workflow_state(
         state,
         CASE
           WHEN flow_code IN ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL_DP') THEN 'COMPENSATION_PAYROLL'
           WHEN flow_code = 'RNR_PAYROLL' THEN 'RNR_PAYROLL'
           WHEN flow_code LIKE 'LAND_SCHEDULE%' THEN 'LAND_PROPOSAL'
           ELSE 'GENERIC'
         END
       );

UPDATE public.checklist_submission
   SET state = pg_temp.normalize_workflow_state(state, 'GENERIC')
 WHERE state IS NOT NULL
   AND state IS DISTINCT FROM pg_temp.normalize_workflow_state(state, 'GENERIC');

UPDATE public.timeline_event
   SET from_phase = pg_temp.normalize_workflow_state(from_phase, 'GENERIC'),
       to_phase   = pg_temp.normalize_workflow_state(to_phase, 'GENERIC')
 WHERE (from_phase IS NOT NULL AND from_phase IS DISTINCT FROM pg_temp.normalize_workflow_state(from_phase, 'GENERIC'))
    OR (to_phase   IS NOT NULL AND to_phase   IS DISTINCT FROM pg_temp.normalize_workflow_state(to_phase, 'GENERIC'));


-- ───────────────────────────────────────────────────────────────────────────────
-- 9. MASTER CHECKLIST REQUIREMENT RULES (stage_code & show_if JSONB AST)
-- ───────────────────────────────────────────────────────────────────────────────
UPDATE master.checklist_requirement_rule
   SET stage_code = pg_temp.normalize_workflow_state(stage_code, 'GENERIC')
 WHERE stage_code IS NOT NULL
   AND stage_code IS DISTINCT FROM pg_temp.normalize_workflow_state(stage_code, 'GENERIC');

UPDATE master.checklist_requirement_rule
   SET show_if = pg_temp.normalize_show_if_jsonb(show_if)
 WHERE show_if IS NOT NULL
   AND show_if IS DISTINCT FROM pg_temp.normalize_show_if_jsonb(show_if);


-- ───────────────────────────────────────────────────────────────────────────────
-- 10. RE-DEFINE PL/pgSQL & SQL GATE FUNCTIONS WITH CANONICAL UPPER_SNAKE_CASE
-- ───────────────────────────────────────────────────────────────────────────────

-- 10.1 possession.check_unlock_gate(UUID) (preserves M101 logic verbatim, UPPER_SNAKE_CASE literals)
CREATE OR REPLACE FUNCTION possession.check_unlock_gate(p_proposal_id UUID)
RETURNS TABLE (
  can_dispatch              BOOLEAN,
  acq_mode_id               BIGINT,
  mode_name                 VARCHAR(50),
  award_published           BOOLEAN,
  window_cleared            BOOLEAN,
  active_grievance_count    INT,
  deed_executed             BOOLEAN,
  payment_recorded          BOOLEAN,
  s11_notified              BOOLEAN,
  active_encroachment_count INT,
  freeze_baseline_captured  BOOLEAN,
  form_ii_verified          BOOLEAN,
  rr_payment_cleared        BOOLEAN,
  blockers                  TEXT[]
) AS $$
DECLARE
  v_mode_id         BIGINT;
  v_award           BOOLEAN := FALSE;
  v_window          BOOLEAN := FALSE;
  v_deed            BOOLEAN := FALSE;
  v_payment         BOOLEAN := FALSE;
  v_s11             BOOLEAN := FALSE;
  v_forest_stage2   BOOLEAN := FALSE;
  v_grv_count       INT := 0;
  v_active_encr     INT := 0;
  v_freeze_captured BOOLEAN := FALSE;
  v_form_ii         BOOLEAN := FALSE;
  v_rr_cleared      BOOLEAN := TRUE;
  v_has_rnr         BOOLEAN := FALSE;
  v_all_rnr_aprv    BOOLEAN := TRUE;
  v_rnr_has_payable BOOLEAN := FALSE;
  v_rnr_settled     BOOLEAN := FALSE;
  v_blockers        TEXT[] := '{}';
  v_can_dispatch    BOOLEAN := FALSE;
BEGIN
  -- 1. Proposal acquisition mode & statutory dates
  SELECT ap.acq_mode_id,
    (ap.gazette_s11_dt IS NOT NULL),
    (ap.deed_reg_dt IS NOT NULL)
  INTO v_mode_id, v_s11, v_deed
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  IF v_mode_id IS NULL THEN
    RETURN QUERY SELECT
      FALSE,
      NULL::BIGINT,
      'Unknown'::VARCHAR(50),
      FALSE, FALSE, 0, FALSE, FALSE, FALSE, 0, FALSE, FALSE, FALSE,
      ARRAY['PROPOSAL_NOT_FOUND']::TEXT[];
    RETURN;
  END IF;

  -- 2. M4 Compensation Award published
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation_payroll pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AWARD_PUBLISHED'
    ) INTO v_award;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AWARD_PUBLISHED'
    ) INTO v_award;
  END IF;

  -- 3. 21-day Form-III Public Notice window
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'notification_publication') THEN
    SELECT (
      NOT EXISTS (
        SELECT 1 FROM claims.notification_publication np
        WHERE np.proposal_id = p_proposal_id
          AND np.is_window_clear = FALSE
          AND np.publication_type = 'FORM_III'
      )
      AND NOT EXISTS (
        SELECT 1 FROM claims.form_i_claim fic
        WHERE fic.proposal_id = p_proposal_id
          AND fic.transparency_window_ends_at IS NOT NULL
          AND fic.transparency_window_ends_at > now()
      )
    ) INTO v_window;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'form_i_claim') THEN
    SELECT NOT EXISTS (
      SELECT 1 FROM claims.form_i_claim fic
      WHERE fic.proposal_id = p_proposal_id
        AND fic.transparency_window_ends_at IS NOT NULL
        AND fic.transparency_window_ends_at > now()
    ) INTO v_window;
  ELSE
    v_window := FALSE;
  END IF;

  -- 4. Active Grievances (claims.grievance)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'grievance') THEN
    SELECT COUNT(*)::INT INTO v_grv_count
    FROM claims.grievance cg
    WHERE cg.capa_status IN ('OPEN', 'IN_REVIEW')
      AND (
        cg.claim_id IN (SELECT fic.id FROM claims.form_i_claim fic WHERE fic.proposal_id = p_proposal_id)
        OR cg.related_id = p_proposal_id::text
      );
  END IF;

  -- 5. Active Encroachments (possession.encroachment)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'possession' AND table_name = 'encroachment') THEN
    SELECT COUNT(*)::INT INTO v_active_encr
    FROM possession.encroachment pe
    WHERE pe.proposal_id = p_proposal_id
      AND pe.eviction_status NOT IN ('DEMOLISHED_VACATED', 'CLOSED');
  END IF;

  -- 6. Satellite Freeze Baseline (master.satellite_freeze)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'master' AND table_name = 'satellite_freeze') THEN
    SELECT EXISTS (
      SELECT 1 FROM master.satellite_freeze sf
      WHERE sf.proposal_id = p_proposal_id
    ) INTO v_freeze_captured;
  END IF;

  -- 7. Form-II Land Use Certificate verified (public.document_instance)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'document_instance') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.document_instance di
      WHERE (di.application_id = p_proposal_id::text OR di.context_id = p_proposal_id::text)
        AND di.template_code IN ('FORM_II', 'CLAIM_FORM_II')
        AND di.status IN ('APPROVED', 'SIGNED', 'SIGNED_AND_LOCKED')
    ) INTO v_form_ii;
  END IF;

  -- 8. M8 Compensation Payment / Escrow Settlement (disbursement.order or form_d_ledger)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'disbursement' AND table_name = 'order') THEN
    SELECT (
      EXISTS (
        SELECT 1 FROM disbursement.order do_tbl
        WHERE do_tbl.proposal_id = p_proposal_id
          AND do_tbl.status IN ('EXECUTED', 'RECONCILED', 'PAID', 'SETTLED')
      )
      OR EXISTS (
        SELECT 1 FROM disbursement.form_d_ledger fdl
        WHERE fdl.proposal_id = p_proposal_id
          AND UPPER(COALESCE(fdl.state, '')) IN ('EXECUTED', 'RELEASED', 'SETTLED', 'RECONCILED')
      )
    ) INTO v_payment;
  END IF;

  -- 9. M7 R&R Entitlements Cleared (rnr.payroll + settled R&R disbursement when payable)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'rnr' AND table_name = 'payroll') THEN
    SELECT EXISTS (
      SELECT 1 FROM rnr.payroll rp
      WHERE rp.proposal_id = p_proposal_id
        AND rp.state != 'REJECTED'
    ) INTO v_has_rnr;

    IF v_has_rnr THEN
      SELECT
        NOT EXISTS (
          SELECT 1 FROM rnr.payroll rp
          WHERE rp.proposal_id = p_proposal_id
            AND rp.state != 'REJECTED'
            AND rp.state != 'RNR_AWARD_APPROVED'
        ),
        EXISTS (
          SELECT 1 FROM rnr.payroll rp
          WHERE rp.proposal_id = p_proposal_id
            AND rp.state != 'REJECTED'
            AND COALESCE(rp.total_award, 0) > 0
        )
      INTO v_all_rnr_aprv, v_rnr_has_payable;

      IF NOT v_all_rnr_aprv THEN
        v_rr_cleared := FALSE;
      ELSIF v_rnr_has_payable THEN
        SELECT (
          EXISTS (
            SELECT 1 FROM disbursement.order do_tbl
            WHERE do_tbl.proposal_id = p_proposal_id
              AND do_tbl.status IN ('EXECUTED', 'RECONCILED', 'PAID', 'SETTLED')
              AND (
                do_tbl.order_type IN ('RNR', 'COMBINED', 'COLLECTOR_DEPOSIT', 'TREASURY_ESCROW', 'TRIBUNAL')
                OR EXISTS (
                  SELECT 1 FROM disbursement.order_line dol
                  WHERE dol.order_id = do_tbl.order_id
                    AND dol.source_module = 'rnr.payroll'
                )
              )
          )
          OR EXISTS (
            SELECT 1 FROM disbursement.form_d_ledger fdl
            WHERE fdl.proposal_id = p_proposal_id
              AND COALESCE(fdl.amount_rnr, 0) > 0
              AND UPPER(COALESCE(fdl.state, '')) IN ('EXECUTED', 'RELEASED', 'SETTLED', 'RECONCILED')
          )
        ) INTO v_rnr_settled;
        v_rr_cleared := COALESCE(v_rnr_settled, FALSE);
      ELSE
        v_rr_cleared := TRUE;
      END IF;
    ELSE
      v_rr_cleared := TRUE;
    END IF;
  END IF;

  -- 10. Stage-II Forest Clearance (edx.exchange)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'edx' AND table_name = 'exchange') THEN
    SELECT EXISTS (
      SELECT 1 FROM edx.exchange ex
      WHERE ex.entity_id = p_proposal_id::text
        AND ex.exchange_type IN ('FCA_STAGE_II', 'FOREST_STAGE2')
        AND ex.outcome_code = 'APPROVED'
    ) INTO v_forest_stage2;
  END IF;

  -- 11. Mode-split Gate Evaluation
  IF v_mode_id = 1 THEN
    IF NOT v_s11 THEN v_blockers := array_append(v_blockers, 'S11_GAZETTE_NOT_PUBLISHED'); END IF;
    IF NOT v_award THEN v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED'); END IF;
    IF NOT v_window THEN v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN'); END IF;
    IF v_grv_count > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING'); END IF;
    IF v_active_encr > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT'); END IF;
    IF NOT v_freeze_captured THEN v_blockers := array_append(v_blockers, 'FREEZE_BASELINE_MISSING'); END IF;
    v_can_dispatch := (v_award AND v_window AND v_grv_count = 0 AND v_s11 AND v_active_encr = 0 AND v_freeze_captured);

  ELSIF v_mode_id = 2 THEN
    IF NOT v_award THEN v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED'); END IF;
    IF NOT v_window THEN v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN'); END IF;
    IF v_grv_count > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING'); END IF;
    IF v_active_encr > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT'); END IF;
    IF NOT v_payment OR NOT v_rr_cleared THEN v_blockers := array_append(v_blockers, 'SECTION_38_DEPOSIT_PENDING'); END IF;
    v_can_dispatch := (v_award AND v_window AND v_grv_count = 0 AND v_active_encr = 0 AND v_payment AND v_rr_cleared);

  ELSIF v_mode_id = 6 THEN
    IF NOT v_deed THEN v_blockers := array_append(v_blockers, 'DEED_NOT_EXECUTED'); END IF;
    IF NOT v_payment THEN v_blockers := array_append(v_blockers, 'DISBURSEMENT_NOT_RECORDED'); END IF;
    IF v_grv_count > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING'); END IF;
    IF v_active_encr > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT'); END IF;
    v_can_dispatch := (v_deed AND v_payment AND v_grv_count = 0 AND v_active_encr = 0);

  ELSIF v_mode_id IN (3, 4) THEN
    IF NOT v_deed THEN v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED'); END IF;
    IF v_grv_count > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING'); END IF;
    IF v_active_encr > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT'); END IF;
    v_can_dispatch := (v_deed AND v_grv_count = 0 AND v_active_encr = 0);

  ELSIF v_mode_id = 5 THEN
    IF NOT v_deed THEN v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED'); END IF;
    IF NOT v_forest_stage2 THEN v_blockers := array_append(v_blockers, 'STAGE_II_FOREST_CLEARANCE_PENDING'); END IF;
    IF v_grv_count > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING'); END IF;
    IF v_active_encr > 0 THEN v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT'); END IF;
    v_can_dispatch := (v_deed AND v_forest_stage2 AND v_grv_count = 0 AND v_active_encr = 0);

  ELSE
    v_blockers := array_append(v_blockers, 'UNSUPPORTED_ACQUISITION_MODE');
    v_can_dispatch := FALSE;
  END IF;

  RETURN QUERY SELECT
    v_can_dispatch,
    v_mode_id,
    CASE v_mode_id
      WHEN 1 THEN 'CBA (A&D) Act'::VARCHAR(50)
      WHEN 2 THEN 'RFCTLARR Act'::VARCHAR(50)
      WHEN 6 THEN 'Direct Purchase'::VARCHAR(50)
      WHEN 3 THEN 'Govt Transfer'::VARCHAR(50)
      WHEN 4 THEN 'Govt Lease'::VARCHAR(50)
      WHEN 5 THEN 'Forest Diversion'::VARCHAR(50)
      ELSE 'Unknown'::VARCHAR(50)
    END,
    v_award,
    v_window,
    v_grv_count,
    v_deed,
    v_payment,
    v_s11,
    v_active_encr,
    v_freeze_captured,
    v_form_ii,
    v_rr_cleared,
    v_blockers;
END;
$$ LANGUAGE plpgsql STABLE;

COMMENT ON FUNCTION possession.check_unlock_gate(UUID) IS
  'M107: Canonical UPPER_SNAKE_CASE version of M101 mode-aware 7-point CBA / RFCTLARR s38 / Direct Purchase unlock gate.';


-- 10.2 disbursement.check_convergence(UUID) (preserves M105 BR-63 UNVERIFIED guard, UPPER_SNAKE_CASE literals)
CREATE OR REPLACE FUNCTION disbursement.check_convergence(p_order_id uuid)
RETURNS TABLE (
  can_proceed     BOOLEAN,
  order_type      VARCHAR(12),
  payee_pan       VARCHAR(4),
  lines_total     INT,
  lines_passing   INT,
  failures        TEXT[],
  needs_tribunal  BOOLEAN,
  tribunal_lines  INT
) AS $$
DECLARE
  v_failures       TEXT[] := '{}';
  v_pass           INT    := 0;
  v_total          INT;
  v_trib           INT    := 0;
  v_pan            VARCHAR(4);
  v_ord            disbursement.order;
  v_line           RECORD;
  v_award          BOOLEAN;
  v_window         BOOLEAN;
  v_possession     BOOLEAN;
  v_rr_approved    BOOLEAN;
  v_disputed       BOOLEAN;
  v_is_land        BOOLEAN;
  v_acq_mode       INT;
  v_plot_sched_ids BIGINT[];
  v_encr_count     INT;
BEGIN
  SELECT * INTO v_ord FROM disbursement.order WHERE order_id = p_order_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT
      FALSE,
      'UNKNOWN'::VARCHAR(12),
      NULL::VARCHAR(4),
      0,
      0,
      ARRAY[format('ORDER_NOT_FOUND: %s', p_order_id)]::TEXT[],
      FALSE,
      0;
    RETURN;
  END IF;

  v_pan := v_ord.payee_pan_last4;

  SELECT COUNT(*) INTO v_total FROM disbursement.order_line WHERE order_id = p_order_id;

  BEGIN
    SELECT ap.acq_mode_id INTO v_acq_mode
    FROM acquisition.acq_proposal ap
    WHERE ap.proposal_id = v_ord.proposal_id;
  EXCEPTION WHEN OTHERS THEN
    v_acq_mode := NULL;
  END;

  FOR v_line IN
    SELECT dol.* FROM disbursement.order_line dol WHERE dol.order_id = p_order_id
  LOOP
    v_award          := FALSE;
    v_window         := TRUE;
    v_possession     := TRUE;
    v_rr_approved    := FALSE;
    v_disputed       := FALSE;
    v_plot_sched_ids := NULL;
    v_encr_count     := 0;
    v_is_land        := v_line.source_module IN ('payroll.compensation', 'payroll.compensation_payroll', 'public.compensation_payroll');

    IF v_is_land THEN
      -- ① M4 payroll approved (fail-closed)
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state IN (''AWARD_PUBLISHED'', ''PUBLISHED'', ''APPROVED'')) FROM payroll.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
        EXECUTE 'SELECT (state = ''AWARD_PUBLISHED'') FROM payroll.compensation WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state IN (''AWARD_PUBLISHED'', ''PUBLISHED'', ''APPROVED'')) FROM public.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSE
        v_award := FALSE;
        v_failures := array_append(v_failures,
          format('PAYROLL_UNAVAILABLE: line %s — payroll tables not found, cannot verify M4 approval', v_line.line_id));
      END IF;

      v_award := COALESCE(v_award, FALSE);
      IF NOT v_award THEN
        v_failures := array_append(v_failures,
          format('LAND_PAYROLL_NOT_APPROVED: line %s', v_line.line_id));
      END IF;

      -- ② 21-day window cleared AND claim not adjudication-pending (BR-63)
      IF v_line.claim_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'claims' AND table_name = 'form_i_claim') THEN
          EXECUTE 'SELECT (fic.state IN (''PAYMENT_ELIGIBLE'',''PAID'',''TRIBUNAL_DEPOSITED'')
                           AND fic.match_status IS DISTINCT FROM ''UNVERIFIED'')
                   FROM claims.form_i_claim fic WHERE fic.id = $1'
          INTO v_window USING v_line.claim_id;

          IF EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'claims' AND table_name = 'grievance' AND column_name = 'resolution_type') THEN
            EXECUTE 'SELECT EXISTS (SELECT 1 FROM claims.grievance g WHERE g.claim_id = $1 AND g.resolution_type = ''DISPUTED'')'
            INTO v_disputed USING v_line.claim_id;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'public' AND table_name = 'form_i_claim') THEN
          EXECUTE 'SELECT (fic.state IN (''PUBLISHED'',''PAID'',''TRIBUNAL_DEPOSITED'',''APPROVED_FOR_COMPENSATION'')
                           AND fic.match_status IS DISTINCT FROM ''UNVERIFIED'')
                   FROM public.form_i_claim fic WHERE fic.id = $1'
          INTO v_window USING v_line.claim_id;
        END IF;

        v_window := COALESCE(v_window, FALSE);
        IF COALESCE(v_disputed, FALSE) THEN
          v_trib := v_trib + 1;
        ELSIF NOT v_window THEN
          v_failures := array_append(v_failures,
            format('PUBLIC_WINDOW_NOT_CLEARED: line %s', v_line.line_id));
        END IF;
      END IF;

      -- ③ Pillar 3 Possession / Deed / Encroachment (mode-aware)
      IF v_line.covers_land THEN
        IF v_line.plots IS NOT NULL AND jsonb_array_length(v_line.plots::jsonb) > 0 THEN
          SELECT array_agg(CAST(elem->>'schedule_id' AS BIGINT))
          INTO v_plot_sched_ids
          FROM jsonb_array_elements(v_line.plots::jsonb) AS elem
          WHERE elem->>'schedule_id' IS NOT NULL;
        END IF;

        IF v_acq_mode IS DISTINCT FROM 6
           AND EXISTS (SELECT 1 FROM information_schema.tables
                       WHERE table_schema = 'possession' AND table_name = 'encroachment') THEN
          IF v_plot_sched_ids IS NOT NULL AND array_length(v_plot_sched_ids, 1) > 0 THEN
            SELECT COUNT(*)::INT INTO v_encr_count
            FROM possession.encroachment pe
            WHERE pe.proposal_id = v_ord.proposal_id
              AND pe.eviction_status NOT IN ('DEMOLISHED_VACATED', 'CLOSED')
              AND (pe.schedule_id IS NULL OR pe.schedule_id = ANY(v_plot_sched_ids));
          ELSE
            SELECT COUNT(*)::INT INTO v_encr_count
            FROM possession.encroachment pe
            WHERE pe.proposal_id = v_ord.proposal_id
              AND pe.eviction_status NOT IN ('DEMOLISHED_VACATED', 'CLOSED');
          END IF;

          IF v_encr_count > 0 THEN
            v_possession := FALSE;
            v_failures := array_append(v_failures,
              format('ENCROACHMENT_ACTIVE_BLOCKER: line %s', v_line.line_id));
          END IF;
        END IF;

        IF v_acq_mode = 6 THEN
          DECLARE v_deed_done BOOLEAN := FALSE;
          BEGIN
            SELECT (ap.deed_reg_no IS NOT NULL AND length(btrim(ap.deed_reg_no)) > 0)
            INTO v_deed_done
            FROM acquisition.acq_proposal ap
            WHERE ap.proposal_id = v_ord.proposal_id;
          EXCEPTION WHEN OTHERS THEN
            v_deed_done := FALSE;
          END;

          v_possession := COALESCE(v_deed_done, FALSE);
          IF NOT v_possession THEN
            v_failures := array_append(v_failures,
              format('DEED_NOT_REGISTERED: line %s — Direct Purchase requires deed_reg_no before payment', v_line.line_id));
          END IF;

        ELSIF v_acq_mode = 2 THEN
          IF v_encr_count = 0 THEN
            v_possession := TRUE;
          END IF;

        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'possession' AND table_name = 'record') THEN
          IF v_line.plots IS NOT NULL AND jsonb_array_length(v_line.plots::jsonb) > 0 THEN
            IF v_plot_sched_ids IS NOT NULL AND array_length(v_plot_sched_ids, 1) > 0 THEN
              SELECT (
                v_encr_count = 0
                AND EXISTS (
                  SELECT 1 FROM possession.record pr
                  WHERE pr.proposal_id = v_ord.proposal_id
                    AND pr.status = 'SIGNED_LOCKED'
                    AND pr.superseded_by IS NULL
                    AND pr.schedule_ids @> v_plot_sched_ids
                )
              ) INTO v_possession;
            ELSE
              v_possession := FALSE;
              v_failures := array_append(v_failures,
                format('POSSESSION_SCHEDULE_MISSING: line %s — plots array has no schedule_id values', v_line.line_id));
            END IF;
          ELSE
            SELECT (
              v_encr_count = 0
              AND EXISTS (
                SELECT 1 FROM possession.record pr
                WHERE pr.proposal_id = v_ord.proposal_id
                  AND pr.status = 'SIGNED_LOCKED'
                  AND pr.superseded_by IS NULL
              )
            ) INTO v_possession;
          END IF;

          IF NOT v_possession AND v_encr_count = 0 THEN
            v_failures := array_append(v_failures,
              format('POSSESSION_NOT_PROVEN: line %s', v_line.line_id));
          END IF;

        ELSE
          v_possession := FALSE;
          v_failures := array_append(v_failures,
            format('POSSESSION_UNAVAILABLE: line %s — possession.record table not found', v_line.line_id));
        END IF;
      END IF;

    ELSIF v_line.source_module = 'rnr.payroll' THEN
      -- ① M7 R&R payroll approved
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'rnr' AND table_name = 'payroll') THEN
        SELECT (rp.state IN ('RNR_AWARD_APPROVED', 'APPROVED', 'PUBLISHED'))
        INTO v_rr_approved
        FROM rnr.payroll rp WHERE rp.id = v_line.payroll_id;
      ELSE
        v_rr_approved := FALSE;
        v_failures := array_append(v_failures,
          format('RNR_PAYROLL_UNAVAILABLE: line %s — rnr.payroll table not found', v_line.line_id));
      END IF;

      v_rr_approved := COALESCE(v_rr_approved, FALSE);
      IF NOT v_rr_approved THEN
        v_failures := array_append(v_failures,
          format('RNR_PAYROLL_NOT_APPROVED: line %s', v_line.line_id));
      END IF;

      -- ② Census locked (if paf_id present)
      IF v_line.paf_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'paf' AND table_name = 'paf_family') THEN
          IF NOT EXISTS (
            SELECT 1 FROM paf.paf_family WHERE paf_id = v_line.paf_id AND census_state = 'LOCKED'
          ) THEN
            v_failures := array_append(v_failures,
              format('CENSUS_NOT_LOCKED: line %s', v_line.line_id));
          END IF;
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'paf' AND table_name = 'family') THEN
          IF NOT EXISTS (
            SELECT 1 FROM paf.family WHERE paf_id = v_line.paf_id AND census_state = 'LOCKED'
          ) THEN
            v_failures := array_append(v_failures,
              format('CENSUS_NOT_LOCKED: line %s', v_line.line_id));
          END IF;
        END IF;
      END IF;
    END IF;

    IF (
      (v_is_land AND v_award AND v_window AND v_possession)
      OR
      (NOT v_is_land AND v_rr_approved)
    ) THEN
      v_pass := v_pass + 1;
    END IF;
  END LOOP;

  RETURN QUERY SELECT
    (array_length(v_failures, 1) IS NULL AND v_total > 0),
    v_ord.order_type::VARCHAR(12),
    v_pan,
    v_total,
    v_pass,
    v_failures,
    (v_trib > 0),
    v_trib;
END;
$$ LANGUAGE plpgsql STABLE;

COMMENT ON FUNCTION disbursement.check_convergence(uuid) IS
  'M107: Canonical UPPER_SNAKE_CASE version of M105 convergence gate preserving BR-63 UNVERIFIED guard and RFCTLARR s38 exemptions.';


-- 10.3 payroll.get_eligible_shares(UUID) (preserves M93 body, replaces 'Rejected' -> 'REJECTED')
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
  SELECT
    CASE
      WHEN ap.acq_mode_id = 1 THEN COALESCE(ap.gazette_s9_dt, ap.notification_dt, ap.proposal_dt)
      WHEN ap.acq_mode_id = 2 THEN COALESCE(ap.s19_notified_dt, ap.notification_dt, ap.proposal_dt)
      ELSE NULL
    END
  INTO v_esc_date
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  RETURN QUERY
  SELECT
    COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT)::TEXT AS share_reg_id,
    COALESCE(lo.owner_id::TEXT, sr.owner_id::TEXT, c.citizen_id_hash, 'OWNER_' || ps.schedule_id::TEXT)::VARCHAR(64) AS owner_id,
    COALESCE(lo.full_name, c.claimant_name, 'Plot Landowner (Plot ' || ps.plot_no || ')')::TEXT AS owner_name,
    COALESCE(lo.pan_last4, '0000')::VARCHAR(4) AS pan_last4,
    COALESCE(sr.owner_type, 'INDIVIDUAL')::VARCHAR(20) AS owner_type,
    COALESCE(c.payee_type, 'INDIVIDUAL')::VARCHAR(20) AS payee_type,
    ps.plot_no::VARCHAR(30) AS plot_no,
    ps.mouza_lgd::BIGINT AS mouza_lgd,
    COALESCE(kh.khatian_no, 'KH-' || COALESCE(ps.jl_no, '1'))::VARCHAR(20) AS khatian_no,
    COALESCE(ks.share_acres, c.own_share_acres, ps.to_be_acquired_area)::NUMERIC(12,4) AS share_acres,
    COALESCE(sr.share_status, 'ELIGIBLE')::VARCHAR(20) AS share_status,
    c.id::TEXT AS claim_id,
    COALESCE(c.opted_monetary_in_lieu_of_employment, FALSE)::BOOLEAN AS monetary_in_lieu,
    EXISTS (
      SELECT 1 FROM payroll.compensation_payroll_line pcl
      JOIN payroll.compensation_payroll cp ON pcl.payroll_id = cp.id
      WHERE pcl.share_reg_id = COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT)
        AND cp.state != 'REJECTED'
    )::BOOLEAN AS already_in_payroll,
    v_esc_date::DATE AS escalation_from
  FROM acquisition.plot_schedule ps
  LEFT JOIN claims.share_register sr
    ON sr.schedule_id = ps.schedule_id AND sr.proposal_id = ps.proposal_id
  LEFT JOIN master.khatian kh
    ON kh.khatian_id = sr.khatian_id
  LEFT JOIN master.khatian_share ks
    ON ks.share_id = sr.share_id
  LEFT JOIN master.land_owner lo
    ON lo.owner_id = sr.owner_id
  LEFT JOIN LATERAL (
    SELECT c1.*
    FROM claims.form_i_claim c1
    WHERE (c1.share_reg_id IS NOT NULL AND c1.share_reg_id = sr.share_reg_id)
       OR (sr.claim_id IS NOT NULL AND c1.id = sr.claim_id)
       OR c1.plot_id = ps.schedule_id::TEXT
    ORDER BY c1.entry_ts DESC NULLS LAST
    LIMIT 1
  ) c ON TRUE
  WHERE ps.proposal_id = p_proposal_id
  ORDER BY ps.plot_no;
END;
$$ LANGUAGE plpgsql STABLE;


-- 10.4 payroll.check_double_award(TEXT) (preserves M77 signature, replaces AwardPublished/CmdSanction)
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
    AND cp.state IN ('AWARD_PUBLISHED', 'CMD_SANCTION')
  LIMIT 1;
$$ LANGUAGE SQL STABLE;

COMMENT ON FUNCTION payroll.check_double_award IS
  'M107: Canonical UPPER_SNAKE_CASE anti-duplication guard checking compensation_payroll in AWARD_PUBLISHED or CMD_SANCTION.';


-- 10.5 rnr.get_payroll_builder_data(UUID) (preserves M37 signature, replaces PascalCase states)
CREATE OR REPLACE FUNCTION rnr.get_payroll_builder_data(p_proposal_id UUID)
RETURNS TABLE (
  paf_id              TEXT,
  family_head_name    VARCHAR(200),
  pan_last4           VARCHAR(4),
  category            VARCHAR(20),
  owner_id            VARCHAR(64),
  is_female_headed    BOOLEAN,
  has_disabled        BOOLEAN,
  is_bpl              BOOLEAN,
  sc_st_obc           VARCHAR(20),
  asset_count         INT,
  estimated_value     NUMERIC(18,2),
  flagged_count       INT,
  already_in_payroll  BOOLEAN
) AS $$
  SELECT
    pf.paf_id,
    pf.family_head_name,
    pf.pan_last4,
    pf.category,
    NULL::VARCHAR(64) as owner_id,
    pf.is_female_headed,
    pf.has_disabled_member,
    pf.is_bpl,
    pf.sc_st_obc,
    COUNT(pa.asset_id)::int as asset_count,
    COALESCE(SUM(
      CASE
        WHEN pa.asset_type IN (SELECT asset_type FROM master.asset_type WHERE is_other = TRUE)
             OR pa.asset_type IN (SELECT asset_type_id FROM master.asset_type WHERE is_other = TRUE)
        THEN 0
        ELSE pa.quantity * COALESCE(sr.rate_per_unit, 0)
      END
    ), 0) as estimated_value,
    COUNT(pa.asset_id) FILTER (WHERE pa.freeze_status = 'FLAGGED')::int as flagged_count,
    EXISTS (
      SELECT 1 FROM rnr.payroll_line rnl
      JOIN rnr.payroll rp ON rnl.payroll_id = rp.id
      WHERE rnl.paf_id = pf.paf_id
        AND rp.state IN (
          'RNR_AWARD_APPROVED',
          'CMD_SANCTION',
          'HQ_VETTING',
          'DIRECTOR_CONSENT',
          'AREA_VETTING',
          'UNIT_SUBMITTED'
        )
    ) as already_in_payroll
  FROM paf.paf_family pf
  LEFT JOIN paf.paf_asset pa ON pf.paf_id = pa.paf_id AND pa.asset_state = 'ACTIVE'
  LEFT JOIN master.sor_rate sr ON (pa.asset_type = sr.rate_code OR pa.asset_type = sr.asset_type_id)
    AND sr.effective_from <= CURRENT_DATE
    AND (sr.effective_to IS NULL OR sr.effective_to >= CURRENT_DATE)
  WHERE pf.proposal_id = p_proposal_id
    AND pf.census_state = 'LOCKED'
    AND pf.pan_verified = TRUE
    AND pf.superseded_by IS NULL
  GROUP BY pf.paf_id, pf.family_head_name, pf.pan_last4, pf.category,
    pf.is_female_headed, pf.has_disabled_member, pf.is_bpl, pf.sc_st_obc
  ORDER BY pf.family_head_name;
$$ LANGUAGE SQL STABLE;


-- ───────────────────────────────────────────────────────────────────────────────
-- 11. POST-MIGRATION ASSERTIONS (FAIL-LOUD VERIFICATION)
-- ───────────────────────────────────────────────────────────────────────────────
DO $verify$
DECLARE
  v_bad_rows INT;
  v_fn_def   TEXT;
BEGIN
  -- 11.1 Entity & spine columns must have zero lowercase letters in state codes
  SELECT
    (SELECT COUNT(*) FROM rnr.payroll WHERE state <> UPPER(state) OR state ~ '[a-z]')
    + (SELECT COUNT(*) FROM payroll.compensation_payroll WHERE state <> UPPER(state) OR state ~ '[a-z]')
    + (SELECT COUNT(*) FROM claims.form_i_claim WHERE state IS NOT NULL AND (state <> UPPER(state) OR state ~ '[a-z]'))
    + (SELECT COUNT(*) FROM acquisition.acq_proposal WHERE overall_status <> UPPER(overall_status) OR overall_status ~ '[a-z]')
    + (SELECT COUNT(*) FROM public.process WHERE state <> UPPER(state) OR state ~ '[a-z]')
    + (SELECT COUNT(*) FROM public.workflow_action WHERE from_state <> UPPER(from_state) OR from_state ~ '[a-z]' OR to_state <> UPPER(to_state) OR to_state ~ '[a-z]')
    + (SELECT COUNT(*) FROM public.document_template_signature WHERE workflow_state IS NOT NULL AND (workflow_state <> UPPER(workflow_state) OR workflow_state ~ '[a-z]'))
    + (SELECT COUNT(*) FROM public.document_instance WHERE state IS NOT NULL AND (state <> UPPER(state) OR state ~ '[a-z]'))
    + (SELECT COUNT(*) FROM public.checklist_submission WHERE state IS NOT NULL AND (state <> UPPER(state) OR state ~ '[a-z]'))
    + (SELECT COUNT(*) FROM public.timeline_event WHERE (from_phase IS NOT NULL AND (from_phase <> UPPER(from_phase) OR from_phase ~ '[a-z]')) OR (to_phase IS NOT NULL AND (to_phase <> UPPER(to_phase) OR to_phase ~ '[a-z]')))
    + (SELECT COUNT(*) FROM master.checklist_requirement_rule WHERE stage_code IS NOT NULL AND (stage_code <> UPPER(stage_code) OR stage_code ~ '[a-z]'))
  INTO v_bad_rows;

  IF v_bad_rows > 0 THEN
    RAISE EXCEPTION 'M107 verification failed: % non-UPPER_SNAKE_CASE state row(s) remain (process=%, action=%, proposal=%, comp=%, rnr=%).',
      v_bad_rows,
      (SELECT COALESCE(string_agg(DISTINCT state, ', '), 'none') FROM public.process WHERE state <> UPPER(state) OR state ~ '[a-z]'),
      (SELECT COALESCE(string_agg(DISTINCT v, ', '), 'none') FROM (SELECT from_state AS v FROM public.workflow_action WHERE from_state <> UPPER(from_state) OR from_state ~ '[a-z]' UNION SELECT to_state FROM public.workflow_action WHERE to_state <> UPPER(to_state) OR to_state ~ '[a-z]') s),
      (SELECT COALESCE(string_agg(DISTINCT overall_status, ', '), 'none') FROM acquisition.acq_proposal WHERE overall_status <> UPPER(overall_status) OR overall_status ~ '[a-z]'),
      (SELECT COALESCE(string_agg(DISTINCT state, ', '), 'none') FROM payroll.compensation_payroll WHERE state <> UPPER(state) OR state ~ '[a-z]'),
      (SELECT COALESCE(string_agg(DISTINCT state, ', '), 'none') FROM rnr.payroll WHERE state <> UPPER(state) OR state ~ '[a-z]');
  END IF;

  -- 11.2 Assert BR-63 UNVERIFIED guard & UPPER_SNAKE_CASE literals in check_convergence
  SELECT pg_get_functiondef(p.oid)
    INTO v_fn_def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'disbursement' AND p.proname = 'check_convergence'
   LIMIT 1;

  IF v_fn_def IS NULL OR position('AWARD_PUBLISHED' IN v_fn_def) = 0 OR position('UNVERIFIED' IN v_fn_def) = 0 THEN
    RAISE EXCEPTION 'M107 verification failed: disbursement.check_convergence missing AWARD_PUBLISHED or BR-63 UNVERIFIED check.';
  END IF;

  -- 11.3 Assert possession.check_unlock_gate uses AWARD_PUBLISHED and RNR_AWARD_APPROVED
  SELECT pg_get_functiondef(p.oid)
    INTO v_fn_def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'possession' AND p.proname = 'check_unlock_gate'
   LIMIT 1;

  IF v_fn_def IS NULL OR position('AWARD_PUBLISHED' IN v_fn_def) = 0 OR position('RNR_AWARD_APPROVED' IN v_fn_def) = 0 THEN
    RAISE EXCEPTION 'M107 verification failed: possession.check_unlock_gate missing canonical UPPER_SNAKE_CASE literals.';
  END IF;

  RAISE NOTICE 'M107 verification PASSED: 0 mixed-case workflow states remain across tables and gate functions.';
END;
$verify$;

COMMIT;
