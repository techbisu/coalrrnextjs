-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M80: STATUTORY RFCTLARR §38 & MODE 6 ENHANCEMENTS
--
-- ⚠️ SUPERSEDED BY M101. Do NOT re-run this file.
-- It duplicates the file number M80 (see M80_normalize_checklist_ast_rules.sql and
-- M80_workflow_spine.sql) and redefines possession.check_unlock_gate identically
-- to M78 — whichever runs last wins. M101 is the single authoritative definition
-- of possession.check_unlock_gate (S11 + §38 + encroachment + freeze) and of
-- disbursement.check_convergence (mode-aware Pillar 3). Kept for history only.
--
-- Statutory Mandates:
-- 1. RFCTLARR 2013 §38(1): Compensation & R&R entitlements must be disbursed
--    or deposited into Collector/Treasury Escrow *before* physical possession
--    can be taken.
--    - For Mode 2 (RFCTLARR), an advance statutory deposit order (order_type in
--      'COLLECTOR_DEPOSIT', 'TREASURY_ESCROW', or payee_type = 'GOVERNMENT')
--      must NOT require prior physical possession (breaks circular dependency).
--    - Conversely, in Module 9 (Possession), possession cannot be unlocked/dispatched
--      until this Section 38 statutory deposit or compensation payment is settled.
-- 2. Direct Purchase (Mode 6) BR-4:
--    - Physical possession gate is bypassed via consensual Bipartite Sale Deed
--      Registration (deed_reg_no IS NOT NULL).
--    - If deed_reg_no is missing, payment convergence is blocked with DEED_NOT_REGISTERED.
-- 3. Extend disbursement.order order_type check constraint to support
--    'COLLECTOR_DEPOSIT' and 'TREASURY_ESCROW'.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── 1. Extend disbursement.order order_type constraint ───────────────────────
ALTER TABLE disbursement.order DROP CONSTRAINT IF EXISTS chk_do_type;
ALTER TABLE disbursement.order ALTER COLUMN order_type TYPE VARCHAR(25);
ALTER TABLE disbursement.order ADD CONSTRAINT chk_do_type CHECK (
  order_type IN ('LAND', 'RNR', 'COMBINED', 'TRIBUNAL', 'ANNUITY', 'COLLECTOR_DEPOSIT', 'TREASURY_ESCROW')
);

