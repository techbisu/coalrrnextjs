-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M105: UNVERIFIED CLAIM PAYMENT LOCKOUT IN disbursement.check_convergence
--
-- Statutory/business context (BR-63):
--   A Form-I claim filed by a claimant absent from the ROR-derived share register is
--   stored with claims.form_i_claim.match_status = 'UNVERIFIED'. Such a claim is
--   adjudication-pending until an officer links a register slice and flips match_status
--   to 'MATCH'. Until then it must never be payment-eligible, regardless of its
--   workflow state.
--
-- This migration redefines disbursement.check_convergence (last defined in M101) so
-- Pillar 2 (claim payment eligibility) rejects UNVERIFIED claims in BOTH the
-- claims.form_i_claim branch and the legacy public.form_i_claim branch:
--
--     ... AND fic.match_status IS DISTINCT FROM 'UNVERIFIED'
--
-- The predicate is written as IS DISTINCT FROM so that a legacy NULL match_status is
-- treated as "not UNVERIFIED" (matching <= 'PENDING') and is not newly blocked.
--
-- Application-layer guards already added (payroll AddPayrollLineUseCase,
-- ConvergenceService Pillar 2, CreateDisbursementBatchUseCase) close the repository
-- paths; this function closes the order-based path used by
-- VerifyDisbursementConvergenceUseCase -> POST /api/disbursement/orders/[id]/convergence
-- -> ReleaseDisbursementBatchUseCase.
--
-- Prerequisite: M73 (claims.form_i_claim.match_status column + index). If the column is
-- missing the function raises and convergence fails closed (no payment) rather than
-- silently paying an unadjudicated claim.
--
-- Prerequisite: run M106 first. This rewritten function compares claims.form_i_claim.state
-- against UPPER_CASE canonical CLAIM_STATES literals, so applying it to a database that still
-- carries lowercase state literals would fail closed for every claim and block payment.
--
-- Amended in Phase 4 to use UPPER_CASE state literals and to exclude UNVERIFIED rows from
-- the convergence decision in both branches.
--
-- Manual execution only (AGENTS.md SQL delivery protocol). Idempotent: CREATE OR REPLACE.
-- After execution: npx prisma db pull && npx prisma generate (no model change expected).
-- ═══════════════════════════════════════════════════════════════════════════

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

  -- Lookup acquisition mode once per order
  BEGIN
    SELECT ap.acq_mode_id INTO v_acq_mode
    FROM acquisition.acq_proposal ap
    WHERE ap.proposal_id = v_ord.proposal_id;
  EXCEPTION WHEN OTHERS THEN
    v_acq_mode := NULL;
  END;

  -- Check each line independently (per-payee isolation)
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
      -- ════ LAND LINE CHECKS ══════════════════════════════════════════════════

      -- ① M4 payroll approved (fail-closed)
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state IN (''AwardPublished'', ''published'', ''approved'')) FROM payroll.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
        EXECUTE 'SELECT (state = ''AwardPublished'') FROM payroll.compensation WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state IN (''published'', ''approved'')) FROM public.compensation_payroll WHERE id = $1'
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
      --    An UNVERIFIED claim (claimant absent from the ROR-derived share register)
      --    fails Pillar 2 even when its state reads PaymentEligible.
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
        -- Extract line-specific schedule IDs if present
        IF v_line.plots IS NOT NULL AND jsonb_array_length(v_line.plots::jsonb) > 0 THEN
          SELECT array_agg(CAST(elem->>'schedule_id' AS BIGINT))
          INTO v_plot_sched_ids
          FROM jsonb_array_elements(v_line.plots::jsonb) AS elem
          WHERE elem->>'schedule_id' IS NOT NULL;
        END IF;

        -- Enforce zero active encroachments on non-DP modes (BR-47)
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
          -- Direct Purchase (Mode 6): verify registered sale deed (possession follows payment)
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
          -- RFCTLARR Act 2013 §38(1): payment/escrow precedes physical possession.
          -- Exempt from possession.record SIGNED_LOCKED blocking (active encroachments still checked above).
          IF v_encr_count = 0 THEN
            v_possession := TRUE;
          END IF;

        ELSIF EXISTS (SELECT 1 FROM information_schema.tables
                      WHERE table_schema = 'possession' AND table_name = 'record') THEN
          -- Mode 1 (CBA) & other statutory modes: require SIGNED_LOCKED on line's schedules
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
      END IF; -- covers_land

    ELSIF v_line.source_module = 'rnr.payroll' THEN
      -- ════ R&R LINE CHECKS ═══════════════════════════════════════════════════

      -- ① M7 R&R payroll approved
      IF EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'rnr' AND table_name = 'payroll') THEN
        SELECT (rp.state IN ('RnRAwardApproved', 'approved', 'published'))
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

-- ── Verification: the UNVERIFIED predicate must be present in both branches ────
-- Lookup the replaced function by pronamespace + proname (and OID) so the verify block
-- reads the actual installed definition, rather than relying on a strict regprocedure cast
-- that may not match the live argument type/name exactly.
DO $verify$
DECLARE
  v_oid      oid;
  v_def      text;
  v_hits     int;
  v_sig      text;
BEGIN
  -- Prefer the single function in disbursement with this name.
  SELECT p.oid,
         format('%s(%s) %s',
                p.proname,
                pg_get_function_arguments(p.oid),
                pg_get_function_result(p.oid))
    INTO v_oid, v_sig
    FROM pg_proc p
   WHERE p.pronamespace = 'disbursement'::regnamespace
     AND p.proname = 'check_convergence'
   ORDER BY p.oid
   LIMIT 1;

  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'M105 verification failed: disbursement.check_convergence not found in schema disbursement';
  END IF;

  SELECT pg_get_functiondef(v_oid) INTO v_def;

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'M105 verification failed: could not get pg_get_functiondef for disbursement.check_convergence(oid=%)', v_oid;
  END IF;

  RAISE NOTICE 'M105 verify: inspecting function signature: %', v_sig;

  SELECT (length(v_def) - length(replace(v_def, 'match_status IS DISTINCT FROM ''''UNVERIFIED''''', '')))
         / length('match_status IS DISTINCT FROM ''''UNVERIFIED''''')
    INTO v_hits;

  IF v_hits < 2 THEN
    RAISE EXCEPTION 'M105 verification failed: expected the UNVERIFIED predicate in both claim branches, found % occurrence(s) in %', v_hits, v_sig;
  END IF;

  RAISE NOTICE 'M105 applied: disbursement.check_convergence now blocks UNVERIFIED claims (% predicate occurrences)', v_hits;
END;
$verify$;

COMMIT;
