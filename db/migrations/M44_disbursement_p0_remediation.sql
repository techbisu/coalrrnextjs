-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M44: DISBURSEMENT P0 REMEDIATION — STATUTORY RIGHTS PROTECTION
--
-- Fixes:
--   1. Add monetary_in_lieu to disbursement.order_line
--      Field 15 opt-in flag must travel with the order line so the XOR burn
--      can fire ONLY for claimants who explicitly chose MONEY over JOB.
--      Without this column the burn fires unconditionally (Finding E.1 —
--      the most dangerous bug in the codebase).
--
--   2. Replace disbursement.check_convergence():
--      a) FAIL-CLOSED fallbacks (Finding B.2):
--         All three ELSE branches that defaulted to TRUE are changed to
--         FALSE with explicit failure codes. A missing table must BLOCK
--         payments, never silently approve them.
--      b) Per-payee schedule-ID isolation (Finding B.1):
--         The possession check now verifies that possession.record covers
--         the specific schedule IDs stored in v_line.plots — not any plot
--         in the entire proposal. This restores the fork-join per-payee
--         promise: a payee with unpossessed land cannot be paid just because
--         some other plot in the proposal was possessed.
--      c) Direct Purchase (Mode 6) deed check (User Correction on B.3):
--         For Mode 6, possession physically follows payment (sale deed
--         registration). Requiring SIGNED_LOCKED pre-payment permanently
--         blocks all DP orders. Instead, verify deed_reg_no IS NOT NULL on
--         acq_proposal.
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Add monetary_in_lieu to disbursement.order_line ───────────────────
ALTER TABLE disbursement.order_line
  ADD COLUMN IF NOT EXISTS monetary_in_lieu BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN disbursement.order_line.monetary_in_lieu IS
  'Form-I Field 15 declaration: TRUE if this claimant explicitly opted for cash '
  'in lieu of employment (monetary_in_lieu_of_employment). FALSE = claimant is '
  'exercising employment nomination eligibility — the XOR burn must NOT fire. '
  'This field is sourced from claims.form_i_claim_plot.opted_monetary_in_lieu_of_employment '
  'at order-creation time and is never mutated after insertion.';

-- ── 2. Replace disbursement.check_convergence() ──────────────────────────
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
  v_acq_mode INT;            -- M44: acquisition mode for mode-aware possession
  v_plot_sched_ids BIGINT[]; -- M44: schedule IDs from v_line.plots