-- ── 2. Replace disbursement.check_convergence() with §38 and Mode 6 logic ───
CREATE OR REPLACE FUNCTION disbursement.check_convergence(p_order_id UUID)
RETURNS TABLE (
  can_proceed     BOOLEAN,
  order_type      VARCHAR(25),
  payee_pan       VARCHAR(4),
  lines_total     INT,
  lines_passing   INT,
  failures        TEXT[],
  needs_tribunal  BOOLEAN,
  tribunal_lines  INT
) AS $$ DECLARE
  v_failures TEXT[] := '{}';
  v_pass     INT    := 0;
  v_total    INT;
  v_trib     INT    := 0;
  v_pan      VARCHAR(4);
  v_ord      disbursement.order;
  v_line     RECORD;
  v_award    BOOLEAN;
  v_window   BOOLEAN;
  v_possession BOOLEAN;
  v_rr_approved BOOLEAN;
  v_disputed BOOLEAN;
  v_is_land  BOOLEAN;
  v_acq_mode INT;            -- acquisition mode for mode-aware possession
  v_plot_sched_ids BIGINT[]; -- schedule IDs from v_line.plots
  v_is_s38_deposit BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_ord FROM disbursement.order WHERE order_id = p_order_id;
  v_pan := v_ord.payee_pan_last4;

  SELECT COUNT(*) INTO v_total FROM disbursement.order_line WHERE order_id = p_order_id;

  -- Lookup acquisition mode once per order
  BEGIN
    SELECT ap.acq_mode_id INTO v_acq_mode
    FROM acquisition.acq_proposal ap
    WHERE ap.proposal_id = v_ord.proposal_id;
  EXCEPTION WHEN OTHERS THEN
    v_acq_mode := NULL;
  END;

  -- Check if order is a statutory advance deposit under RFCTLARR 2013 §38(1)
  IF v_acq_mode = 2 AND (
    v_ord.order_type IN ('COLLECTOR_DEPOSIT', 'TREASURY_ESCROW', 'TRIBUNAL') OR
    v_ord.payee_type IN ('GOVERNMENT', 'COLLECTOR_ESCROW')
  ) THEN
    v_is_s38_deposit := TRUE;
  END IF;

  -- Check each line independently (per-payee isolation):
  FOR v_line IN
    SELECT dol.* FROM disbursement.order_line dol WHERE dol.order_id = p_order_id
  LOOP
    -- Reset per-line:
    v_award      := FALSE;
    v_window     := TRUE;   -- default: no window requirement
    v_possession := TRUE;   -- will be overridden below when covers_land=TRUE
    v_rr_approved := FALSE;
    v_disputed   := FALSE;
    v_is_land    := v_line.source_module IN ('payroll.compensation', 'public.compensation_payroll');

    IF v_is_land THEN
      -- ════ LAND LINE CHECKS ════════════════════════════════════════════

      -- ① M4 payroll approved:
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
        EXECUTE 'SELECT ($1.state = ''AwardPublished'') FROM payroll.compensation WHERE id = $2'
        INTO v_award USING v_ord, v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state = ''AwardPublished'' OR state = ''published'' OR state = ''approved'') FROM payroll.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state = ''published'' OR state = ''approved'') FROM public.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSE
        v_award := FALSE;
        v_failures := array_append(v_failures,
          format('PAYROLL_UNAVAILABLE: line %s — payroll tables not found', v_line.line_id));
      END IF;

      IF NOT v_award THEN
        v_failures := array_append(v_failures,
          format('LAND_PAYROLL_NOT_APPROVED: line %s', v_line.line_id));
      END IF;

      -- ② 21-day window cleared (if claim exists):
      IF v_line.claim_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'claims' AND table_name = 'form_i_claim') THEN
          EXECUTE 'SELECT (fic.state IN (''PaymentEligible'',''Paid'',''TribunalDeposited'')) FROM claims.form_i_claim fic WHERE fic.id = $1'
          INTO v_window USING v_line.claim_id;

          IF EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'claims' AND table_name = 'grievance' AND column_name = 'resolution_type') THEN
            EXECUTE 'SELECT EXISTS (SELECT 1 FROM claims.grievance g WHERE g.claim_id = $1 AND g.resolution_type = ''DISPUTED'')'
            INTO v_disputed USING v_line.claim_id;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'public' AND table_name = 'form_i_claim') THEN
          EXECUTE 'SELECT (fic.state IN (''PaymentEligible'',''Paid'',''TribunalDeposited'',''approved'')) FROM public.form_i_claim fic WHERE fic.id = $1'
          INTO v_window USING v_line.claim_id;
        END IF;

        IF v_disputed THEN
          v_trib := v_trib + 1;
        ELSIF NOT v_window THEN
          v_failures := array_append(v_failures,
            format('PUBLIC_WINDOW_NOT_CLEARED: line %s', v_line.line_id));
        END IF;
      END IF;

      -- ③ Possession proven (if covers_land):
      IF v_line.covers_land THEN

        IF v_is_s38_deposit THEN
          -- RFCTLARR 2013 §38(1): Compensation & R&R entitlements must be deposited
          -- into Collector/Treasury Escrow BEFORE physical possession can be taken.
          -- Physical possession is NOT a prerequisite for this statutory advance deposit.
          v_possession := TRUE;

        ELSIF v_acq_mode = 6 THEN
          -- Direct Purchase: verify sale deed has been registered.
          DECLARE v_deed_done BOOLEAN := FALSE;
          BEGIN
            SELECT (ap.deed_reg_no IS NOT NULL AND trim(ap.deed_reg_no) != '') INTO v_deed_done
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

        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'possession' AND table_name = 'record') THEN

          -- Extract schedule IDs from this line's plots JSONB
          IF v_line.plots IS NOT NULL AND jsonb_array_length(v_line.plots::jsonb) > 0 THEN
            SELECT array_agg(CAST(elem->>'schedule_id' AS BIGINT))
            INTO v_plot_sched_ids
            FROM jsonb_array_elements(v_line.plots::jsonb) AS elem
            WHERE elem->>'schedule_id' IS NOT NULL;

            IF v_plot_sched_ids IS NOT NULL AND array_length(v_plot_sched_ids, 1) > 0 THEN
              SELECT EXISTS (
                SELECT 1 FROM possession.record pr
                WHERE pr.proposal_id = v_ord.proposal_id
                  AND pr.status = 'SIGNED_LOCKED'
                  AND pr.schedule_ids @> v_plot_sched_ids
              ) INTO v_possession;
            ELSE
              v_possession := FALSE;
              v_failures := array_append(v_failures,
                format('POSSESSION_SCHEDULE_MISSING: line %s — plots array has no schedule_id values', v_line.line_id));
            END IF;

          ELSE
            SELECT EXISTS (
              SELECT 1 FROM possession.record pr
              WHERE pr.proposal_id = v_ord.proposal_id
                AND pr.status = 'SIGNED_LOCKED'
            ) INTO v_possession;
          END IF;

          IF NOT v_possession THEN
            v_failures := array_append(v_failures,
              format('POSSESSION_NOT_PROVEN: line %s', v_line.line_id));
          END IF;

        ELSE
          v_possession := FALSE;
          v_failures := array_append(v_failures,
            format('POSSESSION_UNAVAILABLE: line %s — possession.record table not found', v_line.line_id));
        END IF;

      END IF; -- covers_land

    ELSIF v_line.source_module = 'rnr.payroll' THEN
      -- ════ R&R LINE CHECKS ════════════════════════════════════════════

      -- ① M7 R&R payroll approved:
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'rnr' AND table_name = 'payroll') THEN
        SELECT (rp.state = 'RnRAwardApproved' OR rp.state = 'approved' OR rp.state = 'published')
        INTO v_rr_approved
        FROM rnr.payroll rp WHERE rp.id = v_line.payroll_id;
      ELSE
        v_rr_approved := FALSE;
        v_failures := array_append(v_failures,
          format('RNR_PAYROLL_UNAVAILABLE: line %s — rnr.payroll table not found', v_line.line_id));
      END IF;

      IF NOT v_rr_approved THEN
        v_failures := array_append(v_failures,
          format('RNR_PAYROLL_NOT_APPROVED: line %s', v_line.line_id));
      END IF;

      -- ② Census locked (if paf_id present):
      IF v_line.paf_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'paf' AND table_name = 'family') THEN
          IF NOT EXISTS (
            SELECT 1 FROM paf.family WHERE paf_id = v_line.paf_id AND census_state = 'LOCKED'
          ) THEN
            v_failures := array_append(v_failures,
              format('CENSUS_NOT_LOCKED: line %s', v_line.line_id));
          END IF;
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'paf' AND table_name = 'paf_family') THEN
          IF NOT EXISTS (
            SELECT 1 FROM paf.paf_family WHERE paf_id = v_line.paf_id AND (census_state = 'LOCKED' OR is_locked = true)
          ) THEN
            v_failures := array_append(v_failures,
              format('CENSUS_NOT_LOCKED: line %s', v_line.line_id));
          END IF;
        END IF;
      END IF;
    END IF;

    -- Pass condition:
    IF (
      (v_is_land AND v_award AND v_window AND v_possession)
      OR
      (NOT v_is_land AND v_rr_approved)
    ) THEN
      v_pass := v_pass + 1;
    END IF;
  END LOOP;

  RETURN QUERY SELECT
    (array_length(v_failures, 1) IS NULL OR array_length(v_failures, 1) = 0),
    v_ord.order_type::VARCHAR(25),
    v_pan,
    v_total,
    v_pass,
    v_failures,
    (v_trib > 0),
    v_trib;
