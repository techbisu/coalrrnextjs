-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M54: FIX plot_schedule AUDIT TRIGGER — BROKEN BY M53 DRIFT
-- ═══════════════════════════════════════════════════════════════════════════
-- PROBLEM
--   db/migrations/M53_annexure_abc_correction.sql (§4) re-created
--   acquisition.plot_schedule_audit_trigger() writing to
--   history_action / history_ts / history_user — columns that DO NOT EXIST in
--   acquisition.plot_schedule_history (which has sys_action / sys_timestamp
--   per M41 + docs/immutable-snapshots.md). M53's trigger section was applied
--   to this DB out-of-band (not via _prisma_migrations), so every
--   INSERT/UPDATE/DELETE on acquisition.plot_schedule now fails with:
--     'The column `history_action of relation plot_schedule_history` does not
--      exist'
--   This breaks adding plots through the UI (AddPlotsToProposalUseCase) and
--   any seeder writing plot rows.
--
-- FIX (minimal, trigger-only — no table changes)
--   Re-point the three INSERT column lists at the existing sys_action /
--   sys_timestamp columns, preserving M53's real improvements (the
--   previously_purchased_area / available_area / annexure_state columns).
--   The actor value M53 stored in history_user is already carried by the
--   entry_by / updt_by columns of the same history row, so nothing is lost.
--
-- IDEMPOTENT: safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION acquisition.plot_schedule_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO acquisition.plot_schedule_history (
      schedule_id, proposal_id, plot_no, mouza_lgd, jl_no,
      to_be_acquired_area, acq_status, remarks, entry_by, updt_by,
      entry_ts, updt_ts, del_ts, scheme_cd, plot_ty, plot_number,
      bata_no, opt_plot_ty, opt_plot, opt_bata, state_lgd,
      district_lgd, block_lgd, ps_lgd, poss_proposal_id, poss_status,
      poss_remarks, total_poss_area, to_be_acquired_area_rm, total_poss_area_rm,
      total_ror_area, plot_id, annexure_b_exhausted_area,
      annexure_b_fully_consumed, annexure_b_source_mine,
      annexure_c_available_area, annexure_verified_by, annexure_verified_ts,
      previously_purchased_area, available_area, annexure_state,
      sys_action
    ) VALUES (
      NEW.schedule_id, NEW.proposal_id, NEW.plot_no, NEW.mouza_lgd, NEW.jl_no,
      NEW.to_be_acquired_area, NEW.acq_status, NEW.remarks, NEW.entry_by, NEW.updt_by,
      NEW.entry_ts, NEW.updt_ts, NEW.del_ts, NEW.scheme_cd, NEW.plot_ty, NEW.plot_number,
      NEW.bata_no, NEW.opt_plot_ty, NEW.opt_plot, NEW.opt_bata, NEW.state_lgd,
      NEW.district_lgd, NEW.block_lgd, NEW.ps_lgd, NEW.poss_proposal_id, NEW.poss_status,
      NEW.poss_remarks, NEW.total_poss_area, NEW.to_be_acquired_area_rm, NEW.total_poss_area_rm,
      NEW.total_ror_area, NEW.plot_id, NEW.annexure_b_exhausted_area,
      NEW.annexure_b_fully_consumed, NEW.annexure_b_source_mine,
      NEW.annexure_c_available_area, NEW.annexure_verified_by, NEW.annexure_verified_ts,
      NEW.previously_purchased_area, NEW.available_area, NEW.annexure_state,
      'INSERT'
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO acquisition.plot_schedule_history (
      schedule_id, proposal_id, plot_no, mouza_lgd, jl_no,
      to_be_acquired_area, acq_status, remarks, entry_by, updt_by,
      entry_ts, updt_ts, del_ts, scheme_cd, plot_ty, plot_number,
      bata_no, opt_plot_ty, opt_plot, opt_bata, state_lgd,
      district_lgd, block_lgd, ps_lgd, poss_proposal_id, poss_status,
      poss_remarks, total_poss_area, to_be_acquired_area_rm, total_poss_area_rm,
      total_ror_area, plot_id, annexure_b_exhausted_area,
      annexure_b_fully_consumed, annexure_b_source_mine,
      annexure_c_available_area, annexure_verified_by, annexure_verified_ts,
      previously_purchased_area, available_area, annexure_state,
      sys_action
    ) VALUES (
      NEW.schedule_id, NEW.proposal_id, NEW.plot_no, NEW.mouza_lgd, NEW.jl_no,
      NEW.to_be_acquired_area, NEW.acq_status, NEW.remarks, NEW.entry_by, NEW.updt_by,
      NEW.entry_ts, NEW.updt_ts, NEW.del_ts, NEW.scheme_cd, NEW.plot_ty, NEW.plot_number,
      NEW.bata_no, NEW.opt_plot_ty, NEW.opt_plot, NEW.opt_bata, NEW.state_lgd,
      NEW.district_lgd, NEW.block_lgd, NEW.ps_lgd, NEW.poss_proposal_id, NEW.poss_status,
      NEW.poss_remarks, NEW.total_poss_area, NEW.to_be_acquired_area_rm, NEW.total_poss_area_rm,
      NEW.total_ror_area, NEW.plot_id, NEW.annexure_b_exhausted_area,
      NEW.annexure_b_fully_consumed, NEW.annexure_b_source_mine,
      NEW.annexure_c_available_area, NEW.annexure_verified_by, NEW.annexure_verified_ts,
      NEW.previously_purchased_area, NEW.available_area, NEW.annexure_state,
      'UPDATE'
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO acquisition.plot_schedule_history (
      schedule_id, proposal_id, plot_no, mouza_lgd, jl_no,
      to_be_acquired_area, acq_status, remarks, entry_by, updt_by,
      entry_ts, updt_ts, del_ts, scheme_cd, plot_ty, plot_number,
      bata_no, opt_plot_ty, opt_plot, opt_bata, state_lgd,
      district_lgd, block_lgd, ps_lgd, poss_proposal_id, poss_status,
      poss_remarks, total_poss_area, to_be_acquired_area_rm, total_poss_area_rm,
      total_ror_area, plot_id, annexure_b_exhausted_area,
      annexure_b_fully_consumed, annexure_b_source_mine,
      annexure_c_available_area, annexure_verified_by, annexure_verified_ts,
      previously_purchased_area, available_area, annexure_state,
      sys_action
    ) VALUES (
      OLD.schedule_id, OLD.proposal_id, OLD.plot_no, OLD.mouza_lgd, OLD.jl_no,
      OLD.to_be_acquired_area, OLD.acq_status, OLD.remarks, OLD.entry_by, OLD.updt_by,
      OLD.entry_ts, OLD.updt_ts, OLD.del_ts, OLD.scheme_cd, OLD.plot_ty, OLD.plot_number,
      OLD.bata_no, OLD.opt_plot_ty, OLD.opt_plot, OLD.opt_bata, OLD.state_lgd,
      OLD.district_lgd, OLD.block_lgd, OLD.ps_lgd, OLD.poss_proposal_id, OLD.poss_status,
      OLD.poss_remarks, OLD.total_poss_area, OLD.to_be_acquired_area_rm, OLD.total_poss_area_rm,
      OLD.total_ror_area, OLD.plot_id, OLD.annexure_b_exhausted_area,
      OLD.annexure_b_fully_consumed, OLD.annexure_b_source_mine,
      OLD.annexure_c_available_area, OLD.annexure_verified_by, OLD.annexure_verified_ts,
      OLD.previously_purchased_area, OLD.available_area, OLD.annexure_state,
      'DELETE'
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- FAIL-VISIBLE VERIFICATION
-- Probe values respect the live column widths: entry_by varchar(10),
-- plot_no varchar(30), acq_status varchar(20), sys_action varchar(10).
-- (First delivery used entry_by 'm54-verification' → 22001 rollback; fixed.)
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_test_proposal UUID;
  v_test_mouza BIGINT;
  v_test_schedule BIGINT;
  v_hist_count BIGINT;
BEGIN
  SELECT p.proposal_id INTO v_test_proposal
  FROM acquisition.acq_proposal p LIMIT 1;
  IF v_test_proposal IS NULL THEN
    RAISE EXCEPTION 'M54 VERIFICATION FAILED: no acq_proposal row available to probe against';
  END IF;

  SELECT m.mouza_lgd INTO v_test_mouza
  FROM master.mouza m WHERE m.is_active LIMIT 1;
  IF v_test_mouza IS NULL THEN
    RAISE EXCEPTION 'M54 VERIFICATION FAILED: no active master.mouza row available to probe against';
  END IF;

  -- Idempotency: clear residue from any prior probe run (plot_no is the
  -- reserved probe key; nothing else writes it).
  DELETE FROM acquisition.plot_schedule WHERE plot_no = 'M54-TRIGGER-PROBE';

  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, mouza_lgd, to_be_acquired_area, acq_status, entry_by
  ) VALUES (
    v_test_proposal,
    'M54-TRIGGER-PROBE',
    v_test_mouza,
    0.0001, 'CANCELLED', 'm54probe'
  ) RETURNING schedule_id INTO v_test_schedule;

  SELECT COUNT(*) INTO v_hist_count
  FROM acquisition.plot_schedule_history
  WHERE schedule_id = v_test_schedule AND sys_action = 'INSERT';

  DELETE FROM acquisition.plot_schedule WHERE schedule_id = v_test_schedule;

  IF v_hist_count < 1 THEN
    RAISE EXCEPTION 'M54 VERIFICATION FAILED: audit trigger did not write history row';
  END IF;

  RAISE NOTICE 'M54 VERIFICATION PASSED: plot_schedule insert + history write OK';
END $$;

COMMIT;
