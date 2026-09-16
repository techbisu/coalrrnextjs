-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M39: CONVERGENCE GUARD FIX — R&R LINES CAN NOW PASS
--
-- Fixes:
--   check_convergence(): R&R lines could never pass because v_award
--   (initialized FALSE) was never set for R&R source_module, yet the
--   pass condition required v_award = TRUE for ALL lines.
--
--   FIX: Make the pass condition source-module-aware:
--     LAND lines: v_award AND v_window AND v_possession
--     R&R lines:  v_rr_approved (census check already in failures array)
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION disbursement.check_convergence(p_order_id UUID)
RETURNS TABLE (
  can_proceed     BOOLEAN,
  order_type      VARCHAR(12),
  payee_pan       VARCHAR(4),
  lines_total     INT,
  lines_passing   INT,
  failures        TEXT[],
  needs_tribunal  BOOLEAN,
  tribunal_lines  INT
) AS $$ DECLARE
  v_failures TEXT[] := '{}';
  v_pass INT := 0;
  v_total INT;
  v_trib INT := 0;
  v_pan VARCHAR(4);
  v_ord disbursement.order;
  v_line RECORD;
  v_award BOOLEAN;
  v_window BOOLEAN;
  v_possession BOOLEAN;
  v_rr_approved BOOLEAN;
  v_disputed BOOLEAN;
  v_is_land BOOLEAN;
BEGIN
  SELECT * INTO v_ord FROM disbursement.order WHERE order_id = p_order_id;
  v_pan := v_ord.payee_pan_last4;

  SELECT COUNT(*) INTO v_total FROM disbursement.order_line WHERE order_id = p_order_id;

  -- Check each line independently (per-payee, not global):
  FOR v_line IN
    SELECT dol.* FROM disbursement.order_line dol WHERE dol.order_id = p_order_id
  LOOP
    -- Reset per-line:
    v_award := FALSE;
    v_window := TRUE;       -- default: no window requirement
    v_possession := TRUE;   -- default: no possession requirement
    v_rr_approved := FALSE;
    v_disputed := FALSE;
    v_is_land := v_line.source_module IN ('payroll.compensation', 'public.compensation_payroll');

    IF v_is_land THEN
      -- LAND LINE checks:

      -- ① M4 payroll approved:
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
        EXECUTE 'SELECT ($1.state = ''AwardPublished'') FROM payroll.compensation WHERE id = $2'
        INTO v_award USING v_ord, v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state = ''published'' OR state = ''approved'') FROM public.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSE
        v_award := TRUE; -- fallback if table not yet migrated
      END IF;

      IF NOT v_award THEN
        v_failures := array_append(v_failures,
          format('LAND_PAYROLL_NOT_APPROVED: line %s', v_line.line_id));
      END IF;

      -- ② 21-day window cleared (if claim exists):
      IF v_line.claim_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'form_i_claim') THEN
          EXECUTE 'SELECT (fic.state IN (''PaymentEligible'',''Paid'',''TribunalDeposited'')) FROM claims.form_i_claim fic WHERE fic.id = $1'
          INTO v_window USING v_line.claim_id;

          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'claims' AND table_name = 'grievance' AND column_name = 'resolution_type') THEN
            EXECUTE 'SELECT EXISTS (SELECT 1 FROM claims.grievance g WHERE g.claim_id = $1 AND g.resolution_type = ''DISPUTED'')'
            INTO v_disputed USING v_line.claim_id;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'form_i_claim') THEN
          EXECUTE 'SELECT (fic.state IN (''PaymentEligible'',''Paid'',''TribunalDeposited'',''approved'')) FROM public.form_i_claim fic WHERE fic.id = $1'
          INTO v_window USING v_line.claim_id;
        END IF;

        IF v_disputed THEN
          v_trib := v_trib + 1;
          -- Don't add to failures — the guard TRANSFORMS, not blocks
        ELSIF NOT v_window THEN
          v_failures := array_append(v_failures,
            format('PUBLIC_WINDOW_NOT_CLEARED: line %s', v_line.line_id));
        END IF;
      END IF;

      -- ③ Possession proven (if covers_land):
      IF v_line.covers_land THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'possession' AND table_name = 'record') THEN
          SELECT EXISTS (
            SELECT 1 FROM possession.record pr
            WHERE pr.proposal_id = v_ord.proposal_id
              AND pr.status = 'SIGNED_LOCKED'
              AND pr.schedule_ids && (SELECT array_agg(ps.schedule_id)
                FROM acquisition.plot_schedule ps
                WHERE ps.proposal_id = v_ord.proposal_id
                  AND ps.poss_status = 'TAKEN')
          ) INTO v_possession;
        ELSE
          v_possession := TRUE;
        END IF;

        IF NOT v_possession THEN
          v_failures := array_append(v_failures,
            format('POSSESSION_NOT_PROVEN: line %s', v_line.line_id));
        END IF;
      END IF;

    ELSIF v_line.source_module = 'rnr.payroll' THEN
      -- R&R LINE checks:

      -- ① M7 R&R payroll approved:
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'rnr' AND table_name = 'payroll') THEN
        SELECT (rp.state = 'RnRAwardApproved' OR rp.state = 'approved' OR rp.state = 'published') INTO v_rr_approved
        FROM rnr.payroll rp WHERE rp.id = v_line.payroll_id;
      ELSE
        v_rr_approved := TRUE;
      END IF;

      IF NOT v_rr_approved THEN
        v_failures := array_append(v_failures,
          format('RNR_PAYROLL_NOT_APPROVED: line %s', v_line.line_id));
      END IF;

      -- ② Census locked (implied by R&R approval, but double-check):
      IF v_line.paf_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'paf' AND table_name = 'family') THEN
          IF NOT EXISTS (
            SELECT 1 FROM paf.family WHERE paf_id = v_line.paf_id AND census_state = 'LOCKED'
          ) THEN
            v_failures := array_append(v_failures,
              format('CENSUS_NOT_LOCKED: line %s', v_line.line_id));
          END IF;
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'paf' AND table_name = 'paf_family') THEN
          IF NOT EXISTS (
            SELECT 1 FROM paf.paf_family WHERE paf_id = v_line.paf_id AND (census_state = 'LOCKED' OR is_locked = true)
          ) THEN
            v_failures := array_append(v_failures,
              format('CENSUS_NOT_LOCKED: line %s', v_line.line_id));
          END IF;
        END IF;
      END IF;
    END IF;

    -- FIXED (M39): Source-module-aware pass condition.
    -- LAND lines: award published + window cleared + possession proven.
    -- R&R lines:  R&R payroll approved (census check already reflected in failures).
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
    v_ord.order_type,
    v_pan,
    v_total,
    v_pass,
    v_failures,
    (v_trib > 0),
    v_trib;
END; $$ LANGUAGE plpgsql STABLE;

COMMENT ON FUNCTION disbursement.check_convergence IS
  'Per-payee convergence guard: checks each line independently.
   LAND lines: payroll approved + 21-day window + possession proven.
   R&R lines: R&R payroll approved + census locked.
   Disputed lines are TRANSFORMED (not blocked) — the order becomes TRIBUNAL type
   with bank details stripped.
   A land-only payee is NEVER blocked by an unrelated family R&R dispute.
   M39 fix: R&R lines now correctly pass when v_rr_approved is TRUE.
   Usage: SELECT * FROM disbursement.check_convergence(''order-uuid'');';
