-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M101: MODULE 05 (PHYSICAL POSSESSION) PRODUCTION REMEDIATION
-- ═══════════════════════════════════════════════════════════════════════════════
-- Targets:
--   1. possession.possession_proposal (PP/<projCd>/<seq> CBA scheduling entity)
--      + 10 new columns on possession.record (poss_proposal_id, handover_type,
--        pillars, closure_error_meters, deed_reference, collector_memo_no,
--        seller_acknowledged, seller_signed_name, seller_signed_date,
--        seller_proof_file_id)
--      + durable possession.encroachment table (replaces in-memory Map stub)
--   2. possession.check_unlock_gate(UUID):
--      - Mode 1 (CBA): enforce S11_GAZETTE_NOT_PUBLISHED,
--        ACTIVE_ENCROACHMENT_PRESENT, FREEZE_BASELINE_MISSING; expose
--        form_ii_verified, active_encroachment_count, freeze_baseline_captured,
--        rr_payment_cleared
--      - Mode 2 (RFCTLARR §38): enforce SECTION_38_DEPOSIT_PENDING until
--        compensation ('EXECUTED','RECONCILED','PAID','SETTLED' or Form-D ledger)
--        and any R&R payroll entitlements are settled
--      - Mode 6 / 3 / 4 / 5: enforce active_encroachment_count = 0
--   3. disbursement.check_convergence(UUID):
--      - Exempt Mode 2 (RFCTLARR §38) from Pillar 3 possession.record
--        SIGNED_LOCKED blocking while enforcing Pillar 1 Award, Pillar 2 Claim,
--        and zero active encroachments
--   4. Canonical 8 CBA Possession Verification Checklist rules & milestone parity
--      (pending Task 2 of .gsd/phases/14/01-PLAN.md)
--
-- Compliance:
--   - DEC-1 (Manual SQL review & execution; idempotent DDL & DML)
--   - DEC-6 / BR-19 (FK Column Name Identity: proposal_id, poss_proposal_id)
--   - DEC-39 (Explicit schema qualification across all 13 schemas)
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE SCHEMA IF NOT EXISTS possession;

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION 1: POSSESSION PROPOSAL, RECORD COLUMNS & DURABLE ENCROACHMENT TABLE
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── 1.1 possession.possession_proposal ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS possession.possession_proposal (
  poss_proposal_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id       UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE RESTRICT,
  poss_proposal_ref VARCHAR(64) NOT NULL UNIQUE,
  schedule_ids      BIGINT[] NOT NULL DEFAULT '{}',
  total_area        NUMERIC(12,4) NOT NULL DEFAULT 0,
  status            VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
  remarks           TEXT,
  entry_by          VARCHAR(64) NOT NULL,
  entry_ts          BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM clock_timestamp())::BIGINT,
  updt_by           VARCHAR(64),
  updt_ts           BIGINT
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'possession.possession_proposal'::regclass
      AND conname = 'chk_poss_proposal_ref_format'
  ) THEN
    ALTER TABLE possession.possession_proposal
      ADD CONSTRAINT chk_poss_proposal_ref_format
      CHECK (poss_proposal_ref ~ '^PP/[A-Za-z0-9_-]+/[0-9]{4,}$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_poss_proposal_proposal_id
  ON possession.possession_proposal(proposal_id);

COMMENT ON TABLE possession.possession_proposal IS
  'Formal CBA physical possession scheduling entity (PP/<projCd>/<seq>). Ties a subset of plot_schedule rows to a CBA verification checklist and field dispatch.';

-- ── 1.2 ALTER TABLE possession.record (10 production columns) ─────────────────
ALTER TABLE possession.record
  ADD COLUMN IF NOT EXISTS poss_proposal_id      UUID,
  ADD COLUMN IF NOT EXISTS handover_type         VARCHAR(20) NOT NULL DEFAULT 'PHYSICAL',
  ADD COLUMN IF NOT EXISTS pillars               JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS closure_error_meters  DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS deed_reference        VARCHAR(120),
  ADD COLUMN IF NOT EXISTS collector_memo_no     VARCHAR(120),
  ADD COLUMN IF NOT EXISTS seller_acknowledged   BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seller_signed_name    VARCHAR(200),
  ADD COLUMN IF NOT EXISTS seller_signed_date    DATE,
  ADD COLUMN IF NOT EXISTS seller_proof_file_id  TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'possession.record'::regclass
      AND conname = 'record_poss_proposal_id_fkey'
  ) THEN
    ALTER TABLE possession.record
      ADD CONSTRAINT record_poss_proposal_id_fkey
      FOREIGN KEY (poss_proposal_id)
      REFERENCES possession.possession_proposal(poss_proposal_id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'possession.record'::regclass
      AND conname = 'chk_poss_record_handover_type'
  ) THEN
    ALTER TABLE possession.record
      ADD CONSTRAINT chk_poss_record_handover_type
      CHECK (handover_type IN ('PHYSICAL', 'SYMBOLIC'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pr_poss_proposal
  ON possession.record(poss_proposal_id)
  WHERE poss_proposal_id IS NOT NULL;

COMMENT ON COLUMN possession.record.poss_proposal_id IS
  'Optional FK to possession.possession_proposal(poss_proposal_id) for formal CBA possession proposals (BR-19 PK identity).';
COMMENT ON COLUMN possession.record.handover_type IS
  'PHYSICAL (CBA §10 / RFCTLARR §16 statutory vesting) or SYMBOLIC (Direct Purchase registered sale deed handover).';
COMMENT ON COLUMN possession.record.pillars IS
  'Ordered boundary demarcation pillars [{pillar_id, sequence_no, latitude, longitude, accuracy_meters, status, ...}].';
COMMENT ON COLUMN possession.record.closure_error_meters IS
  'WGS84 Haversine perimeter closure error d(P_n, P_1) in meters (BR-45 tolerance <= 0.50m).';

-- ── 1.3 possession.encroachment (durable table replacing in-memory stub) ──────
CREATE TABLE IF NOT EXISTS possession.encroachment (
  encroachment_id       TEXT PRIMARY KEY,
  proposal_id           UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE RESTRICT,
  plot_id               TEXT NOT NULL,
  schedule_id           BIGINT,
  encroacher_name       TEXT NOT NULL,
  encroached_area_acres NUMERIC(12,4) NOT NULL,
  encroachment_type     VARCHAR(50) NOT NULL,
  eviction_status       VARCHAR(30) NOT NULL DEFAULT 'DETECTED',
  latitude              DOUBLE PRECISION,
  longitude             DOUBLE PRECISION,
  photo_file_ids        TEXT[] NOT NULL DEFAULT '{}',
  detection_date        TEXT NOT NULL,
  description           TEXT,
  notice_reference_no   TEXT,
  notice_stage          TEXT,
  hearing_date          TEXT,
  notice_remarks        TEXT,
  notice_issued_ts      BIGINT,
  resolution_type       TEXT,
  vacated_date          TEXT,
  certificate_file_id   TEXT,
  resolution_remarks    TEXT,
  resolved_ts           BIGINT,
  entry_by              VARCHAR(64),
  entry_ts              BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM clock_timestamp())::BIGINT,
  updt_ts               BIGINT
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'possession.encroachment'::regclass
      AND conname = 'chk_encr_eviction_status'
  ) THEN
    ALTER TABLE possession.encroachment
      ADD CONSTRAINT chk_encr_eviction_status
      CHECK (eviction_status IN (
        'DETECTED',
        'PP_ACT_NOTICE_1_SERVED',
        'EVICTION_ORDERED',
        'POLICE_REQUISITIONED',
        'DEMOLISHED_VACATED',
        'CLOSED'
      ));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_encroachment_proposal
  ON possession.encroachment(proposal_id);
CREATE INDEX IF NOT EXISTS idx_encroachment_plot
  ON possession.encroachment(plot_id);
CREATE INDEX IF NOT EXISTS idx_encroachment_active
  ON possession.encroachment(proposal_id, eviction_status)
  WHERE eviction_status NOT IN ('DEMOLISHED_VACATED', 'CLOSED');

COMMENT ON TABLE possession.encroachment IS
  'Durable encroachment and Public Premises (Eviction of Unauthorised Occupants) Act 1971 lifecycle records (BR-47).';


-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION 2: MODE-AWARE POSSESSION UNLOCK GATE (possession.check_unlock_gate)
-- ═══════════════════════════════════════════════════════════════════════════════
-- Explicit DROP required because RETURNS TABLE adds 4 output columns:
--   active_encroachment_count, freeze_baseline_captured,
--   form_ii_verified, rr_payment_cleared.

DROP FUNCTION IF EXISTS possession.check_unlock_gate(UUID);

CREATE FUNCTION possession.check_unlock_gate(p_proposal_id UUID)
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
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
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
        AND rp.state != 'Rejected'
    ) INTO v_has_rnr;

    IF v_has_rnr THEN
      SELECT
        NOT EXISTS (
          SELECT 1 FROM rnr.payroll rp
          WHERE rp.proposal_id = p_proposal_id
            AND rp.state != 'Rejected'
            AND rp.state NOT IN ('RnRAwardApproved', 'approved', 'published')
        ),
        EXISTS (
          SELECT 1 FROM rnr.payroll rp
          WHERE rp.proposal_id = p_proposal_id
            AND rp.state != 'Rejected'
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
    -- Mode 1: CBA (A&D) Act 1957 — S11 Gazette + Award + Window + Grievances + Encroachment + Freeze
    IF NOT v_s11 THEN
      v_blockers := array_append(v_blockers, 'S11_GAZETTE_NOT_PUBLISHED');
    END IF;
    IF NOT v_award THEN
      v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED');
    END IF;
    IF NOT v_window THEN
      v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
    IF v_active_encr > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT');
    END IF;
    IF NOT v_freeze_captured THEN
      v_blockers := array_append(v_blockers, 'FREEZE_BASELINE_MISSING');
    END IF;
    v_can_dispatch := (
      v_award AND v_window AND v_grv_count = 0
      AND v_s11 AND v_active_encr = 0 AND v_freeze_captured
    );

  ELSIF v_mode_id = 2 THEN
    -- Mode 2: RFCTLARR Act 2013 §38 — Payment & R&R settlement MUST precede possession
    IF NOT v_award THEN
      v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED');
    END IF;
    IF NOT v_window THEN
      v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
    IF v_active_encr > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT');
    END IF;
    IF NOT v_payment OR NOT v_rr_cleared THEN
      v_blockers := array_append(v_blockers, 'SECTION_38_DEPOSIT_PENDING');
    END IF;
    v_can_dispatch := (
      v_award AND v_window AND v_grv_count = 0
      AND v_active_encr = 0 AND v_payment AND v_rr_cleared
    );

  ELSIF v_mode_id = 6 THEN
    -- Mode 6: Direct Purchase — Deed registered + Disbursement paid + 0 grievances + 0 encroachments
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'DEED_NOT_EXECUTED');
    END IF;
    IF NOT v_payment THEN
      v_blockers := array_append(v_blockers, 'DISBURSEMENT_NOT_RECORDED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
    IF v_active_encr > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT');
    END IF;
    v_can_dispatch := (v_deed AND v_payment AND v_grv_count = 0 AND v_active_encr = 0);

  ELSIF v_mode_id IN (3, 4) THEN
    -- Modes 3/4: Govt Transfer / Govt Lease
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
    IF v_active_encr > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT');
    END IF;
    v_can_dispatch := (v_deed AND v_grv_count = 0 AND v_active_encr = 0);

  ELSIF v_mode_id = 5 THEN
    -- Mode 5: Forest Diversion
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF NOT v_forest_stage2 THEN
      v_blockers := array_append(v_blockers, 'STAGE_II_FOREST_CLEARANCE_PENDING');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
    IF v_active_encr > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_ENCROACHMENT_PRESENT');
    END IF;
    v_can_dispatch := (
      v_deed AND v_forest_stage2 AND v_grv_count = 0 AND v_active_encr = 0
    );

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
  'M101: Mode-aware 7-point CBA / RFCTLARR §38 / Direct Purchase unlock gate. Enforces S11 gazette, active encroachments, satellite freeze baseline for CBA (mode 1) and compensation+R&R settlement before possession for RFCTLARR (mode 2).';


-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION 3: RFCTLARR §38 CONVERGENCE UPDATE (disbursement.check_convergence)
-- ═══════════════════════════════════════════════════════════════════════════════
-- Preserves M44 RETURNS TABLE signature (order_type VARCHAR(12)) and fail-closed
-- per-payee isolation while exempting RFCTLARR Mode 2 (v_acq_mode = 2) from
-- Pillar 3 possession.record SIGNED_LOCKED blocking (payment precedes possession
-- under RFCTLARR 2013 §38), still enforcing zero active encroachments.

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

      -- ② 21-day window cleared (if claim exists)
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

COMMENT ON FUNCTION disbursement.check_convergence(UUID) IS
  'M101: Per-payee convergence guard. CBA (Mode 1) enforces SIGNED_LOCKED possession; Direct Purchase (Mode 6) checks deed_reg_no; RFCTLARR (Mode 2) §38 exempts pre-possession blocking while still enforcing Award, Claim, and zero active encroachments.';

-- ═══════════════════════════════════════════════════════════════════════════════
-- SECTION 4: CANONICAL CBA POSSESSION CHECKLIST RULES & MILESTONE DEFINITIONS
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── 4.1 Ensure master.app_modules entries exist for referential integrity ───────
INSERT INTO master.app_modules (module_code, name, description, is_active, entry_by, updt_by)
VALUES
  ('POSSESSION', 'Physical Land Possession', 'Module 5 Physical Handover, Mouza Verification and Boundary Fencing', TRUE, 'M101', 'M101')
ON CONFLICT (module_code) DO UPDATE SET
  is_active = TRUE,
  updt_by = 'M101';

-- ── 4.2 Deactivate misplaced M94 rate-proof rules under module_code = 'POSSESSION' ─
-- Rate proofs belong to compensation valuation / Module 2 rate analysis, not possession verification.
UPDATE master.checklist_requirement_rule
SET is_active = FALSE,
    updt_ts = NOW(),
    updt_by = 'M101'
WHERE module_code = 'POSSESSION'
  AND chk_code IN (
    'POSSESSION_MOUZA_UTILIZATION_PLAN',
    'POSSESSION_TENANCY_RATE_PROOF',
    'POSSESSION_GOVT_RATE_PROOF',
    'POSSESSION_FOREST_RATE_PROOF'
  );

-- ── 4.3 Upsert the canonical 8 CBA Possession Verification Checklist items ───────
-- Gated on CHECKLIST_STAGE_SATISFIED before field dispatch (Appendix C / BR-33).
INSERT INTO master.checklist_requirement_rule (
  chk_id,
  chk_code,
  module_code,
  requirement_type,
  title,
  description,
  input_schema,
  show_if,
  min_responses_required,
  is_mandatory,
  display_order,
  local_vernacular,
  is_active,
  entry_by,
  entry_ts,
  updt_ts
)
VALUES
  -- 1. Ownership & Notification Schedule Verified
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_01',
    'POSSESSION',
    'BOOLEAN_DECLARATION',
    'Ownership & Notification Schedule Verified',
    'Verification of land ownership, revenue records, and notification schedule against project boundary.',
    '{"control_type": "BOOLEAN_DECLARATION", "stage_code": "OPERATIONAL", "attestation_role": "Area Land Officer", "form_fields": [{"name": "ownership_schedule_verified", "type": "boolean", "label": "Land ownership, revenue records, and notification schedule verified against project boundary", "required": true}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    1,
    'स्वामित्व एवं अधिसूचना अनुसूची का सत्यापन पूर्ण',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 2. Section 11 Gazette Publication Verified (machine-verified)
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_02',
    'POSSESSION',
    'BOOLEAN_DECLARATION',
    'Section 11 Gazette Publication Verified',
    'Verification of Central Government Section 11 statutory gazette declaration published and on record.',
    '{"control_type": "BOOLEAN_DECLARATION", "stage_code": "OPERATIONAL", "machine_verified": true, "fact_key": "s11_notified", "attestation_role": "System (machine-verified)", "form_fields": [{"name": "s11_gazette_verified", "type": "boolean", "label": "Section 11 gazette notification published and on record", "required": true}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    2,
    'धारा 11 राजपत्र प्रकाशन का सत्यापन',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 3. Plot-wise Boundary & Area Reconciliation Verified
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_03',
    'POSSESSION',
    'BOOLEAN_DECLARATION',
    'Plot-wise Boundary & Area Reconciliation Verified',
    'Verification that plot boundaries, demarcated pillars, and verified area reconcile with revenue records.',
    '{"control_type": "BOOLEAN_DECLARATION", "stage_code": "OPERATIONAL", "attestation_role": "Surveyor", "form_fields": [{"name": "boundary_reconciled", "type": "boolean", "label": "Plot boundaries and demarcated pillars reconciled", "required": true}, {"name": "plot_count", "type": "number", "label": "Total Reconciled Plots", "required": true}, {"name": "verified_acres", "type": "number", "label": "Total Verified Area (Acres)", "required": true}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    3,
    'भूखंड-वार सीमा एवं क्षेत्रफल समाधान का सत्यापन',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 4. Form-II Land Use Certificate Generated & Signed
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_04',
    'POSSESSION',
    'DOCUMENT_UPLOAD',
    'Form-II Land Use Certificate Generated & Signed',
    'Form-II Land Use Certificate generated, approved, and signed by authorized officer.',
    '{"control_type": "DOCUMENT_UPLOAD", "stage_code": "OPERATIONAL", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25, "machine_verified_optional_fact": "is_form_ii_verified", "attestation_role": "Area Land Officer", "form_fields": [{"name": "form_ii_certificate_ref", "type": "text", "label": "Form-II Certificate Reference", "required": true}, {"name": "form_ii_signed_date", "type": "date", "label": "Form-II Signature Date", "required": true}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    4,
    'प्रपत्र-II (भूमि उपयोग प्रमाण पत्र) तैयार एवं हस्ताक्षरित',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 5. No Standing Encroachment / Eviction Clearance Verified (machine-verified)
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_05',
    'POSSESSION',
    'BOOLEAN_DECLARATION',
    'No Standing Encroachment / Eviction Clearance Verified',
    'Certification that no active encroachments exist on target plots (encroachment count is 0).',
    '{"control_type": "BOOLEAN_DECLARATION", "stage_code": "OPERATIONAL", "machine_verified": true, "fact_key": "no_active_encroachments", "attestation_role": "System (machine-verified)", "form_fields": [{"name": "encroachment_clearance_verified", "type": "boolean", "label": "Target plots are free from standing encroachment / PP Act notices vacated", "required": true}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    5,
    'कोई स्थायी अतिक्रमण नहीं / बेदखली निकासी का सत्यापन',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 6. Award Published & Form-III 21-Day Grievance Window Cleared (machine-verified)
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_06',
    'POSSESSION',
    'BOOLEAN_DECLARATION',
    'Award Published & Form-III 21-Day Grievance Window Cleared',
    'Compensation award published and mandatory statutory 21-day grievance window elapsed with zero pending objections.',
    '{"control_type": "BOOLEAN_DECLARATION", "stage_code": "OPERATIONAL", "machine_verified": true, "fact_key": "is_form_iii_cleared", "attestation_role": "System (machine-verified)", "form_fields": [{"name": "award_and_window_cleared", "type": "boolean", "label": "Award published, 21-day objection period elapsed, zero pending grievances", "required": true}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    6,
    'मुआवजा अधिनिर्णय प्रकाशित एवं प्रपत्र-III 21-दिवसीय शिकायत अवधि समाप्त',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 7. PAF Compensation / R&R Disbursement Readiness Verified
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_07',
    'POSSESSION',
    'DOCUMENT_UPLOAD',
    'PAF Compensation / R&R Disbursement Readiness Verified',
    'Verification of compensation payment / R&R entitlement readiness for affected families.',
    '{"control_type": "DOCUMENT_UPLOAD", "stage_code": "OPERATIONAL", "requires_page_no": true, "allowed_file_types": ["pdf"], "max_size_mb": 25, "attestation_role": "Area Land Officer", "form_fields": [{"name": "treasury_ref_no", "type": "text", "label": "Treasury Reference / Account No", "required": false}, {"name": "payroll_batch_id", "type": "text", "label": "Payroll Batch Reference", "required": false}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    7,
    'परियोजना प्रभावित परिवार मुआवजा / पुनर्वास एवं पुनःस्थापन संवितरण तत्परता सत्यापित',
    TRUE,
    'M101',
    NOW(),
    NOW()
  ),
  -- 8. Site Handover Team, Survey Instruments & Notices Mobilized
  (
    gen_random_uuid(),
    'POSSESSION_CBA_CHK_08',
    'POSSESSION',
    'BOOLEAN_DECLARATION',
    'Site Handover Team, Survey Instruments & Notices Mobilized',
    'Handover field team briefed, registered mobile survey devices verified, and prior notices served.',
    '{"control_type": "BOOLEAN_DECLARATION", "stage_code": "OPERATIONAL", "attestation_role": "Area Land Officer", "form_fields": [{"name": "handover_team_mobilized", "type": "boolean", "label": "Field handover team, instruments, and boundary pillars mobilized", "required": true}, {"name": "device_id", "type": "text", "label": "Registered Mobile Device ID", "required": false}, {"name": "team_lead_name", "type": "text", "label": "Field Team Lead Name", "required": false}]}'::jsonb,
    '{"op": "eq", "field": "acq_mode_id", "value": 1}'::jsonb,
    1,
    TRUE,
    8,
    'साइट हैंडओवर टीम, सर्वेक्षण उपकरण एवं नोटिस जुटाए गए',
    TRUE,
    'M101',
    NOW(),
    NOW()
  )