END; $$ LANGUAGE plpgsql STABLE;

-- ── 3. Update possession.check_unlock_gate() for RFCTLARR §38 prerequisite ───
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

  -- 4. Check ACTIVE GRIEVANCES:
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

  -- 5. Check M8 payment in disbursement.order (includes SETTLED / EXECUTED / RECONCILED / PAID):
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'disbursement' AND table_name = 'order') THEN
    SELECT EXISTS (
      SELECT 1 FROM disbursement.order do_tbl
      WHERE do_tbl.proposal_id = p_proposal_id
        AND do_tbl.status IN ('EXECUTED', 'RECONCILED', 'PAID', 'SETTLED')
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
  IF v_mode_id = 1 THEN
    -- CBA (A&D) Act: Section 11 physical possession precedes compensation release
    IF NOT v_award THEN
      v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED');
    END IF;
    IF NOT v_window THEN
      v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id = 2 THEN
    -- RFCTLARR Act 2013 §38(1): Possession strictly after compensation/R&R deposit or payment
    IF NOT v_award THEN
      v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED');
    END IF;
    IF NOT v_window THEN
      v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
    IF NOT v_payment THEN
      v_blockers := array_append(v_blockers, 'SECTION_38_DEPOSIT_PENDING');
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

COMMENT ON FUNCTION disbursement.check_convergence IS
  'Per-payee convergence guard with RFCTLARR §38 pre-possession deposit bypass and Mode 6 deed verification.';

COMMENT ON FUNCTION possession.check_unlock_gate IS
  'Mode-aware unlock gate checking award, window, grievance, deed, and RFCTLARR §38 pre-possession deposit prerequisite.';
