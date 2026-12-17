-- =============================================================================
-- M118: Direct Purchase Mode 6 Convergence Pillar 1 Alignment (PAYMENT_READY)
-- =============================================================================
-- Purpose (Phase 17 Plan 17.02 — D2):
--   Align `disbursement.check_convergence(p_order_id uuid)` with the expedited
--   Mode 6 Direct Purchase payroll machine (`COMPENSATION_PAYROLL_DP`), whose
--   terminal state is `PAYMENT_READY` rather than `AWARD_PUBLISHED`.
--
-- Scope & Invariants:
--   - ONLY when `v_acq_mode = 6` (Direct Purchase) may Pillar 1 accept
--     `'PAYMENT_READY'` alongside `'AWARD_PUBLISHED'`, `'PUBLISHED'`, `'APPROVED'`.
--   - Mode 1 (CBA) and Mode 2 (RFCTLARR) STRICTLY retain `'AWARD_PUBLISHED'` /
--     `'PUBLISHED'` / `'APPROVED'` only (zero relaxation).
--   - Preserves M105/M107 BR-63 (`match_status IS DISTINCT FROM 'UNVERIFIED'`),
--     BR-4 Mode 6 `deed_reg_no IS NOT NULL` Pillar 3 guard (`DEED_NOT_REGISTERED`),
--     Mode 2 RFCTLARR §38 possession exemptions, encroachment blockers, and R&R / PAF checks.
--   - Does NOT touch `disbursement.form_d_ledger` append-only protections.
--
-- Execution Policy:
--   ⏳ AWAITING MANUAL REVIEW & EXECUTION (DEC-1). Do NOT auto-run via Prisma.
--   Data/function-only change — no schema pull required unless schema tables differ.
-- =============================================================================

BEGIN;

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
      -- ① M4 payroll approved (fail-closed; Mode 6 DP allows terminal PAYMENT_READY)
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state IN (''AWARD_PUBLISHED'', ''PUBLISHED'', ''APPROVED'') OR ($2 = 6 AND state = ''PAYMENT_READY'')) FROM payroll.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id, v_acq_mode;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
        EXECUTE 'SELECT (state = ''AWARD_PUBLISHED'' OR ($2 = 6 AND state = ''PAYMENT_READY'')) FROM payroll.compensation WHERE id = $1'
        INTO v_award USING v_line.payroll_id, v_acq_mode;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state IN (''AWARD_PUBLISHED'', ''PUBLISHED'', ''APPROVED'') OR ($2 = 6 AND state = ''PAYMENT_READY'')) FROM public.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id, v_acq_mode;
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
  'M118: Extends M107 convergence gate so Mode 6 (Direct Purchase, COMPENSATION_PAYROLL_DP) accepts PAYMENT_READY for Pillar 1 while keeping Mode 1 (CBA) & Mode 2 (RFCTLARR) strictly on AWARD_PUBLISHED/PUBLISHED/APPROVED and preserving BR-63 UNVERIFIED & BR-4 DEED_NOT_REGISTERED guards.';

-- Fail-visible post-DDL verification block
DO $$
DECLARE
  v_def TEXT;
BEGIN
  SELECT pg_get_functiondef('disbursement.check_convergence(uuid)'::regprocedure) INTO v_def;
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'M118 verification failed: disbursement.check_convergence(uuid) not found';
  END IF;
  IF position('PAYMENT_READY' in v_def) = 0 THEN
    RAISE EXCEPTION 'M118 verification failed: PAYMENT_READY check missing from disbursement.check_convergence(uuid)';
  END IF;
  IF position('$2 = 6' in v_def) = 0 THEN
    RAISE EXCEPTION 'M118 verification failed: Mode 6 gating ($2 = 6) missing from disbursement.check_convergence(uuid)';
  END IF;
  IF position('UNVERIFIED' in v_def) = 0 THEN
    RAISE EXCEPTION 'M118 verification failed: BR-63 UNVERIFIED guard missing from disbursement.check_convergence(uuid)';
  END IF;
  IF position('DEED_NOT_REGISTERED' in v_def) = 0 THEN
    RAISE EXCEPTION 'M118 verification failed: BR-4 DEED_NOT_REGISTERED guard missing from disbursement.check_convergence(uuid)';
  END IF;
END $$;

COMMIT;
