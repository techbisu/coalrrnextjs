-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M78: FIX POSSESSION UNLOCK GATE SCHEMA QUALIFICATION
--
-- Fixes relation "public.compensation_payroll" does not exist in 
-- possession.check_unlock_gate().
-- Following M51 migration, compensation_payroll lives in the dedicated 'payroll'
-- schema (payroll.compensation_payroll) and form_i_claim lives in 'claims'.
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION possession.check_unlock_gate(p_proposal_id UUID)
RETURNS TABLE (
  can_dispatch           BOOLEAN,
  acq_mode_id            BIGINT,
  mode_name              VARCHAR(50),
  award_published        BOOLEAN,
  window_cleared         BOOLEAN,
  active_grievance_count INT,
  deed_executed          BOOLEAN,
  payment_recorded       BOOLEAN,
  s11_notified           BOOLEAN,
  blockers               TEXT[]
) AS $$ DECLARE
  v_mode_id BIGINT;
  v_award BOOLEAN := FALSE;
  v_window BOOLEAN := FALSE;
  v_deed BOOLEAN := FALSE;
  v_payment BOOLEAN := FALSE;
  v_s11 BOOLEAN := FALSE;
  v_forest_stage2 BOOLEAN := FALSE;
  v_grv_count INT := 0;
  v_blockers TEXT[] := '{}';
BEGIN
  -- 1. Get the proposal's acquisition mode and dates:
  SELECT ap.acq_mode_id,
    (ap.gazette_s11_dt IS NOT NULL),
    (ap.deed_reg_dt IS NOT NULL)
  INTO v_mode_id, v_s11, v_deed
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  -- 2. Check if M4 award is published in payroll.compensation_payroll:
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation_payroll pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.compensation_payroll pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSE
    v_award := FALSE;
  END IF;

  -- 3. Check 21-day public notice window:
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'notification_publication') THEN
    EXECUTE 'SELECT NOT EXISTS (
      SELECT 1 FROM claims.notification_publication np
      WHERE np.proposal_id = $1
        AND np.is_window_clear = FALSE
        AND np.publication_type = ''FORM_III''
    )' INTO v_window USING p_proposal_id;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'form_i_claim') THEN
    SELECT NOT EXISTS (
      SELECT 1 FROM claims.form_i_claim fic
      WHERE fic.proposal_id = p_proposal_id
        AND fic.transparency_window_ends_at IS NOT NULL
        AND fic.transparency_window_ends_at > now()
    ) INTO v_window;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'form_i_claim') THEN
    SELECT NOT EXISTS (
      SELECT 1 FROM public.form_i_claim fic
      JOIN acquisition.plot_schedule ps ON ps.proposal_id = p_proposal_id
      WHERE fic.transparency_window_ends_at IS NOT NULL
        AND fic.transparency_window_ends_at > now()
    ) INTO v_window;
  ELSE
    v_window := TRUE;
  END IF;

  -- 4. Check ACTIVE GRIEVANCES (blocking dispatch if any disputes/objections are OPEN or IN_REVIEW):
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'grievance') THEN
    EXECUTE 'SELECT COUNT(*)::INT FROM claims.grievance cg
      WHERE cg.capa_status IN (''OPEN'', ''IN_REVIEW'')
        AND (
          cg.claim_id IN (SELECT id FROM claims.form_i_claim WHERE proposal_id = $1)
          OR cg.related_id = $1::text
        )' INTO v_grv_count USING p_proposal_id;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'grievance') THEN
    SELECT COUNT(*)::INT INTO v_grv_count
    FROM public.grievance g
    WHERE g.resolved_at IS NULL
      AND (g.related_id = p_proposal_id::text OR g.related_type = 'proposal');
  END IF;

  -- 5. Check M8 payment in disbursement.order:
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'disbursement' AND table_name = 'order') THEN
    SELECT EXISTS (
      SELECT 1 FROM disbursement.order do_tbl
      WHERE do_tbl.proposal_id = p_proposal_id
        AND do_tbl.status IN ('EXECUTED', 'RECONCILED', 'PAID')
    ) INTO v_payment;
  END IF;

  -- 6. Check Stage-II Forest Clearance in edx.exchange:
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'edx' AND table_name = 'exchange') THEN
    SELECT EXISTS (
      SELECT 1 FROM edx.exchange ex
      WHERE ex.entity_id = p_proposal_id::text
        AND ex.exchange_type IN ('FCA_STAGE_II', 'FOREST_STAGE2')
        AND ex.outcome_code = 'APPROVED'
    ) INTO v_forest_stage2;
  END IF;

  -- 7. Evaluate gates per acquisition mode:
  IF v_mode_id IN (1, 2) THEN
    -- CBA / RFCTLARR
    IF NOT v_award THEN
      v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED');
    END IF;
    IF NOT v_window THEN
      v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id = 6 THEN
    -- Direct Purchase (deed registered + disbursement paid)
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'DEED_NOT_EXECUTED');
    END IF;
    IF NOT v_payment THEN
      v_blockers := array_append(v_blockers, 'DISBURSEMENT_NOT_RECORDED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id IN (3, 4) THEN
    -- Govt Transfer (3) / Govt Lease (4)
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id = 5 THEN
    -- Forest Diversion (conveyance deed + Stage-II clearance)
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF NOT v_forest_stage2 THEN
      v_blockers := array_append(v_blockers, 'STAGE_II_FOREST_CLEARANCE_PENDING');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
  END IF;

  RETURN QUERY SELECT
    (array_length(v_blockers, 1) IS NULL),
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
    v_blockers;
END; $$ LANGUAGE plpgsql STABLE;

COMMENT ON FUNCTION possession.check_unlock_gate IS
  'Mode-aware unlock gate checking award in payroll.compensation_payroll, window in claims, and payment in disbursement.';
