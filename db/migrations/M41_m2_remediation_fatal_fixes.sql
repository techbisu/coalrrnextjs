-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M41: M2 REMEDIATION PHASE 1 (FATAL RUNTIME FIXES)
-- ═══════════════════════════════════════════════════════════════════════════
--
-- FIXES INCLUDED:
--   1. Finding #1: acquisition.plot_schedule_history SCD2 trigger crash fix.
--      - Adds 8 missing columns to acquisition.plot_schedule_history matching
--        the current acquisition.plot_schedule schema:
--          * plot_id                   BIGINT
--          * annexure_result           VARCHAR(1)
--          * annexure_b_exhausted_area NUMERIC(12,4)
--          * annexure_b_fully_consumed BOOLEAN
--          * annexure_b_source_mine    VARCHAR(30)
--          * annexure_c_available_area NUMERIC(12,4)
--          * annexure_verified_by      VARCHAR(64)
--          * annexure_verified_ts      BIGINT
--      - Redefines acquisition.plot_schedule_audit_trigger() with explicit
--        column mapping in INSERT and VALUES clauses (no NEW.* / OLD.*) to
--        eliminate any column count or ordering mismatch crashes.
--      - Replaces trigger trg_plot_schedule_audit on acquisition.plot_schedule.
--
--   2. Finding #10: Seed canonical workflow transitions and purge legacy rows.
--      - Deletes legacy rows from public.workflow_transitions where
--        workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6').
--      - Seeds complete forward, return, and terminal transitions for the 3
--        canonical workflow state machines:
--          * LAND_SCHEDULE_CBA       (23 states: 39 transitions)
--          * LAND_SCHEDULE_DP        (19 states: 36 transitions)
--          * LAND_SCHEDULE_RFCTLARR  (17 states: 30 transitions)
--      - Uses ON CONFLICT (workflow_code, transition_name) DO UPDATE for idempotency.
--
--   3. Verification Block:
--      - DO $$ block verifying column existence, legacy purge, and canonical transition counts.
--
-- All operations are idempotent — safe to re-run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. FIX PLOT_SCHEDULE_HISTORY SCD2 AUDIT TRIGGER CRASH (Finding #1)
-- ═══════════════════════════════════════════════════════════════════════════

-- 1.1 Add 8 missing columns to history table to mirror plot_schedule
ALTER TABLE acquisition.plot_schedule_history
  ADD COLUMN IF NOT EXISTS plot_id BIGINT,
  ADD COLUMN IF NOT EXISTS annexure_result VARCHAR(1),
  ADD COLUMN IF NOT EXISTS annexure_b_exhausted_area NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS annexure_b_fully_consumed BOOLEAN,
  ADD COLUMN IF NOT EXISTS annexure_b_source_mine VARCHAR(30),
  ADD COLUMN IF NOT EXISTS annexure_c_available_area NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS annexure_verified_by VARCHAR(64),
  ADD COLUMN IF NOT EXISTS annexure_verified_ts BIGINT;

-- 1.2 Redefine audit trigger function with 100% explicit column list
CREATE OR REPLACE FUNCTION acquisition.plot_schedule_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO acquisition.plot_schedule_history (
      history_id,
      sys_action,
      sys_timestamp,
      schedule_id,
      proposal_id,
      plot_no,
      mouza_lgd,
      jl_no,
      to_be_acquired_area,
      acq_status,
      remarks,
      entry_by,
      updt_by,
      entry_ts,
      updt_ts,
      del_ts,
      scheme_cd,
      plot_ty,
      plot_number,
      bata_no,
      opt_plot_ty,
      opt_plot,
      opt_bata,
      state_lgd,
      district_lgd,
      block_lgd,
      ps_lgd,
      poss_proposal_id,
      poss_status,
      poss_remarks,
      total_poss_area,
      to_be_acquired_area_rm,
      total_poss_area_rm,
      total_ror_area,
      plot_id,
      annexure_result,
      annexure_b_exhausted_area,
      annexure_b_fully_consumed,
      annexure_b_source_mine,
      annexure_c_available_area,
      annexure_verified_by,
      annexure_verified_ts
    ) VALUES (
      nextval('acquisition.plot_schedule_history_history_id_seq'),
      'UPDATE',
      NOW(),
      OLD.schedule_id,
      OLD.proposal_id,
      OLD.plot_no,
      OLD.mouza_lgd,
      OLD.jl_no,
      OLD.to_be_acquired_area,
      OLD.acq_status,
      OLD.remarks,
      OLD.entry_by,
      OLD.updt_by,
      OLD.entry_ts,
      OLD.updt_ts,
      OLD.del_ts,
      OLD.scheme_cd,
      OLD.plot_ty,
      OLD.plot_number,
      OLD.bata_no,
      OLD.opt_plot_ty,
      OLD.opt_plot,
      OLD.opt_bata,
      OLD.state_lgd,
      OLD.district_lgd,
      OLD.block_lgd,
      OLD.ps_lgd,
      OLD.poss_proposal_id,
      OLD.poss_status,
      OLD.poss_remarks,
      OLD.total_poss_area,
      OLD.to_be_acquired_area_rm,
      OLD.total_poss_area_rm,
      OLD.total_ror_area,
      OLD.plot_id,
      OLD.annexure_result,
      OLD.annexure_b_exhausted_area,
      OLD.annexure_b_fully_consumed,
      OLD.annexure_b_source_mine,
      OLD.annexure_c_available_area,
      OLD.annexure_verified_by,
      OLD.annexure_verified_ts
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO acquisition.plot_schedule_history (
      history_id,
      sys_action,
      sys_timestamp,
      schedule_id,
      proposal_id,
      plot_no,
      mouza_lgd,
      jl_no,
      to_be_acquired_area,
      acq_status,
      remarks,
      entry_by,
      updt_by,
      entry_ts,
      updt_ts,
      del_ts,
      scheme_cd,
      plot_ty,
      plot_number,
      bata_no,
      opt_plot_ty,
      opt_plot,
      opt_bata,
      state_lgd,
      district_lgd,
      block_lgd,
      ps_lgd,
      poss_proposal_id,
      poss_status,
      poss_remarks,
      total_poss_area,
      to_be_acquired_area_rm,
      total_poss_area_rm,
      total_ror_area,
      plot_id,
      annexure_result,
      annexure_b_exhausted_area,
      annexure_b_fully_consumed,
      annexure_b_source_mine,
      annexure_c_available_area,
      annexure_verified_by,
      annexure_verified_ts
    ) VALUES (
      nextval('acquisition.plot_schedule_history_history_id_seq'),
      'DELETE',
      NOW(),
      OLD.schedule_id,
      OLD.proposal_id,
      OLD.plot_no,
      OLD.mouza_lgd,
      OLD.jl_no,
      OLD.to_be_acquired_area,
      OLD.acq_status,
      OLD.remarks,
      OLD.entry_by,
      OLD.updt_by,
      OLD.entry_ts,
      OLD.updt_ts,
      OLD.del_ts,
      OLD.scheme_cd,
      OLD.plot_ty,
      OLD.plot_number,
      OLD.bata_no,
      OLD.opt_plot_ty,
      OLD.opt_plot,
      OLD.opt_bata,
      OLD.state_lgd,
      OLD.district_lgd,
      OLD.block_lgd,
      OLD.ps_lgd,
      OLD.poss_proposal_id,
      OLD.poss_status,
      OLD.poss_remarks,
      OLD.total_poss_area,
      OLD.to_be_acquired_area_rm,
      OLD.total_poss_area_rm,
      OLD.total_ror_area,
      OLD.plot_id,
      OLD.annexure_result,
      OLD.annexure_b_exhausted_area,
      OLD.annexure_b_fully_consumed,
      OLD.annexure_b_source_mine,
      OLD.annexure_c_available_area,
      OLD.annexure_verified_by,
      OLD.annexure_verified_ts
    );
    RETURN OLD;
  ELSIF TG_OP = 'INSERT' THEN
    INSERT INTO acquisition.plot_schedule_history (
      history_id,
      sys_action,
      sys_timestamp,
      schedule_id,
      proposal_id,
      plot_no,
      mouza_lgd,
      jl_no,
      to_be_acquired_area,
      acq_status,
      remarks,
      entry_by,
      updt_by,
      entry_ts,
      updt_ts,
      del_ts,
      scheme_cd,
      plot_ty,
      plot_number,
      bata_no,
      opt_plot_ty,
      opt_plot,
      opt_bata,
      state_lgd,
      district_lgd,
      block_lgd,
      ps_lgd,
      poss_proposal_id,
      poss_status,
      poss_remarks,
      total_poss_area,
      to_be_acquired_area_rm,
      total_poss_area_rm,
      total_ror_area,
      plot_id,
      annexure_result,
      annexure_b_exhausted_area,
      annexure_b_fully_consumed,
      annexure_b_source_mine,
      annexure_c_available_area,
      annexure_verified_by,
      annexure_verified_ts
    ) VALUES (
      nextval('acquisition.plot_schedule_history_history_id_seq'),
      'INSERT',
      NOW(),
      NEW.schedule_id,
      NEW.proposal_id,
      NEW.plot_no,
      NEW.mouza_lgd,
      NEW.jl_no,
      NEW.to_be_acquired_area,
      NEW.acq_status,
      NEW.remarks,
      NEW.entry_by,
      NEW.updt_by,
      NEW.entry_ts,
      NEW.updt_ts,
      NEW.del_ts,
      NEW.scheme_cd,
      NEW.plot_ty,
      NEW.plot_number,
      NEW.bata_no,
      NEW.opt_plot_ty,
      NEW.opt_plot,
      NEW.opt_bata,
      NEW.state_lgd,
      NEW.district_lgd,
      NEW.block_lgd,
      NEW.ps_lgd,
      NEW.poss_proposal_id,
      NEW.poss_status,
      NEW.poss_remarks,
      NEW.total_poss_area,
      NEW.to_be_acquired_area_rm,
      NEW.total_poss_area_rm,
      NEW.total_ror_area,
      NEW.plot_id,
      NEW.annexure_result,
      NEW.annexure_b_exhausted_area,
      NEW.annexure_b_fully_consumed,
      NEW.annexure_b_source_mine,
      NEW.annexure_c_available_area,
      NEW.annexure_verified_by,
      NEW.annexure_verified_ts
    );
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

-- 1.3 Ensure trigger is created/replaced on acquisition.plot_schedule
DROP TRIGGER IF EXISTS trg_plot_schedule_audit ON acquisition.plot_schedule;
CREATE TRIGGER trg_plot_schedule_audit
  AFTER INSERT OR UPDATE OR DELETE ON acquisition.plot_schedule
  FOR EACH ROW
  EXECUTE FUNCTION acquisition.plot_schedule_audit_trigger();

COMMENT ON FUNCTION acquisition.plot_schedule_audit_trigger IS
  'SCD2 audit trigger: captures exact before/after row snapshots in acquisition.plot_schedule_history.
   M41 fix: explicitly names all 39 audited columns to prevent crash on table column divergence.';


-- ═══════════════════════════════════════════════════════════════════════════
-- 2. PURGE LEGACY WORKFLOW TRANSITIONS & SEED CANONICAL MACHINES (Finding #10)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Purge retired legacy machines (LAND_SCHEDULE_1/2/6)
DELETE FROM public.workflow_transitions
WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6');

-- 2.2 Seed canonical workflow transitions for LAND_SCHEDULE_CBA (23 states)
INSERT INTO public.workflow_transitions (
  transition_id, workflow_code, transition_name, label, from_state, to_state,
  required_role, guard_key, is_active, sort_order, entry_by, updt_by,
  routing_type, target_options_source, allow_self, max_recipients, require_justification, allow_recommendations
) VALUES
  -- Initial Unit & Verification Chain
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_submit_for_unit', 'Submit for Unit Title Search & Survey', 'Drafting', 'UnitSubmitted', 'surveyor', 'ChecklistFullySatisfied', true, 10, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_forward_for_cross_colliery', 'Forward for Cross-Colliery Verification & Form-VII', 'UnitSubmitted', 'CrossCollieryVerification', 'unit_office', NULL, true, 15, 'system', 'system', 'MULTI_TARGET', 'adjacent_mine_cds', false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_skip_cross_colliery', 'Reconcile Directly (No Adjacent Mines)', 'UnitSubmitted', 'Reconciled', 'unit_office', 'ChecklistFullySatisfied', true, 16, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_complete_cross_colliery', 'Complete Cross-Colliery Verification', 'CrossCollieryVerification', 'Reconciled', 'adjacent_mine_office', 'ChecklistFullySatisfied', true, 20, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_to_unit_from_cross_colliery', 'Return to Unit (Overlap / Boundary Defect)', 'CrossCollieryVerification', 'UnitSubmitted', 'adjacent_mine_office', NULL, true, 25, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_submit_to_area', 'Submit to Area Office for Vetting', 'Reconciled', 'AreaVetting', 'unit_office', 'ChecklistFullySatisfied', true, 30, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_reopen_drafting_from_reconciled', 'Return to Drafting for Revision', 'Reconciled', 'Drafting', 'unit_office', NULL, true, 35, 'system', 'system', 'FORCED', NULL, false, 1, true, true),

  -- Area Vetting & Governance
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_from_area_to_reconciled', 'Return to Unit for Discrepancy Rectification', 'AreaVetting', 'Reconciled', 'area_office', NULL, true, 40, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_forward_to_hq', 'Forward to HQ Vetting', 'AreaVetting', 'HqVetting', 'area_office', 'WithinProjectBaseline', true, 45, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_escalate_to_board', 'Escalate to Board (Limit Breached)', 'AreaVetting', 'BoardEscalation', 'area_office', 'BaselineBreached', true, 50, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_reject_from_area', 'Reject Proposal at Area Level', 'AreaVetting', 'Rejected', 'area_office', NULL, true, 55, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_resolve_board_escalation', 'Board Approval Granted / Return to Area Vetting', 'BoardEscalation', 'AreaVetting', 'board', NULL, true, 60, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_board_reject', 'Board Rejection', 'BoardEscalation', 'Rejected', 'board', NULL, true, 65, 'system', 'system', 'FORCED', NULL, false, 1, true, true),

  -- HQ Vetting, Consents & Administrative Approval
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_to_area_from_hq', 'Return to Area Office for Clarification', 'HqVetting', 'AreaVetting', 'gm_lre', NULL, true, 70, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_submit_to_directors', 'Submit Physical File to Directors (Dir Tech & Finance)', 'HqVetting', 'DirectorConsentPending', 'gm_lre', 'ParallelReviewsCompleted', true, 75, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_reject_from_hq', 'Reject Proposal at HQ Level', 'HqVetting', 'Rejected', 'gm_lre', NULL, true, 80, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_from_directors', 'Directors Query / Return to HQ Vetting', 'DirectorConsentPending', 'HqVetting', 'gm_lre', NULL, true, 85, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_forward_to_cmd', 'Forward Consented File to CMD', 'DirectorConsentPending', 'CmdSanctionPending', 'gm_lre', NULL, true, 90, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_from_cmd', 'CMD Query / Return to Directors', 'CmdSanctionPending', 'DirectorConsentPending', 'gm_lre', NULL, true, 95, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_record_cmd_sanction', 'Record CMD Sanction (Administrative Approval)', 'CmdSanctionPending', 'AdministrativeApproval', 'gm_lre', NULL, true, 100, 'system', 'system', 'FORCED', NULL, false, 1, false, true),

  -- CBA Act Statutory Gazette Staircase (Sec 4 -> Sec 7 -> Census -> Sec 9 -> Sec 11 -> Mutation -> Published)
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_dispatch_sec4', 'Dispatch Section 4 Notification to MoC via EDX', 'AdministrativeApproval', 'GazetteS4Pending', 'gm_lre', NULL, true, 105, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_sec4_dispatch', 'Recall / Revise Section 4 EDX Dispatch', 'GazetteS4Pending', 'AdministrativeApproval', 'gm_lre', NULL, true, 108, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_record_sec4_gazette', 'Record Section 4 Gazette Publication', 'GazetteS4Pending', 'GazetteS4Published', 'area_office', NULL, true, 110, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_initiate_sec7_prep', 'Initiate Section 7 Data Preparation', 'GazetteS4Published', 'Sec7Preparation', 'area_office', NULL, true, 115, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_to_sec4_published', 'Return for Further Section 4 Inquiry', 'Sec7Preparation', 'GazetteS4Published', 'area_office', NULL, true, 118, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_dispatch_sec7', 'Dispatch Section 7 Notification to MoC via EDX', 'Sec7Preparation', 'GazetteS7Pending', 'gm_lre', NULL, true, 120, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_sec7_dispatch', 'Recall Section 7 Dispatch', 'GazetteS7Pending', 'Sec7Preparation', 'gm_lre', NULL, true, 122, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_record_sec7_gazette', 'Record Section 7 Gazette Publication', 'GazetteS7Pending', 'GazetteS7Published', 'area_office', NULL, true, 125, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_commence_census', 'Commence Socio-Economic Census & Survey', 'GazetteS7Published', 'CensusInProgress', 'area_office', NULL, true, 130, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_to_sec7_from_census', 'Return to Section 7 (Census Defect / Re-survey)', 'CensusInProgress', 'GazetteS7Published', 'area_office', NULL, true, 132, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_dispatch_sec9', 'Complete Census & Dispatch Section 9 to MoC', 'CensusInProgress', 'GazetteS9Pending', 'gm_lre', NULL, true, 135, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_sec9_dispatch', 'Recall Section 9 Dispatch', 'GazetteS9Pending', 'CensusInProgress', 'gm_lre', NULL, true, 138, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_record_sec9_gazette', 'Record Section 9 Gazette Publication (Declaration)', 'GazetteS9Pending', 'GazetteS9Published', 'area_office', NULL, true, 140, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_dispatch_sec11', 'Dispatch Section 11 Notification to MoC via EDX', 'GazetteS9Published', 'GazetteS11Pending', 'gm_lre', NULL, true, 145, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_sec11_dispatch', 'Recall Section 11 Dispatch', 'GazetteS11Pending', 'GazetteS9Published', 'gm_lre', NULL, true, 148, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_record_sec11_gazette', 'Record Section 11 Gazette Publication (Vesting Order)', 'GazetteS11Pending', 'GazetteS11Published', 'area_office', NULL, true, 150, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_apply_mutation', 'Apply for Revenue Land Mutation', 'GazetteS11Published', 'MutationPending', 'area_office', NULL, true, 155, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_return_from_mutation', 'Return Mutation Application for Objection Correction', 'MutationPending', 'GazetteS11Published', 'area_office', NULL, true, 158, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_CBA', 'cba_complete_mutation', 'Record Completed Revenue Mutation & Land Vesting', 'MutationPending', 'Published', 'area_office', NULL, true, 160, 'system', 'system', 'FORCED', NULL, false, 1, false, true)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  guard_key = EXCLUDED.guard_key,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  routing_type = EXCLUDED.routing_type,
  target_options_source = EXCLUDED.target_options_source,
  allow_self = EXCLUDED.allow_self,
  max_recipients = EXCLUDED.max_recipients,
  require_justification = EXCLUDED.require_justification,
  allow_recommendations = EXCLUDED.allow_recommendations,
  updt_ts = NOW();

-- 2.3 Seed canonical workflow transitions for LAND_SCHEDULE_DP (19 states)
INSERT INTO public.workflow_transitions (
  transition_id, workflow_code, transition_name, label, from_state, to_state,
  required_role, guard_key, is_active, sort_order, entry_by, updt_by,
  routing_type, target_options_source, allow_self, max_recipients, require_justification, allow_recommendations
) VALUES
  -- Initial Unit & Verification Chain
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_submit_for_unit', 'Submit for Unit Title Search & Survey', 'Drafting', 'UnitSubmitted', 'surveyor', 'ChecklistFullySatisfied', true, 10, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_forward_for_cross_colliery', 'Forward for Cross-Colliery Verification & Form-VII', 'UnitSubmitted', 'CrossCollieryVerification', 'unit_office', NULL, true, 15, 'system', 'system', 'MULTI_TARGET', 'adjacent_mine_cds', false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_skip_cross_colliery', 'Reconcile Directly (No Adjacent Mines)', 'UnitSubmitted', 'Reconciled', 'unit_office', 'ChecklistFullySatisfied', true, 16, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_complete_cross_colliery', 'Complete Cross-Colliery Verification', 'CrossCollieryVerification', 'Reconciled', 'adjacent_mine_office', 'ChecklistFullySatisfied', true, 20, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_to_unit_from_cross_colliery', 'Return to Unit (Overlap / Boundary Defect)', 'CrossCollieryVerification', 'UnitSubmitted', 'adjacent_mine_office', NULL, true, 25, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_submit_to_area', 'Submit to Area Office for Vetting', 'Reconciled', 'AreaVetting', 'unit_office', 'ChecklistFullySatisfied', true, 30, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_reopen_drafting_from_reconciled', 'Return to Drafting for Revision', 'Reconciled', 'Drafting', 'unit_office', NULL, true, 35, 'system', 'system', 'FORCED', NULL, false, 1, true, true),

  -- Area Vetting & Governance
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_from_area_to_reconciled', 'Return to Unit for Discrepancy Rectification', 'AreaVetting', 'Reconciled', 'area_office', NULL, true, 40, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_forward_to_hq', 'Forward to HQ Vetting', 'AreaVetting', 'HqVetting', 'area_office', 'WithinProjectBaseline', true, 45, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_escalate_to_board', 'Escalate to Board (Limit Breached)', 'AreaVetting', 'BoardEscalation', 'area_office', 'BaselineBreached', true, 50, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_reject_from_area', 'Reject Proposal at Area Level', 'AreaVetting', 'Rejected', 'area_office', NULL, true, 55, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_resolve_board_escalation', 'Board Approval Granted / Return to Area Vetting', 'BoardEscalation', 'AreaVetting', 'board', NULL, true, 60, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_board_reject', 'Board Rejection', 'BoardEscalation', 'Rejected', 'board', NULL, true, 65, 'system', 'system', 'FORCED', NULL, false, 1, true, true),

  -- HQ Vetting, Consents & Administrative Approval
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_to_area_from_hq', 'Return to Area Office for Clarification', 'HqVetting', 'AreaVetting', 'gm_lre', NULL, true, 70, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_submit_to_directors', 'Submit Physical File to Directors (Dir Tech & Finance)', 'HqVetting', 'DirectorConsentPending', 'gm_lre', 'ParallelReviewsCompleted', true, 75, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_reject_from_hq', 'Reject Proposal at HQ Level', 'HqVetting', 'Rejected', 'gm_lre', NULL, true, 80, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_from_directors', 'Directors Query / Return to HQ Vetting', 'DirectorConsentPending', 'HqVetting', 'gm_lre', NULL, true, 85, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_forward_to_cmd', 'Forward Consented File to CMD', 'DirectorConsentPending', 'CmdSanctionPending', 'gm_lre', NULL, true, 90, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_from_cmd', 'CMD Query / Return to Directors', 'CmdSanctionPending', 'DirectorConsentPending', 'gm_lre', NULL, true, 95, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_record_cmd_sanction', 'Record CMD Sanction (Administrative Approval)', 'CmdSanctionPending', 'AdministrativeApproval', 'gm_lre', NULL, true, 100, 'system', 'system', 'FORCED', NULL, false, 1, false, true),

  -- Direct Purchase Chain (Docket -> Negotiation -> Rate -> Deed Execution -> Compensation -> Mutation -> Published)
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_issue_docket', 'Issue Direct Purchase Negotiation Docket', 'AdministrativeApproval', 'DocketIssued', 'gm_lre', NULL, true, 105, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_recall_docket', 'Recall Negotiation Docket', 'DocketIssued', 'AdministrativeApproval', 'gm_lre', NULL, true, 108, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_start_negotiation', 'Commence Price Negotiations with Landowners', 'DocketIssued', 'NegotiationInProgress', 'area_office', NULL, true, 110, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_to_docket', 'Negotiation Deadlock / Return to Docket Review', 'NegotiationInProgress', 'DocketIssued', 'area_office', NULL, true, 112, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_fail_negotiation', 'Failed Negotiation — Landowners Refused Direct Purchase', 'NegotiationInProgress', 'Rejected', 'area_office', NULL, true, 114, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_finalize_rate', 'Finalize Agreed Purchase Rate & Terms', 'NegotiationInProgress', 'RateFinalized', 'area_office', NULL, true, 115, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_reopen_rate_negotiation', 'Reopen Rate Discussion (Landowner Dispute)', 'RateFinalized', 'NegotiationInProgress', 'area_office', NULL, true, 118, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_prepare_sale_deed', 'Draft & Prepare Sale Deed for Registration', 'RateFinalized', 'DeedExecutionPending', 'area_office', NULL, true, 120, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_deed_prep', 'Deed Re-drafting Required', 'DeedExecutionPending', 'RateFinalized', 'area_office', NULL, true, 122, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_execute_sale_deed', 'Execute & Register Sale Deed at Sub-Registrar', 'DeedExecutionPending', 'DeedExecuted', 'area_office', NULL, true, 125, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_executed_deed', 'Registration Rectification Deed Required', 'DeedExecuted', 'DeedExecutionPending', 'area_office', NULL, true, 128, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_forward_for_payment', 'Forward Registered Deed for Compensation RTGS Payment', 'DeedExecuted', 'CompensationPending', 'area_office', NULL, true, 130, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_compensation', 'Bank Account / RTGS Failure Return', 'CompensationPending', 'DeedExecuted', 'area_office', NULL, true, 132, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_apply_mutation', 'Disbursement Completed — Apply for Revenue Mutation', 'CompensationPending', 'MutationPending', 'area_office', NULL, true, 135, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_return_from_mutation', 'Revenue Office Objection / Rectification', 'MutationPending', 'CompensationPending', 'area_office', NULL, true, 138, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_DP', 'dp_complete_mutation', 'Mutation Completed — Title Vested in ECL', 'MutationPending', 'Published', 'area_office', NULL, true, 140, 'system', 'system', 'FORCED', NULL, false, 1, false, true)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  guard_key = EXCLUDED.guard_key,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  routing_type = EXCLUDED.routing_type,
  target_options_source = EXCLUDED.target_options_source,
  allow_self = EXCLUDED.allow_self,
  max_recipients = EXCLUDED.max_recipients,
  require_justification = EXCLUDED.require_justification,
  allow_recommendations = EXCLUDED.allow_recommendations,
  updt_ts = NOW();

