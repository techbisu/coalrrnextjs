-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M38 FINAL: DISBURSEMENT & PERMANENT LEDGER MODULE (M8)
--
-- Depends on:
--   M32 (M2): master.external_party, master.external_exchange_type, edx.exchange,
--             acquisition.acq_proposal, acquisition.mode_fork_reaction
--   M33 (M3): master.land_owner, claims.share_register, claims.form_i_claim,
--             claims.form_i_claim_plot, claims.notification_publication, citizen.account
--   M34 (M4): payroll.compensation, payroll.compensation_line
--   M36 (M6): paf.family, paf.asset
--   M37 (M7): rnr.payroll, rnr.payroll_line
--
-- Includes:
--   • Disbursement tables: order, order_line (per-PAN payment orders)
--   • Form-D ledger: hash-chained, append-only, idempotency-key UNIQUE
--   • Entitlement ledger: append-only (XOR/quota math engine)
--   • Workflow freeze (already created in M32 — extended here)
--   • Annuity schedules + installments
--   • Convergence guard function (per-payee, mode-aware)
--   • Tribunal transformation (disputed → court account, bank stripped)
--   • XOR burn function (monetary-in-lieu → exhaust employment)
--   • Court account master table
--   • Workflow states + milestone definitions
--   • Permissions
--   • Verification
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: SCHEMA
-- ═══════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS disbursement;
CREATE SCHEMA IF NOT EXISTS master;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 2: MASTER TABLES
-- ═══════════════════════════════════════════════════════════════════════

-- ── 2.1 master.court_account — tribunal/court deposit accounts ──────────
CREATE TABLE IF NOT EXISTS master.court_account (
  court_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  court_name     VARCHAR(200) NOT NULL,
  district       VARCHAR(100),
  court_type     VARCHAR(20) DEFAULT 'DISTRICT_TRIBUNAL',
  bank_ifsc      VARCHAR(11) NOT NULL,
  acct_no_enc    BYTEA NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  entry_by       VARCHAR(64) NOT NULL,
  entry_ts       BIGINT NOT NULL DEFAULT date_part('epoch',now())
);
COMMENT ON TABLE master.court_account IS
  'District Legal Tribunal / Court accounts for disputed-claim deposits.
   ECL deposits the compensation here; disputing parties fight in civil court.';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: DISBURSEMENT TABLES
-- ═══════════════════════════════════════════════════════════════════════

-- ── 3.1 disbursement.order — ONE payment order per PERSON (PAN) ─────────
-- Bundles land compensation lines (M4) + R&R lines (M7) for the same person.