ON CONFLICT (module_code, chk_code) DO UPDATE SET
  requirement_type = EXCLUDED.requirement_type,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  input_schema = EXCLUDED.input_schema,
  show_if = EXCLUDED.show_if,
  min_responses_required = EXCLUDED.min_responses_required,
  is_mandatory = EXCLUDED.is_mandatory,
  display_order = EXCLUDED.display_order,
  local_vernacular = EXCLUDED.local_vernacular,
  is_active = TRUE,
  updt_by = 'M101',
  updt_ts = NOW();

-- ── 4.4 Milestone Definitions (POSSESSION_TAKEN, POSSESSION_VERIFIED, POSSESSION_INCOMPLETE) ──
-- 1. POSSESSION_TAKEN on LAND_SCHEDULE / acq_land_schedule
INSERT INTO public.milestone_definition (
  id,
  module_code,
  milestone_code,
  name,
  description,
  entity_type,
  is_active,
  entry_by,
  updt_by,
  entry_ts,
  updt_ts
)
VALUES (
  gen_random_uuid(),
  'LAND_SCHEDULE',
  'POSSESSION_TAKEN',
  'Physical Possession Taken',
  'Physical possession taken and demarcated handover completed on land schedule plots',
  'acq_land_schedule',
  TRUE,
  'M101',
  'M101',
  NOW(),
  EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
)
ON CONFLICT (module_code, milestone_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  entity_type = EXCLUDED.entity_type,
  is_active = TRUE,
  updt_by = 'M101',
  updt_ts = EXTRACT(EPOCH FROM clock_timestamp())::BIGINT;

-- 2. POSSESSION_VERIFIED & POSSESSION_INCOMPLETE on POSSESSION / possession_record
INSERT INTO public.milestone_definition (
  id,
  module_code,
  milestone_code,
  name,
  description,
  entity_type,
  is_active,
  entry_by,
  updt_by,
  entry_ts,
  updt_ts
)
VALUES
  (
    gen_random_uuid(),
    'POSSESSION',
    'POSSESSION_VERIFIED',
    'Physical Possession Verified & Form-IV Prepared',
    'Boundary demarcated, pillars verified, and Form-IV possession certificate prepared',
    'possession_record',
    TRUE,
    'M101',
    'M101',
    NOW(),
    EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  ),
  (
    gen_random_uuid(),
    'POSSESSION',
    'POSSESSION_INCOMPLETE',
    'Physical Possession Incomplete / Demarcation Defect',
    'Demarcation closure error exceeded or boundary dispute recorded during field verification',
    'possession_record',
    TRUE,
    'M101',
    'M101',
    NOW(),
    EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  )
ON CONFLICT (module_code, milestone_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  entity_type = EXCLUDED.entity_type,
  is_active = TRUE,
  updt_by = 'M101',
  updt_ts = EXTRACT(EPOCH FROM clock_timestamp())::BIGINT;

-- Remove any unconditional AWARD_PUBLICATION dependency edge blocking Direct Purchase (Mode 6)
DELETE FROM public.milestone_dependency
WHERE milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE milestone_code IN ('POSSESSION_TAKEN', 'POSSESSION_HANDOVER')
)
AND required_milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE milestone_code = 'AWARD_PUBLICATION'
);