-- 2.4 Seed canonical workflow transitions for LAND_SCHEDULE_RFCTLARR (17 states)
INSERT INTO public.workflow_transitions (
  transition_id, workflow_code, transition_name, label, from_state, to_state,
  required_role, guard_key, is_active, sort_order, entry_by, updt_by,
  routing_type, target_options_source, allow_self, max_recipients, require_justification, allow_recommendations
) VALUES
  -- Initial Unit & Verification Chain
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_submit_for_unit', 'Submit for Unit Title Search & Survey', 'Drafting', 'UnitSubmitted', 'surveyor', 'ChecklistFullySatisfied', true, 10, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_forward_for_cross_colliery', 'Forward for Cross-Colliery Verification & Form-VII', 'UnitSubmitted', 'CrossCollieryVerification', 'unit_office', NULL, true, 15, 'system', 'system', 'MULTI_TARGET', 'adjacent_mine_cds', false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_skip_cross_colliery', 'Reconcile Directly (No Adjacent Mines)', 'UnitSubmitted', 'Reconciled', 'unit_office', 'ChecklistFullySatisfied', true, 16, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_complete_cross_colliery', 'Complete Cross-Colliery Verification', 'CrossCollieryVerification', 'Reconciled', 'adjacent_mine_office', 'ChecklistFullySatisfied', true, 20, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_to_unit_from_cross_colliery', 'Return to Unit (Overlap / Boundary Defect)', 'CrossCollieryVerification', 'UnitSubmitted', 'adjacent_mine_office', NULL, true, 25, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_submit_to_area', 'Submit to Area Office for Vetting', 'Reconciled', 'AreaVetting', 'unit_office', 'ChecklistFullySatisfied', true, 30, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_reopen_drafting_from_reconciled', 'Return to Drafting for Revision', 'Reconciled', 'Drafting', 'unit_office', NULL, true, 35, 'system', 'system', 'FORCED', NULL, false, 1, true, true),

  -- Area Vetting & Governance
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_from_area_to_reconciled', 'Return to Unit for Discrepancy Rectification', 'AreaVetting', 'Reconciled', 'area_office', NULL, true, 40, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_forward_to_hq', 'Forward to HQ Vetting', 'AreaVetting', 'HqVetting', 'area_office', 'WithinProjectBaseline', true, 45, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_escalate_to_board', 'Escalate to Board (Limit Breached)', 'AreaVetting', 'BoardEscalation', 'area_office', 'BaselineBreached', true, 50, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_reject_from_area', 'Reject Proposal at Area Level', 'AreaVetting', 'Rejected', 'area_office', NULL, true, 55, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_resolve_board_escalation', 'Board Approval Granted / Return to Area Vetting', 'BoardEscalation', 'AreaVetting', 'board', NULL, true, 60, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_board_reject', 'Board Rejection', 'BoardEscalation', 'Rejected', 'board', NULL, true, 65, 'system', 'system', 'FORCED', NULL, false, 1, true, true),

  -- HQ Vetting, Consents & Administrative Approval
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_to_area_from_hq', 'Return to Area Office for Clarification', 'HqVetting', 'AreaVetting', 'gm_lre', NULL, true, 70, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_submit_to_directors', 'Submit Physical File to Directors (Dir Tech & Finance)', 'HqVetting', 'DirectorConsentPending', 'gm_lre', 'ParallelReviewsCompleted', true, 75, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_reject_from_hq', 'Reject Proposal at HQ Level', 'HqVetting', 'Rejected', 'gm_lre', NULL, true, 80, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_from_directors', 'Directors Query / Return to HQ Vetting', 'DirectorConsentPending', 'HqVetting', 'gm_lre', NULL, true, 85, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_forward_to_cmd', 'Forward Consented File to CMD', 'DirectorConsentPending', 'CmdSanctionPending', 'gm_lre', NULL, true, 90, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_from_cmd', 'CMD Query / Return to Directors', 'CmdSanctionPending', 'DirectorConsentPending', 'gm_lre', NULL, true, 95, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_record_cmd_sanction', 'Record CMD Sanction (Administrative Approval)', 'CmdSanctionPending', 'AdministrativeApproval', 'gm_lre', NULL, true, 100, 'system', 'system', 'FORCED', NULL, false, 1, false, true),

  -- State Land Acquisition Route (State LA App -> Cost Deposit -> Sec 19 Declaration -> Mutation -> Published)
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_submit_state_la_application', 'Submit Formal Application to District Land Acquisition Collector', 'AdministrativeApproval', 'StateLaApplicationPending', 'gm_lre', NULL, true, 105, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_state_la_application', 'Collector Queries / Revisions on Application', 'StateLaApplicationPending', 'AdministrativeApproval', 'gm_lre', NULL, true, 108, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_demand_and_deposit_cost', 'Receive Collector Cost Estimate & Deposit Acquisition Funds', 'StateLaApplicationPending', 'CostDepositPending', 'area_office', NULL, true, 110, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_cost_deposit', 'Discrepancy in Cost Estimate / Re-examination', 'CostDepositPending', 'StateLaApplicationPending', 'area_office', NULL, true, 112, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_dispatch_sec19_request', 'Deposit Complete — Request Section 19 Declaration Publication', 'CostDepositPending', 'Sec19Pending', 'gm_lre', NULL, true, 115, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_sec19_request', 'Collector Returns Section 19 Request for Amendment', 'Sec19Pending', 'CostDepositPending', 'gm_lre', NULL, true, 118, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_record_sec19_gazette', 'Record Section 19 Gazette Publication (State Official Gazette)', 'Sec19Pending', 'Sec19Published', 'area_office', NULL, true, 120, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_apply_mutation', 'Award Passed & Possession Delivered — Apply for Revenue Mutation', 'Sec19Published', 'MutationPending', 'area_office', NULL, true, 125, 'system', 'system', 'FORCED', NULL, false, 1, false, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_return_from_mutation', 'Revenue Office Objection / Correction', 'MutationPending', 'Sec19Published', 'area_office', NULL, true, 128, 'system', 'system', 'FORCED', NULL, false, 1, true, true),
  (gen_random_uuid()::text, 'LAND_SCHEDULE_RFCTLARR', 'rfctlarr_complete_mutation', 'Mutation Completed — Ownership Transferred to ECL', 'MutationPending', 'Published', 'area_office', NULL, true, 130, 'system', 'system', 'FORCED', NULL, false, 1, false, true)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  guard_key = EXCLUDED.guard_key,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  routing_type = EXCLUDED.routing_type,
  target_options_source = EXCLUDED.target_options_source,
  allow_self = EXCLUDED.allow_self,
  max_recipients = EXCLUDED.max_recipients,
  require_justification = EXCLUDED.require_justification,
  allow_recommendations = EXCLUDED.allow_recommendations,
  updt_ts = NOW();