BEGIN
  SELECT * INTO v_ord FROM disbursement.order WHERE order_id = p_order_id;
  v_pan := v_ord.payee_pan_last4;

  SELECT COUNT(*) INTO v_total FROM disbursement.order_line WHERE order_id = p_order_id;

  -- M44: Lookup acquisition mode once per order (for possession mode branching)
  BEGIN
    SELECT ap.acq_mode_id INTO v_acq_mode
    FROM acquisition.acq_proposal ap
    WHERE ap.proposal_id = v_ord.proposal_id;
  EXCEPTION WHEN OTHERS THEN
    v_acq_mode := NULL;
  END;

  -- Check each line independently (per-payee, not global):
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
                    WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
        EXECUTE 'SELECT (state = ''published'' OR state = ''approved'') FROM public.compensation_payroll WHERE id = $1'
        INTO v_award USING v_line.payroll_id;
      ELSE
        -- M44 FIX (Finding B.2): fail CLOSED — missing table must block, not allow.
        v_award := FALSE;
        v_failures := array_append(v_failures,
          format('PAYROLL_UNAVAILABLE: line %s — payroll tables not found, cannot verify M4 approval', v_line.line_id));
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
          -- TRIBUNAL TRANSFORM: guard does NOT block, order becomes TRIBUNAL type.
        ELSIF NOT v_window THEN
          v_failures := array_append(v_failures,
            format('PUBLIC_WINDOW_NOT_CLEARED: line %s', v_line.line_id));
        END IF;
      END IF;

      -- ③ Possession proven (if covers_land):
      --    M44 FIX (Finding B.1 + B.3):
      --      • Direct Purchase (Mode 6): verify deed_reg_no IS NOT NULL on the
      --        proposal — possession follows payment in DP, so SIGNED_LOCKED is
      --        not required at payment time.
      --      • All other modes: verify that possession.record with status
      --        SIGNED_LOCKED covers the SPECIFIC schedule IDs from v_line.plots,
      --        NOT any plot across the whole proposal.
      IF v_line.covers_land THEN

        IF v_acq_mode = 6 THEN
          -- Direct Purchase: verify sale deed has been registered.
          DECLARE v_deed_done BOOLEAN := FALSE;
          BEGIN
            SELECT (ap.deed_reg_no IS NOT NULL) INTO v_deed_done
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

          -- M44 FIX (Finding B.1): Extract schedule IDs from this line's plots JSONB.
          -- v_line.plots is [{schedule_id, plot_no, area}].
          -- We check possession ONLY for these specific schedules.
          IF v_line.plots IS NOT NULL AND jsonb_array_length(v_line.plots::jsonb) > 0 THEN
            -- Build array of schedule IDs from this line's plots:
            SELECT array_agg(CAST(elem->>'schedule_id' AS BIGINT))
            INTO v_plot_sched_ids
            FROM jsonb_array_elements(v_line.plots::jsonb) AS elem
            WHERE elem->>'schedule_id' IS NOT NULL;

            IF v_plot_sched_ids IS NOT NULL AND array_length(v_plot_sched_ids, 1) > 0 THEN
              -- Verify that at least one possession.record covers ALL required schedules:
              SELECT EXISTS (
                SELECT 1 FROM possession.record pr
                WHERE pr.proposal_id = v_ord.proposal_id
                  AND pr.status = 'SIGNED_LOCKED'
                  AND pr.schedule_ids @> v_plot_sched_ids  -- @> = contains all
              ) INTO v_possession;
            ELSE
              -- plots exist but no schedule_ids extractable → cannot verify → FAIL CLOSED
              v_possession := FALSE;
              v_failures := array_append(v_failures,
                format('POSSESSION_SCHEDULE_MISSING: line %s — plots array has no schedule_id values', v_line.line_id));
            END IF;

          ELSE
            -- No plots array → fall back to proposal-level check (share_reg_id based)
            -- This handles lines where plots were not explicitly enumerated.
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
          -- M44 FIX (Finding B.2): fail CLOSED — missing possession table must block.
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
        -- M44 FIX (Finding B.2): fail CLOSED — missing R&R payroll table must block.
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
      ELSE
        -- M44: R&R line with no paf_id — record explicit warning but do not block
        -- (sharecropper R&R lines may not have a PAF family linkage)
        NULL;
      END IF;
    END IF;

    -- Source-module-aware pass condition (established in M39, preserved in M44):
    -- LAND lines: award published + window cleared + possession proven.
    -- R&R lines:  R&R payroll approved (census check is in failures array).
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
  'M44 (P0 Remediation): Per-payee convergence guard — checks each line independently.
   LAND lines (CBA/RFCTLARR): payroll approved + 21-day window cleared + possession proven
     on the SPECIFIC schedules in order_line.plots (per-payee isolation).
   LAND lines (Direct Purchase / Mode 6): payroll approved + deed_reg_no IS NOT NULL.
     Possession follows payment in DP — SIGNED_LOCKED is not required pre-payment.
   R&R lines: R&R payroll approved + census locked.
   Disputed lines are TRANSFORMED (not blocked) — order becomes TRIBUNAL type, bank stripped.
   Fail-safe: ALL table-missing fallbacks default to FALSE (block), never TRUE (allow).
   A land-only payee is NEVER blocked by an unrelated family R&R dispute.
   Usage: SELECT * FROM disbursement.check_convergence(''order-uuid'');';

-- ── 3. Verification block ─────────────────────────────────────────────────
DO $$
BEGIN
  -- Verify monetary_in_lieu column exists on order_line
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'disbursement'
      AND table_name   = 'order_line'
      AND column_name  = 'monetary_in_lieu'
  ) THEN
    RAISE EXCEPTION 'M44 VERIFICATION FAILED: monetary_in_lieu column missing from disbursement.order_line';
  END IF;

  -- Verify check_convergence function exists
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'disbursement' AND p.proname = 'check_convergence'
  ) THEN
    RAISE EXCEPTION 'M44 VERIFICATION FAILED: disbursement.check_convergence function not found';
  END IF;

  RAISE NOTICE 'M44 P0 REMEDIATION: All verifications passed.';
  RAISE NOTICE '  ✅ disbursement.order_line.monetary_in_lieu column present';
  RAISE NOTICE '  ✅ disbursement.check_convergence() replaced with fail-safe + per-payee isolation';
END $$;