-- ── 4.5 Idempotent Verification Block ──────────────────────────────────────────
DO $$
DECLARE
  v_chk_count  INT;
  v_pp_table   BOOLEAN;
  v_encr_table BOOLEAN;
  v_gate_fn    BOOLEAN;
  v_conv_fn    BOOLEAN;
BEGIN
  -- 1. Assert 8 active POSSESSION_CBA_CHK_* rules
  SELECT COUNT(*) INTO v_chk_count
  FROM master.checklist_requirement_rule
  WHERE module_code = 'POSSESSION'
    AND chk_code LIKE 'POSSESSION_CBA_CHK_%'
    AND is_active = TRUE;

  IF v_chk_count <> 8 THEN
    RAISE EXCEPTION 'M101 VERIFICATION FAILED: expected 8 active POSSESSION_CBA_CHK_* rules, found %', v_chk_count;
  END IF;

  -- 2. Assert possession.possession_proposal table exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'possession' AND table_name = 'possession_proposal'
  ) INTO v_pp_table;

  IF NOT v_pp_table THEN
    RAISE EXCEPTION 'M101 VERIFICATION FAILED: possession.possession_proposal table missing';
  END IF;

  -- 3. Assert possession.encroachment table exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'possession' AND table_name = 'encroachment'
  ) INTO v_encr_table;

  IF NOT v_encr_table THEN
    RAISE EXCEPTION 'M101 VERIFICATION FAILED: possession.encroachment table missing';
  END IF;

  -- 4. Assert possession.check_unlock_gate function exists
  SELECT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'possession' AND p.proname = 'check_unlock_gate'
  ) INTO v_gate_fn;

  IF NOT v_gate_fn THEN
    RAISE EXCEPTION 'M101 VERIFICATION FAILED: possession.check_unlock_gate function missing';
  END IF;

  -- 5. Assert disbursement.check_convergence function exists
  SELECT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'disbursement' AND p.proname = 'check_convergence'
  ) INTO v_conv_fn;

  IF NOT v_conv_fn THEN
    RAISE EXCEPTION 'M101 VERIFICATION FAILED: disbursement.check_convergence function missing';
  END IF;

  RAISE NOTICE '✅ M101 verification passed: 8 CBA checklist rules active, tables and functions verified.';
END $$;

COMMIT;