-- ═══════════════════════════════════════════════════════════════════════════
-- 3. VERIFICATION BLOCK
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_col_count INT;
  v_legacy_count INT;
  v_cba_count INT;
  v_dp_count INT;
  v_rfctlarr_count INT;
BEGIN
  -- 3.1 Verify acquisition.plot_schedule_history has all 8 new columns
  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'acquisition'
    AND table_name = 'plot_schedule_history'
    AND column_name IN (
      'plot_id',
      'annexure_result',
      'annexure_b_exhausted_area',
      'annexure_b_fully_consumed',
      'annexure_b_source_mine',
      'annexure_c_available_area',
      'annexure_verified_by',
      'annexure_verified_ts'
    );

  IF v_col_count <> 8 THEN
    RAISE EXCEPTION 'Verification failed: acquisition.plot_schedule_history only has % of 8 required new columns', v_col_count;
  END IF;

  -- 3.2 Verify public.workflow_transitions has 0 legacy rows
  SELECT COUNT(*) INTO v_legacy_count
  FROM public.workflow_transitions
  WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6');

  IF v_legacy_count > 0 THEN
    RAISE EXCEPTION 'Verification failed: % legacy LAND_SCHEDULE_1/2/6 rows remain in public.workflow_transitions', v_legacy_count;
  END IF;

  -- 3.3 Verify public.workflow_transitions has > 0 rows for each canonical machine
  SELECT COUNT(*) INTO v_cba_count
  FROM public.workflow_transitions
  WHERE workflow_code = 'LAND_SCHEDULE_CBA';

  SELECT COUNT(*) INTO v_dp_count
  FROM public.workflow_transitions
  WHERE workflow_code = 'LAND_SCHEDULE_DP';

  SELECT COUNT(*) INTO v_rfctlarr_count
  FROM public.workflow_transitions
  WHERE workflow_code = 'LAND_SCHEDULE_RFCTLARR';

  IF v_cba_count = 0 OR v_dp_count = 0 OR v_rfctlarr_count = 0 THEN
    RAISE EXCEPTION 'Verification failed: Canonical transitions missing (CBA: %, DP: %, RFCTLARR: %)', v_cba_count, v_dp_count, v_rfctlarr_count;
  END IF;

  RAISE NOTICE '========================================================================';
  RAISE NOTICE '✅ M41 VERIFICATION SUCCESSFUL:';
  RAISE NOTICE '   - acquisition.plot_schedule_history has all 8 new columns (8/8 verified)';
  RAISE NOTICE '   - acquisition.plot_schedule_audit_trigger() redefined with explicit column mapping';
  RAISE NOTICE '   - public.workflow_transitions legacy rows purged (0 remaining)';
  RAISE NOTICE '   - public.workflow_transitions canonical machines seeded:';
  RAISE NOTICE '       * LAND_SCHEDULE_CBA: % transitions', v_cba_count;
  RAISE NOTICE '       * LAND_SCHEDULE_DP: % transitions', v_dp_count;
  RAISE NOTICE '       * LAND_SCHEDULE_RFCTLARR: % transitions', v_rfctlarr_count;
  RAISE NOTICE '========================================================================';
END $$;

COMMIT;