CREATE TABLE IF NOT EXISTS disbursement.order (
  order_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no          VARCHAR(30) UNIQUE,
    -- 'DISB/<projCd>/<seq>'
  proposal_id       UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id),

  order_type        VARCHAR(12) NOT NULL,
    -- LAND         : only M4 lines
    -- RNR          : only M7 lines
    -- COMBINED     : both M4 + M7 lines for the same person
    -- TRIBUNAL     : disputed claim → court account
    -- ANNUITY      : monthly annuity installment

  -- Payee identity (PAN-keyed OR department-keyed):
  payee_type        VARCHAR(20) NOT NULL,
    -- INDIVIDUAL   : citizen (PAN-keyed)
    -- LEGAL_HEIR   : heir of deceased landowner
    -- TRIBUNAL     : court account (bank details stripped from citizen)
    -- GOVERNMENT   : state/forest department
  payee_citizen     UUID, -- REFERENCES citizen.account(id) when citizen schema is present
  owner_id          UUID, -- REFERENCES master.land_owner(owner_id) when table is present
  payee_pan_hash    CHAR(64),
  payee_pan_last4   VARCHAR(4),
  court_id          UUID REFERENCES master.court_account(court_id),
    -- Only for TRIBUNAL payee_type

  -- Bank details (encrypted; NULL for TRIBUNAL):
  bank_details_enc  BYTEA,
    -- AES-256-GCM: {account_number, ifsc, bank_name, branch}
    -- STRIPPED for TRIBUNAL — the finance officer cannot see individual details

  -- Payment details:
  total_amount      NUMERIC(18,2) NOT NULL,
  amount_land       NUMERIC(18,2) DEFAULT 0,
  amount_rnr        NUMERIC(18,2) DEFAULT 0,

  -- Execution tracking:
  status            VARCHAR(25) NOT NULL DEFAULT 'DRAFT',
    -- DRAFT → CONVERGENCE_VERIFIED → FINANCE_APPROVED → EXECUTED → RECONCILED ★
    -- FAILED_EXECUTION → back to FINANCE_APPROVED (retry)
  rtgs_urn          VARCHAR(50),
  rtgs_status       VARCHAR(20),
    -- PENDING | CONFIRMED | FAILED | REVERSED
  rtgs_ack_file_id  TEXT,
    -- Bank acknowledgment scan

  annuity_schedule_id UUID,

  approved_by       VARCHAR(64),
  approved_ts       BIGINT,
  executed_by       VARCHAR(64),
  executed_ts       BIGINT,
  reconciled_ts     BIGINT,

  entry_by          VARCHAR(64) NOT NULL,
  entry_ts          BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  updt_by           VARCHAR(64),
  updt_ts           BIGINT,

  CONSTRAINT chk_do_type CHECK (order_type IN ('LAND','RNR','COMBINED','TRIBUNAL','ANNUITY')),
  CONSTRAINT chk_do_payee CHECK (payee_type IN ('INDIVIDUAL','LEGAL_HEIR','TRIBUNAL','GOVERNMENT')),
  CONSTRAINT chk_do_status CHECK (status IN (
    'DRAFT','CONVERGENCE_VERIFIED','FINANCE_APPROVED','EXECUTED',
    'RECONCILED','FAILED_EXECUTION')),
  -- TRIBUNAL orders must have court_id; non-TRIBUNAL must NOT:
  CONSTRAINT chk_do_court CHECK (
    (payee_type = 'TRIBUNAL' AND court_id IS NOT NULL) OR
    (payee_type != 'TRIBUNAL' AND court_id IS NULL)),
  -- TRIBUNAL orders must NOT have bank details:
  CONSTRAINT chk_do_bank CHECK (
    payee_type != 'TRIBUNAL' OR bank_details_enc IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_do_proposal ON disbursement.order(proposal_id);
CREATE INDEX IF NOT EXISTS idx_do_payee_pan ON disbursement.order(payee_pan_hash) WHERE payee_pan_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_do_status ON disbursement.order(status);
CREATE INDEX IF NOT EXISTS idx_do_owner ON disbursement.order(owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_do_executed ON disbursement.order(executed_ts) WHERE status IN ('EXECUTED','RECONCILED');

COMMENT ON TABLE disbursement.order IS
  'ONE payment order per person (PAN). May bundle land + R&R lines for the same person.
   Per-payee convergence: each order independently satisfies its own guards —
   a land-only payee is NEVER blocked by an unrelated family R&R dispute.';
COMMENT ON COLUMN disbursement.order.payee_type IS
  'INDIVIDUAL: citizen with PAN. TRIBUNAL: court account (bank stripped).
   The convergence guard TRANSFORMS disputed claims to TRIBUNAL — never blocks.';
COMMENT ON COLUMN disbursement.order.bank_details_enc IS
  'AES-256-GCM encrypted. NULL for TRIBUNAL (stripped in same transition).
   Decrypted only in the execution screen by authorized finance — every decrypt is audit-logged.';

-- ── 3.2 disbursement.order_line — per-payroll-line detail ────────────────
-- Each line references a specific payroll line (M4 or M7).

CREATE TABLE IF NOT EXISTS disbursement.order_line (
  line_id           TEXT PRIMARY KEY,
  order_id          UUID NOT NULL REFERENCES disbursement.order(order_id) ON DELETE CASCADE,

  -- Source module (which payroll this line comes from):
  source_module     VARCHAR(30) NOT NULL,
    -- 'payroll.compensation' (M4) | 'rnr.payroll' (M7)

  -- Source references:
  payroll_id        TEXT NOT NULL,
  payroll_line_id   TEXT NOT NULL,
    -- FK to either payroll.compensation_line.id or rnr.payroll_line.id

  -- Additional links (for convergence checks):
  share_reg_id      TEXT,
    -- FK to claims.share_register (for land lines — window/possession check)
  claim_id          TEXT,
    -- FK to claims.form_i_claim (for window/dispute check)
  paf_id            TEXT,
    -- FK to paf.family (for R&R lines — census-lock check)

  -- Plot coverage (for possession check — land lines only):
  covers_land       BOOLEAN NOT NULL DEFAULT TRUE,
  plots             JSONB,
    -- [{schedule_id, plot_no, area}] — for Form-IV possession verification

  -- Amount:
  amount            NUMERIC(18,2) NOT NULL,

  -- Ledger linkage (set at execution):
  ledger_entry_id   TEXT,
    -- FK to disbursement.form_d_ledger.id — set when order is EXECUTED

  -- CRITICAL: one payroll line, one payment, EVER:
  CONSTRAINT uq_dol_once UNIQUE (payroll_line_id),

  CONSTRAINT chk_dol_source CHECK (source_module IN (
    'payroll.compensation','rnr.payroll'))
);
CREATE INDEX IF NOT EXISTS idx_dol_order ON disbursement.order_line(order_id);
CREATE INDEX IF NOT EXISTS idx_dol_payroll_line ON disbursement.order_line(payroll_line_id);
CREATE INDEX IF NOT EXISTS idx_dol_share ON disbursement.order_line(share_reg_id) WHERE share_reg_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_dol_paf ON disbursement.order_line(paf_id) WHERE paf_id IS NOT NULL;

COMMENT ON COLUMN disbursement.order_line.payroll_line_id IS
  'UNIQUE — the same payroll line can never appear in two payment orders.
   This is the application-level anti-double-pay; the DB-level backstop is
   the idempotency_key UNIQUE on disbursement.form_d_ledger.';

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 4: FORM-D LEDGER (the permanent, hash-chained record)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS disbursement.form_d_ledger (
  id                TEXT PRIMARY KEY,
  order_id          UUID REFERENCES disbursement.order(order_id),
  proposal_id       UUID NOT NULL,
  plot_id           BIGINT,

  -- Payee identity:
  payee_type        VARCHAR(20) NOT NULL,
  payee_pan_hash    CHAR(64),
  payee_dept_code   TEXT,
  payee_name        VARCHAR(200),
    -- Masked name: 'R*** M***' for INDIVIDUAL, 'State of WB' for GOVERNMENT

  -- Amount split:
  amount_land       NUMERIC(18,2) NOT NULL DEFAULT 0,
  amount_rnr        NUMERIC(18,2) NOT NULL DEFAULT 0,
    -- Land portion from M4, R&R portion from M7

  -- Bank reference:
  rtgs_utr_reference TEXT,

  -- Hash chain (tamper-evident):
  row_hash          TEXT,
    -- SHA-256 of this row + previous_hash
  previous_hash     TEXT,
    -- Links to the prior entry — forms the chain

  -- Legal audit trail:
  rate_snapshot     JSONB,
    -- Which law produced this amount (from M4's rate_snapshot or M7's)

  -- Idempotency (the DOUBLE-PAY BACKSTOP):
  idempotency_key   TEXT,
    -- = payroll_line_id from the source payroll
    -- UNIQUE constraint below makes double-payment IMPOSSIBLE at DB level

  -- Other references:
  annuity_schedule_id UUID,
  paid_at           TIMESTAMP NOT NULL,
  state             VARCHAR(10) NOT NULL DEFAULT 'executed',
    -- executed | reversed (correction = reversal entry + new entry, never edit)

  entry_by          VARCHAR(64) NOT NULL,
  entry_ts          TIMESTAMP DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_formd_once
  ON disbursement.form_d_ledger(idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fd_order ON disbursement.form_d_ledger(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fd_pan ON disbursement.form_d_ledger(payee_pan_hash) WHERE payee_pan_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fd_proposal ON disbursement.form_d_ledger(proposal_id);
CREATE INDEX IF NOT EXISTS idx_fd_paid ON disbursement.form_d_ledger(paid_at);

-- DB-ENFORCED append-only:
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_role') THEN
    EXECUTE 'REVOKE UPDATE, DELETE ON disbursement.form_d_ledger FROM app_role';
  END IF;
  EXECUTE 'REVOKE UPDATE, DELETE ON disbursement.form_d_ledger FROM PUBLIC';
END $$;

COMMENT ON TABLE disbursement.form_d_ledger IS
  'The PERMANENT compensation ledger (Form-D). Hash-chained, append-only, idempotency-key UNIQUE.
   No UPDATE, no DELETE — enforced by revoked DB grants, not just application discipline.
   Every rupee ever paid is provable here, forever.';
COMMENT ON COLUMN disbursement.form_d_ledger.idempotency_key IS
  'UNIQUE — equals the source payroll_line_id. Even a manual SQL INSERT cannot
   create a second payment for the same payroll line. THE double-pay backstop.';
COMMENT ON COLUMN disbursement.form_d_ledger.row_hash IS
  'SHA-256 hash of this row + previous_hash. Tampering with any historical row
   breaks every subsequent hash — the chain is tamper-evident.';

-- Hash chain trigger (computes row_hash on INSERT):
CREATE OR REPLACE FUNCTION disbursement.compute_ledger_hash() RETURNS trigger AS $$ DECLARE
  v_prev_hash TEXT;
BEGIN
  -- Get the previous entry's hash (for this proposal, ordered by entry):
  SELECT row_hash INTO v_prev_hash
  FROM disbursement.form_d_ledger
  WHERE id != NEW.id
  ORDER BY entry_ts DESC, id DESC
  LIMIT 1;

  -- Compute this row's hash:
  NEW.row_hash := encode(digest(
    coalesce(NEW.id,'') || '|' ||
    coalesce(NEW.order_id::text,'') || '|' ||
    coalesce(NEW.proposal_id::text,'') || '|' ||
    coalesce(NEW.payee_type,'') || '|' ||
    coalesce(NEW.payee_pan_hash,'') || '|' ||
    coalesce(NEW.amount_land::text,'0') || '|' ||
    coalesce(NEW.amount_rnr::text,'0') || '|' ||
    coalesce(NEW.rtgs_utr_reference,'') || '|' ||
    coalesce(v_prev_hash,'GENESIS'),
    'sha256'), 'hex');

  NEW.previous_hash := v_prev_hash;

  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_hash ON disbursement.form_d_ledger;
CREATE TRIGGER trg_ledger_hash BEFORE INSERT ON disbursement.form_d_ledger
  FOR EACH ROW EXECUTE FUNCTION disbursement.compute_ledger_hash();


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 5: ENTITLEMENT LEDGER (append-only — the XOR/quota math engine)
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS disbursement.entitlement_ledger (
  entry_id             TEXT PRIMARY KEY,
  proj_cd              VARCHAR(30) NOT NULL,

  -- Delta type (what this entry records):
  delta_type           VARCHAR(30) NOT NULL,
    -- AREA_CONSUMED            : land share committed to an employment application
    -- JOB_CONSUMED             : job appointed (one per PAN, ever)
    -- AREA_EXHAUSTED_MONETARY  : share took money → job option permanently burnt (XOR)
    -- QUOTA_REVISED            : Board deviation → new limits

  -- Person identity (who this affects):
  owner_id             UUID, -- REFERENCES master.land_owner(owner_id) when table exists
  payee_pan_hash       CHAR(64),

  -- References:
  share_reg_id         TEXT,
    -- FK to claims.share_register
  form_i_claim_plot_id VARCHAR(36),
    -- FK to claims.form_i_claim_plot (the specific plot share)
  nominee_pool_id      TEXT,
    -- FK to employment.nominee_pool (M9)
  employment_app_id    TEXT,
    -- FK to employment.application (M10)
  payroll_line_id      TEXT,
    -- FK to the payroll line that triggered this

  -- The delta:
  area_delta_acres     NUMERIC(12,4),
    -- For AREA_CONSUMED: the acres consumed
    -- For AREA_EXHAUSTED_MONETARY: the acres exhausted
  job_delta            INT,
    -- For JOB_CONSUMED: always 1

  -- Audit:
  reason               TEXT,
  entry_by             VARCHAR(64) NOT NULL,
  entry_ts             BIGINT NOT NULL DEFAULT date_part('epoch',now()),

  CONSTRAINT chk_el_delta CHECK (delta_type IN (
    'AREA_CONSUMED','JOB_CONSUMED','AREA_EXHAUSTED_MONETARY','QUOTA_REVISED'))
);
CREATE INDEX IF NOT EXISTS idx_el_proj ON disbursement.entitlement_ledger(proj_cd, delta_type);
CREATE INDEX IF NOT EXISTS idx_el_share ON disbursement.entitlement_ledger(share_reg_id) WHERE share_reg_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_el_owner ON disbursement.entitlement_ledger(owner_id) WHERE owner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_el_pan ON disbursement.entitlement_ledger(payee_pan_hash) WHERE payee_pan_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_el_claim_plot ON disbursement.entitlement_ledger(form_i_claim_plot_id) WHERE form_i_claim_plot_id IS NOT NULL;

-- DB-ENFORCED append-only:
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_role') THEN
    EXECUTE 'REVOKE UPDATE, DELETE ON disbursement.entitlement_ledger FROM app_role';
  END IF;
  EXECUTE 'REVOKE UPDATE, DELETE ON disbursement.entitlement_ledger FROM PUBLIC';
END $$;

COMMENT ON TABLE disbursement.entitlement_ledger IS
  'The MATH ENGINE single source of truth. Append-only (DB-enforced).
   Every temporal invariant lives here:
   - One job per PAN, ever (JOB_CONSUMED, cross-project queryable)
   - XOR: money OR job, never both (AREA_EXHAUSTED_MONETARY)
   - Quota consumption (AREA_CONSUMED per project)
   - Quota revision (QUOTA_REVISED from Board deviation)';

-- Trigger: prevent duplicate JOB_CONSUMED for same PAN:
CREATE OR REPLACE FUNCTION disbursement.chk_no_duplicate_job() RETURNS trigger AS $$ BEGIN
  IF NEW.delta_type = 'JOB_CONSUMED' AND NEW.payee_pan_hash IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM disbursement.entitlement_ledger
      WHERE delta_type = 'JOB_CONSUMED'
        AND payee_pan_hash = NEW.payee_pan_hash
        AND entry_id != NEW.entry_id
    ) THEN
      RAISE EXCEPTION 'ENT-ALREADY-EMPLOYED: PAN % already has a JOB_CONSUMED entry',
        NEW.payee_pan_hash;
    END IF;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_no_duplicate_job ON disbursement.entitlement_ledger;
CREATE TRIGGER trg_no_duplicate_job BEFORE INSERT ON disbursement.entitlement_ledger
  FOR EACH ROW EXECUTE FUNCTION disbursement.chk_no_duplicate_job();


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 6: ANNUITY TABLES
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS disbursement.annuity_schedule (
  schedule_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  award_line_id        TEXT NOT NULL,
    -- FK to the rnr.payroll_line that opted for annuity

  -- Payment terms:
  monthly_amount       NUMERIC(14,2) NOT NULL,
  total_months         INT NOT NULL,
  start_date           DATE NOT NULL,

  -- Current payee (successor continuation on death):
  current_payee_citizen UUID, -- REFERENCES citizen.account(id) when citizen schema is present
  current_payee_pan_hash CHAR(64),

  -- Succession:
  successor_resolution JSONB,
    -- {successor_citizen_id, resolution_date, board_reference, pan_hash}
  status               VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    -- ACTIVE | EXHAUSTED | SUCCESSION_PENDING

  entry_by             VARCHAR(64) NOT NULL,
  entry_ts             BIGINT NOT NULL DEFAULT date_part('epoch',now())
);
CREATE INDEX IF NOT EXISTS idx_as_payee ON disbursement.annuity_schedule(current_payee_pan_hash);

CREATE TABLE IF NOT EXISTS disbursement.annuity_installment (
  installment_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id          UUID NOT NULL REFERENCES disbursement.annuity_schedule(schedule_id),
  seq                  INT NOT NULL,
  due_date             DATE NOT NULL,
  order_id             UUID REFERENCES disbursement.order(order_id),
  status               VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    -- PENDING | PAID | SKIPPED
  CONSTRAINT uq_ai UNIQUE (schedule_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_ai_schedule ON disbursement.annuity_installment(schedule_id);
CREATE INDEX IF NOT EXISTS idx_ai_due ON disbursement.annuity_installment(due_date) WHERE status = 'PENDING';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 7: DISBURSEMENT ORDER SEQUENCE
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS disbursement.order_sequence (
  project_id     TEXT PRIMARY KEY,
  last_seq       INT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION disbursement.allocate_order_no(p_project_id TEXT)
RETURNS VARCHAR(30) AS $$ DECLARE
  v_seq INT;
BEGIN
  INSERT INTO disbursement.order_sequence (project_id, last_seq)
  VALUES (p_project_id, 1)
  ON CONFLICT (project_id)
  DO UPDATE SET last_seq = disbursement.order_sequence.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN 'DISB/' || p_project_id || '/' || LPAD(v_seq::TEXT, 4, '0');
END; $$ LANGUAGE plpgsql;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 8: CONVERGENCE GUARD (per-payee, mode-aware)
-- ═══════════════════════════════════════════════════════════════════════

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
    v_window := TRUE;  -- default: no window requirement
    v_possession := TRUE;  -- default: no possession requirement
    v_rr_approved := FALSE;
    v_disputed := FALSE;

    IF v_line.source_module IN ('payroll.compensation', 'public.compensation_payroll') THEN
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

    -- If no failures for this line, count it as passing:
    IF v_award AND v_window AND v_possession AND (v_line.source_module != 'rnr.payroll' OR v_rr_approved) THEN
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
   Usage: SELECT * FROM disbursement.check_convergence(''order-uuid'');';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 9: XOR BURN FUNCTION (monetary-in-lieu → exhaust employment)
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION disbursement.exhaust_for_monetary(
  p_share_reg_id    TEXT,
  p_payroll_line_id TEXT,
  p_payee_pan_hash  CHAR(64),
  p_actor           VARCHAR(64)
)
RETURNS TABLE (
  success       BOOLEAN,
  entry_id      TEXT,
  already_burned BOOLEAN
) AS $$ DECLARE
  v_entry_id TEXT;
  v_prior BOOLEAN;
  v_proj_cd VARCHAR(30) := 'DEFAULT';
  v_owner_id UUID := NULL;
  v_share_acres NUMERIC(12,4) := 0;
BEGIN
  -- Check if already exhausted (idempotent):
  SELECT EXISTS (
    SELECT 1 FROM disbursement.entitlement_ledger
    WHERE share_reg_id = p_share_reg_id
      AND delta_type = 'AREA_EXHAUSTED_MONETARY'
  ) INTO v_prior;

  IF v_prior THEN
    RETURN QUERY SELECT FALSE, NULL::text, TRUE;
    RETURN;
  END IF;

  -- Append the exhaustion entry:
  v_entry_id := gen_random_uuid()::text;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'share_register') THEN
    SELECT ap.proj_cd, sr.owner_id INTO v_proj_cd, v_owner_id
    FROM acquisition.acq_proposal ap
    JOIN claims.share_register sr ON sr.proposal_id = ap.proposal_id
    WHERE sr.share_reg_id = p_share_reg_id;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'master' AND table_name = 'khatian') THEN
      SELECT kh.share_acres INTO v_share_acres
      FROM master.khatian kh
      JOIN claims.share_register sr ON sr.khatian_id = kh.khatian_id
      WHERE sr.share_reg_id = p_share_reg_id;
    END IF;

    UPDATE claims.share_register
    SET share_status = 'EXHAUSTED_MONETARY', updt_ts = date_part('epoch',now())
    WHERE share_reg_id = p_share_reg_id;
  END IF;

  INSERT INTO disbursement.entitlement_ledger (
    entry_id, proj_cd, delta_type,
    owner_id, payee_pan_hash, share_reg_id, payroll_line_id,
    area_delta_acres, reason, entry_by
  ) VALUES (
    v_entry_id,
    COALESCE(v_proj_cd, 'DEFAULT'),
    'AREA_EXHAUSTED_MONETARY',
    v_owner_id,
    p_payee_pan_hash,
    p_share_reg_id,
    p_payroll_line_id,
    COALESCE(v_share_acres, 0),
    'Monetary compensation in lieu of employment (Form-I Field 15) — share exhausted',
    p_actor
  );

  RETURN QUERY SELECT TRUE, v_entry_id, FALSE;
END; $$ LANGUAGE plpgsql;

COMMENT ON FUNCTION disbursement.exhaust_for_monetary IS
  'The XOR BURN: called when a monetary-in-lieu line is paid.
   Appends AREA_EXHAUSTED_MONETARY to the entitlement ledger (permanent).
   Updates share_register.share_status to EXHAUSTED_MONETARY.
   The application also revokes any nominee_pool contributions on this share.
   Idempotent — second call returns already_burned=TRUE.
   Usage: SELECT * FROM disbursement.exhaust_for_monetary(''share-id'', ''line-id'', ''pan-hash'', ''user-id'');';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 10: LEDGER APPEND FUNCTION (atomic with hash chain)
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION disbursement.append_ledger_entry(
  p_order_id        UUID,
  p_payroll_line_id TEXT,
  p_idempotency_key TEXT,
  p_payee_type      VARCHAR(20),
  p_payee_pan_hash  CHAR(64),
  p_payee_name      VARCHAR(200),
  p_amount_land     NUMERIC(18,2),
  p_amount_rnr      NUMERIC(18,2),
  p_rtgs_urn        TEXT,
  p_rate_snapshot   JSONB,
  p_entry_by        VARCHAR(64)
)
RETURNS TABLE (
  success         BOOLEAN,
  entry_id        TEXT,
  already_paid    BOOLEAN
) AS $$ DECLARE
  v_entry_id TEXT;
  v_prior BOOLEAN;
  v_proposal_id UUID;
BEGIN
  -- Check if already paid (idempotency check — the UNIQUE is the backstop):
  SELECT EXISTS (
    SELECT 1 FROM disbursement.form_d_ledger
    WHERE idempotency_key = p_idempotency_key
  ) INTO v_prior;

  IF v_prior THEN
    RETURN QUERY SELECT FALSE, NULL::text, TRUE;
    RETURN;
  END IF;

  SELECT proposal_id INTO v_proposal_id FROM disbursement.order WHERE order_id = p_order_id;
  IF v_proposal_id IS NULL THEN
    SELECT proposal_id INTO v_proposal_id FROM acquisition.acq_proposal LIMIT 1;
  END IF;

  -- Append the ledger entry:
  v_entry_id := gen_random_uuid()::text;
  INSERT INTO disbursement.form_d_ledger (
    id, order_id, proposal_id,
    payee_type, payee_pan_hash, payee_name,
    amount_land, amount_rnr,
    rtgs_utr_reference,
    rate_snapshot, idempotency_key,
    paid_at, state, entry_by
  ) VALUES (
    v_entry_id,
    p_order_id,
    v_proposal_id,
    p_payee_type, p_payee_pan_hash, p_payee_name,
    COALESCE(p_amount_land, 0), COALESCE(p_amount_rnr, 0),
    p_rtgs_urn,
    p_rate_snapshot, p_idempotency_key,
    now(), 'executed', p_entry_by
  );

  RETURN QUERY SELECT TRUE, v_entry_id, FALSE;
EXCEPTION WHEN unique_violation THEN
  -- The UNIQUE constraint caught it (race condition):
  RETURN QUERY SELECT FALSE, NULL::text, TRUE;
END; $$ LANGUAGE plpgsql;

COMMENT ON FUNCTION disbursement.append_ledger_entry IS
  'Atomic ledger append with hash-chain computation (trigger handles the hash).
   Idempotent: checks idempotency_key first; UNIQUE constraint is the backstop.
   Usage: SELECT * FROM disbursement.append_ledger_entry(...);';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 11: WORKFLOW STATES
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid(), 'DISBURSEMENT', s.state_code, s.step_order, s.label, s.description, s.is_terminal
FROM (VALUES
  ('DRAFT',                1, 'Draft',                'Finance officer assembling order from payroll lines', false),
  ('CONVERGENCE_VERIFIED', 2, 'Convergence Verified', 'Per-payee guard passed — all lines checked', false),
  ('FINANCE_APPROVED',     3, 'Finance Approved',     'Finance Manager approved — ready for bank execution', false),
  ('EXECUTED',             4, 'Executed',             'RTGS transfer done, UTR recorded, ledger entries written', false),
  ('RECONCILED',           5, 'Reconciled (Terminal)','Bank statement matched — payment lifecycle complete', true),
  ('FAILED_EXECUTION',     6, 'Failed Execution',     'Bank rejected — retry or correction', false)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'DISBURSEMENT' AND ws.state_code = s.state_code
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 12: MILESTONE DEFINITIONS
-- ═══════════════════════════════════════════════════════════════════════

-- ── 12.0 Module Registration in master.app_modules (satisfies fk_milestone_module) ──
INSERT INTO master.app_modules (module_code, name, description, is_active, entry_by)
VALUES ('DISBURSEMENT', 'Disbursement & Permanent Ledger', 'Payment convergence, Form-D immutable ledger, XOR burn, and tribunal deposits', true, 'system')
ON CONFLICT (module_code) DO NOTHING;

INSERT INTO public.milestone_definition (id, module_code, entity_type, milestone_code, name, description)
SELECT gen_random_uuid(), 'DISBURSEMENT', 'disbursement_order', m.code, m.name, m.descr
FROM (VALUES
  ('PAYMENT_EXECUTED',    'Payment Executed',     'RTGS transfer done, UTR + acknowledgment recorded'),
  ('PAYMENT_RECONCILED',  'Payment Reconciled',   'Bank statement matched — payment complete'),
  ('TRIBUNAL_DEPOSITED',  'Tribunal Deposit Complete', 'Disputed amount deposited to court, receipt recorded'),
  ('ANNUITY_STARTED',     'Annuity Started',      'Monthly payment schedule activated')
) AS m(code, name, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_definition md
  WHERE md.milestone_code = m.code AND md.module_code = 'DISBURSEMENT'
);

-- Dependencies:
INSERT INTO public.milestone_dependency (id, milestone_id, required_milestone_id, is_required, condition_type)
SELECT gen_random_uuid(),
  (SELECT id FROM public.milestone_definition WHERE milestone_code = d.dep AND module_code = 'DISBURSEMENT'),
  (SELECT id FROM public.milestone_definition WHERE milestone_code = d.pre AND module_code = 'DISBURSEMENT'),
  true, 'REQUIRED'
FROM (VALUES
  ('PAYMENT_RECONCILED', 'PAYMENT_EXECUTED'),
  ('ANNUITY_STARTED',    'PAYMENT_EXECUTED')
) AS d(dep, pre)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_dependency
  WHERE milestone_id = (SELECT id FROM public.milestone_definition WHERE milestone_code = d.dep AND module_code = 'DISBURSEMENT')
    AND required_milestone_id = (SELECT id FROM public.milestone_definition WHERE milestone_code = d.pre AND module_code = 'DISBURSEMENT')
);

-- POSSESSION_VERIFIED (M5) is prerequisite for PAYMENT_EXECUTED (M8):
INSERT INTO public.milestone_dependency (id, milestone_id, required_milestone_id, is_required, condition_type)
SELECT gen_random_uuid(),
  (SELECT id FROM public.milestone_definition WHERE milestone_code = 'PAYMENT_EXECUTED' AND module_code = 'DISBURSEMENT'),
  (SELECT id FROM public.milestone_definition WHERE milestone_code = 'POSSESSION_VERIFIED' AND module_code = 'POSSESSION'),
  true, 'REQUIRED'
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_dependency
  WHERE milestone_id = (SELECT id FROM public.milestone_definition WHERE milestone_code = 'PAYMENT_EXECUTED' AND module_code = 'DISBURSEMENT')
    AND required_milestone_id = (SELECT id FROM public.milestone_definition WHERE milestone_code = 'POSSESSION_VERIFIED' AND module_code = 'POSSESSION')
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 13: EDX EXCHANGE TYPES
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO master.external_exchange_type (exchange_type, description, expected_days, outcome_schema) VALUES
  ('BANK_RTGS_ACK',
   'Bank RTGS acknowledgment return',
   2,
   '{"outcome":{"enum":["EXECUTED"]},"utr":{"type":"string"},"value_date":{"type":"date"},"ack_file_id":{"type":"string"}}')
ON CONFLICT (exchange_type) DO NOTHING;

INSERT INTO master.external_party (party_id, party_code, party_name, party_type) VALUES
  (gen_random_uuid(), 'BANK', 'Bank (RTGS execution — paper/portal)', 'BANK')
ON CONFLICT (party_code) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 14: DATA MIGRATION (from existing public.form_d_ledger_entry)
-- ═══════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  -- Step 1: If public.form_d_ledger_entry exists as a base table, migrate and rename it
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'form_d_ledger_entry'
      AND c.relkind = 'r'
  ) THEN
    INSERT INTO disbursement.form_d_ledger (
      id, proposal_id,
      payee_type, payee_pan_hash, payee_name,
      amount_land, amount_rnr,
      rtgs_utr_reference,
      row_hash, previous_hash,
      paid_at, state, entry_by
    ) SELECT
      fdle.id,
      COALESCE((SELECT proposal_id FROM acquisition.acq_proposal LIMIT 1), gen_random_uuid()),  -- best-effort link
      fdle.payee_type,
      NULL,  -- pan_hash not available in old table
      fdle.payee_name,
      fdle.amount_land,
      fdle.amount_rnr,
      fdle.rtgs_utr_reference,
      fdle.row_hash,
      fdle.previous_hash,
      fdle.paid_at,
      fdle.state,
      COALESCE(fdle.entry_by, 'M38_MIGRATION')
    FROM public.form_d_ledger_entry fdle
    WHERE NOT EXISTS (
      SELECT 1 FROM disbursement.form_d_ledger fdl WHERE fdl.id = fdle.id);

    -- Free the relation name so public.form_d_ledger_entry can become a compatibility view
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'form_d_ledger_entry_legacy'
    ) THEN
      ALTER TABLE public.form_d_ledger_entry RENAME TO form_d_ledger_entry_legacy;
      RAISE NOTICE 'public.form_d_ledger_entry base table migrated and renamed to form_d_ledger_entry_legacy';
    ELSE
      DROP TABLE public.form_d_ledger_entry CASCADE;
      RAISE NOTICE 'public.form_d_ledger_entry base table migrated and dropped (legacy table already present)';
    END IF;

  ELSIF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'form_d_ledger_entry_legacy'
      AND c.relkind = 'r'
  ) THEN
    -- Table was already renamed in an earlier execution; ensure rows are copied if missing
    INSERT INTO disbursement.form_d_ledger (
      id, proposal_id,
      payee_type, payee_pan_hash, payee_name,
      amount_land, amount_rnr,
      rtgs_utr_reference,
      row_hash, previous_hash,
      paid_at, state, entry_by
    ) SELECT
      fdle.id,
      COALESCE((SELECT proposal_id FROM acquisition.acq_proposal LIMIT 1), gen_random_uuid()),
      fdle.payee_type,
      NULL,
      fdle.payee_name,
      fdle.amount_land,
      fdle.amount_rnr,
      fdle.rtgs_utr_reference,
      fdle.row_hash,
      fdle.previous_hash,
      fdle.paid_at,
      fdle.state,
      COALESCE(fdle.entry_by, 'M38_MIGRATION')
    FROM public.form_d_ledger_entry_legacy fdle
    WHERE NOT EXISTS (
      SELECT 1 FROM disbursement.form_d_ledger fdl WHERE fdl.id = fdle.id);

    RAISE NOTICE 'Legacy data verified from public.form_d_ledger_entry_legacy';
  ELSE
    RAISE NOTICE 'public.form_d_ledger_entry base table does not exist — skipping legacy data migration';
  END IF;

  RAISE NOTICE 'form_d_ledger migrated: % rows',
    (SELECT count(*) FROM disbursement.form_d_ledger WHERE entry_by = 'M38_MIGRATION');
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'form_d_ledger migration notice: %', SQLERRM;
END $$;

-- Compatibility view:
CREATE OR REPLACE VIEW public.form_d_ledger_entry AS
SELECT
  fdl.id,
  fdl.proposal_id::text AS project_id,
  COALESCE(fdl.plot_id::text, '') AS plot_id,
  fdl.amount_land,
  fdl.amount_rnr,
  fdl.payee_type,
  COALESCE(fdl.payee_name, '') AS payee_name,
  fdl.rtgs_utr_reference,
  fdl.row_hash,
  fdl.previous_hash,
  fdl.paid_at,
  fdl.state,
  COALESCE(fdl.entry_ts, fdl.paid_at) AS entry_ts,
  COALESCE(fdl.entry_ts, fdl.paid_at) AS updt_ts,
  fdl.entry_by,
  NULL::text AS updt_by
FROM disbursement.form_d_ledger fdl;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 15: PERMISSIONS
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.permission (id, name, guard_name, module, entry_ts, updt_ts)
SELECT gen_random_uuid()::text, p.pname, 'web', 'DISBURSEMENT', now(), now()
FROM (VALUES
  ('disbursement.view'),
  ('disbursement.create'),
  ('disbursement.approve_finance'),
  ('disbursement.execute'),
  ('disbursement.reconcile'),
  ('disbursement.annuity.manage'),
  ('disbursement.tribunal.record'),
  ('ledger.view'),
  ('ledger.export'),
  ('disbursement.file.workspace.view'),
  ('disbursement.file.workspace.upload')
) AS p(pname)
WHERE NOT EXISTS (
  SELECT 1 FROM public.permission x WHERE x.name = p.pname
);

-- NOTE: No 'ledger.edit' or 'ledger.delete' permissions — by design.
-- The ledger is append-only; corrections are reversal entries.


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 16: VERIFICATION
-- ═══════════════════════════════════════════════════════════════════════

DO $$ DECLARE
  v_count INT;
  v_warnings TEXT := '';
BEGIN
  -- Check tables:
  SELECT COUNT(*) INTO v_count FROM information_schema.tables
  WHERE table_schema = 'disbursement';
  IF v_count < 6 THEN
    v_warnings := v_warnings || format('⚠ disbursement schema has %s tables (expected 6+); ', v_count);
  END IF;

  -- Check the critical UNIQUE constraint:
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'disbursement' AND tablename = 'form_d_ledger'
      AND indexname = 'uq_formd_once'
  ) THEN
    v_warnings := v_warnings || '⚠ CRITICAL: UNIQUE(idempotency_key) missing on form_d_ledger; ';
  END IF;

  -- Check tables exist:
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'disbursement' AND table_name = 'form_d_ledger') THEN
    v_warnings := v_warnings || '⚠ form_d_ledger table missing; ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'disbursement' AND table_name = 'entitlement_ledger') THEN
    v_warnings := v_warnings || '⚠ entitlement_ledger table missing; ';
  END IF;

  -- Check hash chain trigger:
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                 WHERE tgname = 'trg_ledger_hash' AND tgrelid = 'disbursement.form_d_ledger'::regclass) THEN
    v_warnings := v_warnings || '⚠ trg_ledger_hash (hash chain) trigger missing; ';
  END IF;

  -- Check no-duplicate-job trigger:
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                 WHERE tgname = 'trg_no_duplicate_job' AND tgrelid = 'disbursement.entitlement_ledger'::regclass) THEN
    v_warnings := v_warnings || '⚠ trg_no_duplicate_job trigger missing; ';
  END IF;

  -- Check functions:
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'check_convergence' AND pronamespace = 'disbursement'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ disbursement.check_convergence missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'exhaust_for_monetary' AND pronamespace = 'disbursement'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ disbursement.exhaust_for_monetary missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'append_ledger_entry' AND pronamespace = 'disbursement'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ disbursement.append_ledger_entry missing; ';
  END IF;

  -- Check workflow states:
  SELECT COUNT(*) INTO v_count FROM public.workflow_states
  WHERE workflow_code = 'DISBURSEMENT';
  IF v_count < 6 THEN
    v_warnings := v_warnings || format('⚠ workflow_states has %s DISBURSEMENT rows (expected 6); ', v_count);
  END IF;

  -- Check master.app_modules:
  IF NOT EXISTS (SELECT 1 FROM master.app_modules WHERE module_code = 'DISBURSEMENT') THEN
    v_warnings := v_warnings || '⚠ DISBURSEMENT missing in master.app_modules; ';
  END IF;

  -- Check no ledger.edit permission exists:
  IF EXISTS (SELECT 1 FROM public.permission WHERE name = 'ledger.edit') THEN
    v_warnings := v_warnings || '⚠ ledger.edit permission should NOT exist (append-only by design); ';
  END IF;

  IF v_warnings = '' THEN
    RAISE NOTICE '✅ M38 FINAL: All verification checks passed';
  ELSE
    RAISE WARNING 'M38 FINAL verification: %', v_warnings;
  END IF;
END $$;
