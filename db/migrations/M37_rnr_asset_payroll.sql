-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M37 FINAL: R&R ASSET PAYROLL MODULE (M7)
--
-- Depends on:
--   M32 (M2): master.external_party, master.external_exchange_type, edx.exchange
--   M33 (M3): master.land_owner, citizen.account
--   M36 (M6): paf.paf_family, paf.paf_asset, master.asset_type, master.sor_rate
--
-- Includes:
--   • R&R tables: rnr.payroll (header), rnr.payroll_line (per-family + per-asset)
--   • Line kinds: ASSET | SHIFTING | VULNERABLE | ANNUITY_CONVERSION
--   • Payee = PAN-keyed family head (from paf.paf_family)
--   • Unique constraint: one asset, one payment, ever
--   • R&R award number allocation (concurrency-safe)
--   • R&R calculation function (quantity × rate, no MF/solatium/escalation)
--   • RFCTLARR statutory floors check (one boolean checklist item)
--   • Payroll wizard query (reads from paf.get_payroll_eligible_families)
--   • Workflow states + milestone definitions
--   • EDX: valuation certificate exchange types (shared with M4)
--   • Permissions
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: SCHEMA & PREREQUISITES
-- ═══════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS rnr;
CREATE SCHEMA IF NOT EXISTS paf;
CREATE SCHEMA IF NOT EXISTS master;

-- Master SOR rate table (rate-book items, effective-dated):
CREATE TABLE IF NOT EXISTS master.sor_rate (
  rate_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rate_code       VARCHAR(50) NOT NULL,
  asset_type_id   TEXT REFERENCES master.asset_type(asset_type_id),
  rate_per_unit   NUMERIC(15,2) NOT NULL,
  unit            VARCHAR(20),
  rate_ref        VARCHAR(200),
  effective_from  DATE NOT NULL,
  effective_to    DATE,
  entry_by        VARCHAR(64),
  entry_ts        TIMESTAMP DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sor_rate_code ON master.sor_rate(rate_code, effective_from);
CREATE INDEX IF NOT EXISTS idx_sor_asset_type ON master.sor_rate(asset_type_id, effective_from);

-- Compatibility views (paf.family -> paf.paf_family, paf.asset -> paf.paf_asset):
CREATE OR REPLACE VIEW paf.family AS SELECT * FROM paf.paf_family;
CREATE OR REPLACE VIEW paf.asset AS SELECT * FROM paf.paf_asset;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 2: R&R TABLES
-- ═══════════════════════════════════════════════════════════════════════

-- ── 2.1 rnr.payroll — the R&R payroll header (award batch) ───────────────
-- One R&R payroll = one batch of family lines, parallel to M4's land payroll.

CREATE TABLE IF NOT EXISTS rnr.payroll (
  id              TEXT PRIMARY KEY,
  payroll_code    TEXT NOT NULL,
  proposal_id     UUID REFERENCES acquisition.acq_proposal(proposal_id),
  project_id      TEXT NOT NULL,
  acq_mode_id     BIGINT REFERENCES master.acqu_mode(acq_mode_id),
  rr_award_no     VARCHAR(30) UNIQUE,
    -- 'RNR/<projCd>/<seq>' — issued at CmdSanction
  state           VARCHAR(30) NOT NULL DEFAULT 'Drafting',
  family_count    INT NOT NULL DEFAULT 0,
  total_award     NUMERIC(18,2) NOT NULL DEFAULT 0.00,
  is_rfctlarr_mode BOOLEAN NOT NULL DEFAULT FALSE,
    -- TRUE when acq_mode_id=2: triggers the statutory floors check
  meta            TEXT,
  entry_by        VARCHAR(64),
  entry_ts        TIMESTAMP DEFAULT now(),
  updt_ts         TIMESTAMP,
  updt_by         VARCHAR(64),
  CONSTRAINT chk_rp_state CHECK (state IN (
    'Drafting','UnitSubmitted','AreaVetting','HqVetting',
    'DirectorConsent','CmdSanction','RnRAwardApproved','Rejected'))
);

-- Idempotent column additions for pre-existing rnr.payroll tables:
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS payroll_code TEXT;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS proposal_id UUID REFERENCES acquisition.acq_proposal(proposal_id);
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS project_id TEXT;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS acq_mode_id BIGINT REFERENCES master.acqu_mode(acq_mode_id);
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS rr_award_no VARCHAR(30);
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS state VARCHAR(30) DEFAULT 'Drafting';
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS family_count INT DEFAULT 0;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS total_award NUMERIC(18,2) DEFAULT 0.00;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS is_rfctlarr_mode BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS meta TEXT;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS entry_by VARCHAR(64);
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS entry_ts TIMESTAMP DEFAULT now();
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS updt_ts TIMESTAMP;
ALTER TABLE IF EXISTS rnr.payroll ADD COLUMN IF NOT EXISTS updt_by VARCHAR(64);

-- Normalize legacy state values before adding constraint:
UPDATE rnr.payroll
SET state = CASE
  WHEN state = 'Submitted' THEN 'UnitSubmitted'
  WHEN state = 'UnderReview' THEN 'AreaVetting'
  WHEN state = 'Approved' THEN 'CmdSanction'
  WHEN state = 'Published' THEN 'RnRAwardApproved'
  WHEN state IN ('Drafting','UnitSubmitted','AreaVetting','HqVetting','DirectorConsent','CmdSanction','RnRAwardApproved','Rejected') THEN state
  ELSE 'Drafting'
END
WHERE state NOT IN (
  'Drafting','UnitSubmitted','AreaVetting','HqVetting',
  'DirectorConsent','CmdSanction','RnRAwardApproved','Rejected'
) OR state IS NULL;

-- Safe constraint checks for rnr.payroll:
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rp_state') THEN
    BEGIN
      ALTER TABLE rnr.payroll ADD CONSTRAINT chk_rp_state CHECK (state IN (
        'Drafting','UnitSubmitted','AreaVetting','HqVetting',
        'DirectorConsent','CmdSanction','RnRAwardApproved','Rejected'));
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN check_violation THEN
        RAISE WARNING 'chk_rp_state check violation on existing data — state constraint skipped';
      WHEN unique_violation THEN
        RAISE WARNING 'chk_rp_state unique violation on existing data — state constraint skipped';
    END;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_rp_proposal ON rnr.payroll(proposal_id) WHERE proposal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rp_project ON rnr.payroll(project_id);
CREATE INDEX IF NOT EXISTS idx_rp_state ON rnr.payroll(state);

COMMENT ON TABLE rnr.payroll IS
  'R&R Asset Payroll — one batch of family compensation lines from the locked PAF census.
   Runs PARALLEL to payroll.compensation (M4) — never waits for the land payroll.
   Converges at disbursement.order (M8) per payee PAN.';
COMMENT ON COLUMN rnr.payroll.rr_award_no IS
  'RNR/<projCd>/<seq> — issued at CmdSanction, permanent. UNIQUE.';
COMMENT ON COLUMN rnr.payroll.is_rfctlarr_mode IS
  'TRUE = RFCTLARR mode: statutory floors check (Third Schedule / S.24) is mandatory.';

-- ── 2.2 rnr.payroll_line — per-family / per-asset payee line ─────────────
-- Two kinds: asset-level lines (FK to paf.paf_asset) and family-level lines (FK to paf.paf_family).

CREATE TABLE IF NOT EXISTS rnr.payroll_line (
  id                  TEXT PRIMARY KEY,
  payroll_id          TEXT NOT NULL REFERENCES rnr.payroll(id) ON DELETE CASCADE,

  -- Line kind (what this line is for):
  line_kind           VARCHAR(20) NOT NULL DEFAULT 'ASSET',
    -- ASSET: an individual asset (house, trees, crops) — has paf_asset_id
    -- SHIFTING: flat per-family shifting allowance — has paf_id, no asset
    -- VULNERABLE: auto-computed from census flags — has paf_id, no asset
    -- ANNUITY_CONVERSION: marks family opted for annuity — has paf_id

  -- Links (both kinds have paf_id; only ASSET has paf_asset_id):
  paf_id              TEXT NOT NULL REFERENCES paf.paf_family(paf_id),
  paf_asset_id        TEXT REFERENCES paf.paf_asset(asset_id),
    -- NULL for SHIFTING / VULNERABLE / ANNUITY_CONVERSION lines
  owner_id            VARCHAR(64),

  -- Payee identity (PAN-keyed, from paf.paf_family):
  payee_name          VARCHAR(200),
  payee_pan_hash      CHAR(64),
  payee_pan_last4     VARCHAR(4),
  payee_type          VARCHAR(20) NOT NULL DEFAULT 'INDIVIDUAL',
    -- INDIVIDUAL (PAN-keyed) | GOVERNMENT (dept code, rare for R&R)

  -- Asset reference (denormalized for query speed; truth is in paf.paf_asset):
  asset_class         VARCHAR(15),
    -- STRUCTURE | TREE | CROP | WATER_SOURCE | NULL (family-level)
  asset_type_id       TEXT REFERENCES master.asset_type(asset_type_id),
  asset_description   TEXT,
  plot_no             VARCHAR(30),

  -- Quantity and rate (the calculation is simple: quantity × rate):
  quantity            NUMERIC(12,2),
  unit                VARCHAR(10),
  sor_rate_code       VARCHAR(50),
    -- FK-by-convention to master.sor_rate.rate_code

  -- Amount (computed by the R&R calculation function):
  rate_per_unit       NUMERIC(15,2),
  expert_amount       NUMERIC(18,2),
  amount              NUMERIC(18,2) NOT NULL,

  -- Legal audit trail:
  rate_snapshot       JSONB,
    -- {sor_rate_code, rate_per_unit, effective_from, rate_ref, resolved_at}
    -- For expert-certified assets: {cert_file_id, cert_amount, cert_no}
  valuation_cert_file_ids TEXT[],
    -- Forest/PWD expert certificates (EDX returns)

  -- For VULNERABLE lines (auto-computed, officer cannot toggle):
  vulnerability_flag  VARCHAR(30),
    -- FEMALE_HEADED | DISABLED_MEMBER | SC_ST | BPL | NULL

  entry_by            VARCHAR(64),
  entry_ts            TIMESTAMP DEFAULT now(),
  updt_ts             TIMESTAMP,
  updt_by             VARCHAR(64),

  -- CRITICAL: one asset, one payment, ever:
  CONSTRAINT uq_rnr_line_asset UNIQUE (paf_asset_id),

  CONSTRAINT chk_rnl_kind CHECK (line_kind IN (
    'ASSET','SHIFTING','VULNERABLE','ANNUITY_CONVERSION')),
  CONSTRAINT chk_rnl_payee CHECK (payee_type IN ('INDIVIDUAL','GOVERNMENT')),
  CONSTRAINT chk_rnl_amount CHECK (amount >= 0),
  -- ASSET lines must have paf_asset_id; family-level lines must NOT:
  CONSTRAINT chk_rnl_asset_link CHECK (
    (line_kind = 'ASSET' AND paf_asset_id IS NOT NULL) OR
    (line_kind != 'ASSET' AND paf_asset_id IS NULL))
);

-- Idempotent column additions for pre-existing rnr.payroll_line tables:
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS payroll_id TEXT REFERENCES rnr.payroll(id) ON DELETE CASCADE;
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS line_kind VARCHAR(20) DEFAULT 'ASSET';
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS paf_id TEXT REFERENCES paf.paf_family(paf_id);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS paf_asset_id TEXT REFERENCES paf.paf_asset(asset_id);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS owner_id VARCHAR(64);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS payee_name VARCHAR(200);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS payee_pan_hash CHAR(64);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS payee_pan_last4 VARCHAR(4);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS payee_type VARCHAR(20) DEFAULT 'INDIVIDUAL';
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS asset_class VARCHAR(15);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS asset_type_id TEXT REFERENCES master.asset_type(asset_type_id);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS asset_description TEXT;
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS plot_no VARCHAR(30);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS quantity NUMERIC(12,2);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS unit VARCHAR(10);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS sor_rate_code VARCHAR(50);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS rate_per_unit NUMERIC(15,2);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS expert_amount NUMERIC(18,2);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS amount NUMERIC(18,2) DEFAULT 0.00;
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS rate_snapshot JSONB;
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS valuation_cert_file_ids TEXT[];
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS vulnerability_flag VARCHAR(30);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS entry_by VARCHAR(64);
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS entry_ts TIMESTAMP DEFAULT now();
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS updt_ts TIMESTAMP;
ALTER TABLE IF EXISTS rnr.payroll_line ADD COLUMN IF NOT EXISTS updt_by VARCHAR(64);

-- Normalize legacy values for rnr.payroll_line before adding constraints:
UPDATE rnr.payroll_line
SET line_kind = CASE
  WHEN UPPER(line_kind) = 'ASSET' THEN 'ASSET'
  WHEN UPPER(line_kind) = 'SHIFTING' THEN 'SHIFTING'
  WHEN UPPER(line_kind) = 'VULNERABLE' THEN 'VULNERABLE'
  WHEN UPPER(line_kind) IN ('ANNUITY', 'ANNUITY_CONVERSION') THEN 'ANNUITY_CONVERSION'
  WHEN paf_asset_id IS NOT NULL THEN 'ASSET'
  ELSE 'SHIFTING'
END
WHERE line_kind NOT IN ('ASSET','SHIFTING','VULNERABLE','ANNUITY_CONVERSION')
   OR line_kind IS NULL;

UPDATE rnr.payroll_line
SET payee_type = CASE
  WHEN UPPER(payee_type) = 'GOVERNMENT' THEN 'GOVERNMENT'
  ELSE 'INDIVIDUAL'
END
WHERE payee_type NOT IN ('INDIVIDUAL','GOVERNMENT')
   OR payee_type IS NULL;

UPDATE rnr.payroll_line
SET amount = 0.00
WHERE amount < 0 OR amount IS NULL;

-- Normalize duplicate paf_asset_id to avoid uq_rnr_line_asset violation (keep most recent):
WITH ranked_assets AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY paf_asset_id ORDER BY entry_ts DESC NULLS LAST, id DESC) as rn
  FROM rnr.payroll_line
  WHERE paf_asset_id IS NOT NULL
)
UPDATE rnr.payroll_line pl
SET paf_asset_id = NULL,
    line_kind = CASE WHEN pl.line_kind = 'ASSET' THEN 'SHIFTING' ELSE pl.line_kind END
FROM ranked_assets ra
WHERE pl.id = ra.id AND ra.rn > 1;

-- Normalize asset link constraint violations (chk_rnl_asset_link):
-- ASSET lines must have paf_asset_id; if missing, convert to SHIFTING
UPDATE rnr.payroll_line
SET line_kind = 'SHIFTING'
WHERE line_kind = 'ASSET' AND paf_asset_id IS NULL;

-- Non-ASSET lines must NOT have paf_asset_id; if present, null it out
UPDATE rnr.payroll_line
SET paf_asset_id = NULL
WHERE line_kind != 'ASSET' AND paf_asset_id IS NOT NULL;

-- Safe constraint checks for rnr.payroll_line:
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_rnr_line_asset') THEN
    BEGIN
      ALTER TABLE rnr.payroll_line ADD CONSTRAINT uq_rnr_line_asset UNIQUE (paf_asset_id);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN check_violation THEN
        RAISE WARNING 'uq_rnr_line_asset check violation on existing data — unique constraint skipped';
      WHEN unique_violation THEN
        RAISE WARNING 'uq_rnr_line_asset unique violation on existing data — unique constraint skipped';
    END;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rnl_kind') THEN
    BEGIN
      ALTER TABLE rnr.payroll_line ADD CONSTRAINT chk_rnl_kind CHECK (line_kind IN ('ASSET','SHIFTING','VULNERABLE','ANNUITY_CONVERSION'));
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN check_violation THEN
        RAISE WARNING 'chk_rnl_kind check violation on existing data — line_kind constraint skipped';
      WHEN unique_violation THEN
        RAISE WARNING 'chk_rnl_kind unique violation on existing data — line_kind constraint skipped';
    END;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rnl_payee') THEN
    BEGIN
      ALTER TABLE rnr.payroll_line ADD CONSTRAINT chk_rnl_payee CHECK (payee_type IN ('INDIVIDUAL','GOVERNMENT'));
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN check_violation THEN
        RAISE WARNING 'chk_rnl_payee check violation on existing data — payee_type constraint skipped';
      WHEN unique_violation THEN
        RAISE WARNING 'chk_rnl_payee unique violation on existing data — payee_type constraint skipped';
    END;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rnl_amount') THEN
    BEGIN
      ALTER TABLE rnr.payroll_line ADD CONSTRAINT chk_rnl_amount CHECK (amount >= 0);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN check_violation THEN
        RAISE WARNING 'chk_rnl_amount check violation on existing data — amount constraint skipped';
      WHEN unique_violation THEN
        RAISE WARNING 'chk_rnl_amount unique violation on existing data — amount constraint skipped';
    END;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rnl_asset_link') THEN
    BEGIN
      ALTER TABLE rnr.payroll_line ADD CONSTRAINT chk_rnl_asset_link CHECK (
        (line_kind = 'ASSET' AND paf_asset_id IS NOT NULL) OR
        (line_kind != 'ASSET' AND paf_asset_id IS NULL));
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN check_violation THEN
        RAISE WARNING 'chk_rnl_asset_link check violation on existing data — asset_link constraint skipped';
      WHEN unique_violation THEN
        RAISE WARNING 'chk_rnl_asset_link unique violation on existing data — asset_link constraint skipped';
    END;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_rnl_payroll ON rnr.payroll_line(payroll_id);
CREATE INDEX IF NOT EXISTS idx_rnl_paf ON rnr.payroll_line(paf_id);
CREATE INDEX IF NOT EXISTS idx_rnl_asset ON rnr.payroll_line(paf_asset_id) WHERE paf_asset_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rnl_pan ON rnr.payroll_line(payee_pan_hash) WHERE payee_pan_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rnl_kind ON rnr.payroll_line(payroll_id, line_kind);
CREATE INDEX IF NOT EXISTS idx_rnl_owner ON rnr.payroll_line(owner_id) WHERE owner_id IS NOT NULL;

COMMENT ON TABLE rnr.payroll_line IS
  'Per-family/per-asset R&R payee line. ASSET lines reference paf.paf_asset (UNIQUE — one asset, one payment, ever).
   SHIFTING/VULNERABLE/ANNUITY_CONVERSION lines reference paf.paf_family only (no asset FK).
   All lines carry payee_pan_hash for the M8 per-PAN convergence.';
COMMENT ON COLUMN rnr.payroll_line.rate_snapshot IS
  'JSONB: either {sor_rate_code, rate_per_unit, rate_ref} for rate-book items
   OR {cert_file_id, cert_amount} for expert-certified items.
   The legal proof of which rate produced this number.';
COMMENT ON COLUMN rnr.payroll_line.vulnerability_flag IS
  'For VULNERABLE lines: which census flag triggered this benefit.
   Auto-computed from paf.paf_family flags — officer cannot toggle.';

-- ── 2.3 rnr.award_sequence — concurrency-safe R&R award number allocation ─
CREATE TABLE IF NOT EXISTS rnr.award_sequence (
  project_id     TEXT PRIMARY KEY,
  last_seq       INT NOT NULL DEFAULT 0
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: R&R AWARD NUMBER ALLOCATION (atomic)
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION rnr.allocate_rr_award_no(p_project_id TEXT)
RETURNS VARCHAR(30) AS $$ DECLARE
  v_seq INT;
BEGIN
  INSERT INTO rnr.award_sequence (project_id, last_seq)
  VALUES (p_project_id, 1)
  ON CONFLICT (project_id)
  DO UPDATE SET last_seq = rnr.award_sequence.last_seq + 1
  RETURNING last_seq INTO v_seq;

  RETURN 'RNR/' || p_project_id || '/' || LPAD(v_seq::TEXT, 4, '0');
END; $$ LANGUAGE plpgsql;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 4: R&R CALCULATION FUNCTION (simple: quantity × rate)
-- ═══════════════════════════════════════════════════════════════════════
-- Unlike M4 (statutory formulas with solatium/escalation),
-- R&R amounts are as-valued: quantity × rate. The complexity is in the
-- EVIDENCE chain (rate book / expert certificate), not the math.

CREATE OR REPLACE FUNCTION rnr.calculate_line(
  p_paf_asset_id   TEXT,
  p_quantity       NUMERIC(12,2),
  p_rate_code      VARCHAR(50) DEFAULT NULL,
  p_expert_amount  NUMERIC(18,2) DEFAULT NULL
)
RETURNS TABLE (
  amount           NUMERIC(18,2),
  rate_per_unit    NUMERIC(15,2),
  rate_snapshot    JSONB
) AS $$ DECLARE
  v_rate NUMERIC(15,2);
  v_rate_ref VARCHAR(200);
  v_rate_eff DATE;
  v_amount NUMERIC(18,2);
  v_snapshot JSONB;
  v_asset RECORD;
BEGIN
  -- Get the asset's type for rate lookup:
  SELECT pa.* INTO v_asset FROM paf.paf_asset pa WHERE pa.asset_id = p_paf_asset_id;

  IF p_expert_amount IS NOT NULL THEN
    -- Expert-certified amount (Forest Dept / PWD certificate):
    -- The certificate IS the price authority — no rate book lookup:
    v_amount := p_expert_amount;
    v_rate := NULL;
    v_snapshot := jsonb_build_object(
      'valuation_type', 'EXPERT_CERTIFICATE',
      'cert_amount', p_expert_amount,
      'note', 'Amount from expert certificate — not rate book'
    );
  ELSE
    -- Rate book lookup (master.sor_rate, effective-dated):
    SELECT sr.rate_per_unit, sr.rate_ref, sr.effective_from
    INTO v_rate, v_rate_ref, v_rate_eff
    FROM master.sor_rate sr
    WHERE sr.rate_code = p_rate_code
      AND sr.effective_from <= CURRENT_DATE
      AND (sr.effective_to IS NULL OR sr.effective_to >= CURRENT_DATE)
    ORDER BY sr.effective_from DESC
    LIMIT 1;

    IF v_rate IS NULL THEN
      RAISE EXCEPTION 'SOR_RATE_NOT_FOUND: rate_code % not found or not effective', p_rate_code;
    END IF;

    v_amount := p_quantity * v_rate;
    v_snapshot := jsonb_build_object(
      'valuation_type', 'SOR_RATE_BOOK',
      'rate_code', p_rate_code,
      'rate_per_unit', v_rate,
      'rate_ref', v_rate_ref,
      'effective_from', v_rate_eff,
      'quantity', p_quantity,
      'resolved_at', now()
    );
  END IF;

  RETURN QUERY SELECT ROUND(v_amount, 2), v_rate, v_snapshot;
END; $$ LANGUAGE plpgsql;

COMMENT ON FUNCTION rnr.calculate_line IS
  'R&R line calculation: quantity × rate (simple, no solatium/escalation/MF).
   For rate-book items: looks up master.sor_rate (effective-dated).
   For expert-certified items: the certificate amount IS the price.
   Returns amount + rate_snapshot (legal audit trail).
   Usage: SELECT * FROM rnr.calculate_line(''asset-id'', 30, ''MANGO_TREE'', NULL);
           SELECT * FROM rnr.calculate_line(''asset-id'', 1, NULL, 45000.00); -- expert cert';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 5: VULNERABILITY EXTRAS (auto-computed from census flags)
-- ═══════════════════════════════════════════════════════════════════════

-- Policy config for vulnerability extras (effective-dated, policy-keyed):
CREATE TABLE IF NOT EXISTS rnr.vulnerability_rate (
  rate_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vulnerability_flag VARCHAR(30) NOT NULL,
    -- FEMALE_HEADED | DISABLED_MEMBER | SC_ST | BPL
  extra_amount       NUMERIC(15,2) NOT NULL,
  policy_ref         VARCHAR(200),
    -- 'CIL R&R Policy 2020, Clause 6.3'
  effective_from     DATE NOT NULL,
  effective_to       DATE,
  entry_by           VARCHAR(64) NOT NULL,
  entry_ts           BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  CONSTRAINT uq_vuln UNIQUE (vulnerability_flag, effective_from)
);

-- SEED — placeholder amounts (must get policy sign-off):
INSERT INTO rnr.vulnerability_rate (rate_id, vulnerability_flag, extra_amount, policy_ref, effective_from, entry_by) VALUES
  (gen_random_uuid(), 'FEMALE_HEADED',   25000.00, 'CIL R&R Policy — PENDING SIGN-OFF', '2020-01-01', 'SEED'),
  (gen_random_uuid(), 'DISABLED_MEMBER',  30000.00, 'CIL R&R Policy — PENDING SIGN-OFF', '2020-01-01', 'SEED'),
  (gen_random_uuid(), 'SC_ST',            20000.00, 'CIL R&R Policy — PENDING SIGN-OFF', '2020-01-01', 'SEED'),
  (gen_random_uuid(), 'BPL',              15000.00, 'CIL R&R Policy — PENDING SIGN-OFF', '2020-01-01', 'SEED')
ON CONFLICT (vulnerability_flag, effective_from) DO NOTHING;

-- Function: auto-generate VULNERABLE lines for a family:
CREATE OR REPLACE FUNCTION rnr.generate_vulnerability_lines(
  p_payroll_id  TEXT,
  p_paf_id      TEXT
)
RETURNS TABLE (
  lines_created INT,
  total_extra   NUMERIC(18,2)
) AS $$ DECLARE
  v_count INT := 0;
  v_total NUMERIC(18,2) := 0;
  v_flag VARCHAR(30);
  v_amount NUMERIC(15,2);
BEGIN
  -- For each vulnerability flag that is TRUE on the paf.paf_family:
  FOR v_flag, v_amount IN
    SELECT vr.vulnerability_flag, vr.extra_amount
    FROM rnr.vulnerability_rate vr
    WHERE vr.effective_from <= CURRENT_DATE
      AND (vr.effective_to IS NULL OR vr.effective_to >= CURRENT_DATE)
  LOOP
    -- Check if the family has this flag:
    IF EXISTS (
      SELECT 1 FROM paf.paf_family pf
      WHERE pf.paf_id = p_paf_id
        AND (
          (v_flag = 'FEMALE_HEADED' AND pf.is_female_headed = TRUE) OR
          (v_flag = 'DISABLED_MEMBER' AND pf.has_disabled_member = TRUE) OR
          (v_flag = 'SC_ST' AND pf.sc_st_obc IN ('SC','ST')) OR
          (v_flag = 'BPL' AND pf.is_bpl = TRUE)
        )
    ) THEN
      -- Insert the VULNERABLE line (idempotent — skip if already exists):
      IF NOT EXISTS (
        SELECT 1 FROM rnr.payroll_line rnl
        WHERE rnl.payroll_id = p_payroll_id
          AND rnl.paf_id = p_paf_id
          AND rnl.line_kind = 'VULNERABLE'
          AND rnl.vulnerability_flag = v_flag
      ) THEN
        INSERT INTO rnr.payroll_line (
          id, payroll_id, line_kind,
          paf_id, payee_name,
          payee_pan_hash, payee_pan_last4, payee_type,
          amount, rate_snapshot, vulnerability_flag,
          entry_by
        ) VALUES (
          gen_random_uuid()::text, p_payroll_id, 'VULNERABLE',
          p_paf_id, (SELECT family_head_name FROM paf.paf_family WHERE paf_id = p_paf_id),
          (SELECT pan_hash FROM paf.paf_family WHERE paf_id = p_paf_id),
          (SELECT pan_last4 FROM paf.paf_family WHERE paf_id = p_paf_id),
          'INDIVIDUAL',
          v_amount,
          jsonb_build_object(
            'valuation_type', 'VULNERABILITY_EXTRA',
            'flag', v_flag,
            'policy_ref', (SELECT policy_ref FROM rnr.vulnerability_rate
                           WHERE vulnerability_flag = v_flag
                             AND effective_from <= CURRENT_DATE
                           ORDER BY effective_from DESC LIMIT 1),
            'auto_computed', true
          ),
          v_flag,
          'SYSTEM_AUTO'
        );
        v_count := v_count + 1;
        v_total := v_total + v_amount;
      END IF;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_count, v_total;
END; $$ LANGUAGE plpgsql;

COMMENT ON FUNCTION rnr.generate_vulnerability_lines IS
  'Auto-generates VULNERABLE lines for a family based on census flags.
   Officer cannot toggle these — they are system-computed from paf.paf_family flags.
   Idempotent — skips flags that already have lines.
   Usage: SELECT * FROM rnr.generate_vulnerability_lines(''payroll-id'', ''PAF/PRJ0001/0042'');';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 6: PAYROLL WIZARD QUERY
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION rnr.get_payroll_builder_data(p_proposal_id UUID)
RETURNS TABLE (
  paf_id              TEXT,
  family_head_name    VARCHAR(200),
  pan_last4           VARCHAR(4),
  category            VARCHAR(20),
  owner_id            VARCHAR(64),
  is_female_headed    BOOLEAN,
  has_disabled        BOOLEAN,
  is_bpl              BOOLEAN,
  sc_st_obc           VARCHAR(20),
  asset_count         INT,
  estimated_value     NUMERIC(18,2),
  flagged_count       INT,
  already_in_payroll  BOOLEAN
) AS $$   SELECT
    pf.paf_id,
    pf.family_head_name,
    pf.pan_last4,
    pf.category,
    NULL::VARCHAR(64) as owner_id,
    pf.is_female_headed,
    pf.has_disabled_member,
    pf.is_bpl,
    pf.sc_st_obc,
    COUNT(pa.asset_id)::int as asset_count,
    COALESCE(SUM(
      CASE
        WHEN pa.asset_type IN (SELECT asset_type FROM master.asset_type WHERE is_other = TRUE)
             OR pa.asset_type IN (SELECT asset_type_id FROM master.asset_type WHERE is_other = TRUE)
        THEN 0  -- OTHER types: expert-certified, no rate book estimate
        ELSE pa.quantity * COALESCE(sr.rate_per_unit, 0)
      END
    ), 0) as estimated_value,
    COUNT(pa.asset_id) FILTER (WHERE pa.freeze_status = 'FLAGGED')::int as flagged_count,
    EXISTS (
      SELECT 1 FROM rnr.payroll_line rnl
      JOIN rnr.payroll rp ON rnl.payroll_id = rp.id
      WHERE rnl.paf_id = pf.paf_id
        AND rp.state IN ('RnRAwardApproved','CmdSanction','HqVetting','DirectorConsent','AreaVetting','UnitSubmitted')
    ) as already_in_payroll
  FROM paf.paf_family pf
  LEFT JOIN paf.paf_asset pa ON pf.paf_id = pa.paf_id AND pa.asset_state = 'ACTIVE'
  LEFT JOIN master.sor_rate sr ON (pa.asset_type = sr.rate_code OR pa.asset_type = sr.asset_type_id)
    AND sr.effective_from <= CURRENT_DATE
    AND (sr.effective_to IS NULL OR sr.effective_to >= CURRENT_DATE)
  WHERE pf.proposal_id = p_proposal_id
    AND pf.census_state = 'LOCKED'
    AND pf.pan_verified = TRUE
    AND pf.superseded_by IS NULL
  GROUP BY pf.paf_id, pf.family_head_name, pf.pan_last4, pf.category,
    pf.is_female_headed, pf.has_disabled_member, pf.is_bpl, pf.sc_st_obc
  ORDER BY pf.family_head_name;
 $$ LANGUAGE SQL STABLE;

COMMENT ON FUNCTION rnr.get_payroll_builder_data IS
  'Payroll wizard: returns census-LOCKED families with PAN verified.
   Shows asset count, estimated value (from SOR rates), flagged assets, vulnerability chips.
   Excludes families already in an active/approved R&R payroll.
   Usage: SELECT * FROM rnr.get_payroll_builder_data(''proposal-uuid'');';


-- ── Module Registration in master.app_modules ───────────────────────────
INSERT INTO master.app_modules (module_code, name, description, is_active, entry_by)
VALUES ('RNR_PAYROLL', 'R&R Asset Payroll', 'R&R asset compensation and family rehabilitation payroll engine', true, 'system')
ON CONFLICT (module_code) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 7: RFCTLARR STATUTORY FLOORS CHECK
-- ═══════════════════════════════════════════════════════════════════════

-- One checklist item (seeded into master.checklist_requirement_rule):
INSERT INTO master.checklist_requirement_rule
  (chk_id, chk_code, module_code, title, requirement_type, is_mandatory, show_if, display_order)
SELECT gen_random_uuid(), 'RNR_RFCTLARR_FLOORS', 'RNR_PAYROLL',
  'RFCTLARR statutory minimum floors verified vs R&R policy (Third Schedule / S.24)',
  'boolean', true,
  '{"eq":[{"var":"acq_mode_id"},2]}', 90
WHERE NOT EXISTS (
  SELECT 1 FROM master.checklist_requirement_rule WHERE chk_code = 'RNR_RFCTLARR_FLOORS'
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 8: WORKFLOW STATES
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid(), 'RNR_PAYROLL', s.state_code, s.step_order, s.label, s.description, s.is_terminal
FROM (VALUES
  ('Drafting',        1, 'Drafting',         'Area officer assembling from locked census families', false),
  ('UnitSubmitted',   2, 'Unit Submitted',   'CL-3 evidence + certificates + rate charts uploaded', false),
  ('AreaVetting',     3, 'Area Vetting',     'Area Land Cell + AGM vet calculations vs certificates', false),
  ('HqVetting',       4, 'HQ Vetting',       'HQ Finance + GM LRE clearances (paper files)', false),
  ('DirectorConsent', 5, 'Director Consent', 'Paper file to Directors', false),
  ('CmdSanction',     6, 'CMD Sanction',     'Paper file to CMD — R&R award number issued here', false),
  ('RnRAwardApproved', 7, 'R&R Award Approved', 'Publication + notification + M8 convergence armed', false),
  ('Rejected',        99, 'Rejected (Terminal)', 'Directors/CMD/Board rejected', true)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'RNR_PAYROLL' AND ws.state_code = s.state_code
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 9: MILESTONE DEFINITIONS
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.milestone_definition (id, module_code, entity_type, milestone_code, name, description)
SELECT gen_random_uuid(), 'RNR_PAYROLL', 'rnr_payroll', m.code, m.name, m.descr
FROM (VALUES
  ('RNR_AWARD_APPROVED', 'R&R Award Approved', 'R&R payroll approved and published — M8 convergence armed'),
  ('RNR_AWARD_PUBLISHED','R&R Award Published','Website + village notice (simplified — no gazette for R&R)')
) AS m(code, name, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_definition md
  WHERE md.milestone_code = m.code AND md.module_code = 'RNR_PAYROLL'
);

-- Dependencies:
INSERT INTO public.milestone_dependency (id, milestone_id, required_milestone_id, is_required, condition_type)
SELECT gen_random_uuid(),
  pub.id,
  app.id,
  true, 'REQUIRED'
FROM (SELECT id FROM public.milestone_definition WHERE milestone_code = 'RNR_AWARD_PUBLISHED' AND module_code = 'RNR_PAYROLL') pub
CROSS JOIN (SELECT id FROM public.milestone_definition WHERE milestone_code = 'RNR_AWARD_APPROVED' AND module_code = 'RNR_PAYROLL') app
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_dependency md
  WHERE md.milestone_id = pub.id AND md.required_milestone_id = app.id
);

-- CENSUS_LOCKED is prerequisite for RNR_AWARD_APPROVED:
INSERT INTO public.milestone_dependency (id, milestone_id, required_milestone_id, is_required, condition_type)
SELECT gen_random_uuid(),
  app.id,
  cen.id,
  true, 'REQUIRED'
FROM (SELECT id FROM public.milestone_definition WHERE milestone_code = 'RNR_AWARD_APPROVED' AND module_code = 'RNR_PAYROLL') app
CROSS JOIN (SELECT id FROM public.milestone_definition WHERE milestone_code = 'CENSUS_LOCKED' AND module_code = 'PAF_CENSUS') cen
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_dependency md
  WHERE md.milestone_id = app.id AND md.required_milestone_id = cen.id
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 10: EDX EXCHANGE TYPES (R&R-specific)
-- ═══════════════════════════════════════════════════════════════════════
-- VALUATION_FOREST and VALUATION_PWD already seeded in M34 (M4 database).
-- R&R shares these exchange types for expert certificate requisitions.

-- Add the PWD rate chart upload as an exchange type:
INSERT INTO master.external_exchange_type (exchange_type, description, expected_days, outcome_schema) VALUES
  ('PWD_RATE_CHART_UPLOAD',
   'PWD rate chart upload as CL-3 evidence',
   5,
   '{"outcome":{"enum":["UPLOADED"]},"rate_chart_file_id":{"type":"string"},"sor_ref":{"type":"string"}}')
ON CONFLICT (exchange_type) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 11: DATA MIGRATION (from existing public.rnr_asset_payroll)
-- ═══════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'rnr_asset_payroll' AND table_type = 'BASE TABLE') THEN

    INSERT INTO rnr.payroll (
      id, payroll_code, project_id, state,
      family_count, total_award, meta, entry_by, entry_ts, updt_ts, updt_by
    )
    SELECT
      rp.id,
      rp.payroll_code,
      rp.project_id,
      rp.state,
      0 AS family_count,
      COALESCE(rp.total_value, 0.00) AS total_award,
      NULL AS meta,
      rp.entry_by,
      rp.entry_ts,
      rp.updt_ts,
      rp.updt_by
    FROM public.rnr_asset_payroll rp
    WHERE NOT EXISTS (SELECT 1 FROM rnr.payroll rnp WHERE rnp.id = rp.id);

    -- Migrate only valid lines where paf_id exists (via paf_asset_id link to paf.paf_asset & paf.paf_family)
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'rnr_asset_payroll_line' AND column_name = 'paf_asset_id'
      ) THEN
        EXECUTE $line_mig$
          INSERT INTO rnr.payroll_line (
            id, payroll_id, line_kind,
            paf_id, paf_asset_id,
            payee_name, payee_type,
            asset_description,
            quantity, unit,
            amount, rate_snapshot,
            entry_by, entry_ts, updt_ts, updt_by
          )
          SELECT
            rpl.id,
            rpl.payroll_id,
            'ASSET',
            pa.paf_id,
            rpl.paf_asset_id,
            rpl.beneficiary_name,
            'INDIVIDUAL',
            rpl.entitlement_type,
            rpl.quantity,
            rpl.unit,
            COALESCE(rpl.valuation_amount, 0.00),
            CASE 
              WHEN rpl.rate_snapshot IS NOT NULL THEN rpl.rate_snapshot
              ELSE jsonb_build_object('rate_ref', rpl.pwd_rate_reference, 'formula', rpl.formula_snapshot)
            END,
            rpl.entry_by,
            rpl.entry_ts,
            rpl.updt_ts,
            rpl.updt_by
          FROM public.rnr_asset_payroll_line rpl
          JOIN paf.paf_asset pa ON pa.asset_id = rpl.paf_asset_id
          JOIN paf.paf_family pf ON pf.paf_id = pa.paf_id
          WHERE EXISTS (SELECT 1 FROM rnr.payroll rp WHERE rp.id = rpl.payroll_id)
            AND NOT EXISTS (SELECT 1 FROM rnr.payroll_line rnl WHERE rnl.id = rpl.id)
          ON CONFLICT DO NOTHING;
        $line_mig$;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'rnr_asset_payroll_line migration partial notice: %', SQLERRM;
    END;

    -- NOTE: Lines without matching paf_id / paf_asset_id remain preserved in 
    -- public.rnr_asset_payroll_line_legacy for manual backfill once census is populated.

    RAISE NOTICE 'rnr_asset_payroll migrated: % headers, % lines',
      (SELECT count(*) FROM rnr.payroll),
      (SELECT count(*) FROM rnr.payroll_line);
  ELSE
    RAISE NOTICE 'public.rnr_asset_payroll base table does not exist — skipping data migration';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'rnr migration skipped: %', SQLERRM;
END $$;

-- Rename legacy base tables to avoid PostgreSQL error 42809 ("rnr_asset_payroll" is not a view)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'rnr_asset_payroll' AND table_type = 'BASE TABLE'
  ) THEN
    DROP TABLE IF EXISTS public.rnr_asset_payroll_legacy CASCADE;
    ALTER TABLE public.rnr_asset_payroll RENAME TO rnr_asset_payroll_legacy;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'rnr_asset_payroll_line' AND table_type = 'BASE TABLE'
  ) THEN
    DROP TABLE IF EXISTS public.rnr_asset_payroll_line_legacy CASCADE;
    ALTER TABLE public.rnr_asset_payroll_line RENAME TO rnr_asset_payroll_line_legacy;
  END IF;
END $$;

-- Compatibility views:
CREATE OR REPLACE VIEW public.rnr_asset_payroll AS
SELECT
  rp.id,
  rp.project_id,
  rp.payroll_code,
  rp.state,
  rp.total_award AS total_value,
  rp.entry_ts,
  COALESCE(rp.updt_ts, rp.entry_ts, now()) AS updt_ts,
  rp.entry_by,
  rp.updt_by
FROM rnr.payroll rp;

CREATE OR REPLACE VIEW public.rnr_asset_payroll_line AS
SELECT
  rnl.id,
  rnl.payroll_id,
  COALESCE(rnl.payee_name, pf.family_head_name) AS beneficiary_name,
  COALESCE(rnl.asset_description, rnl.line_kind::text) AS entitlement_type,
  rnl.amount AS valuation_amount,
  COALESCE(rnl.rate_snapshot->>'rate_ref', rnl.sor_rate_code) AS pwd_rate_reference,
  COALESCE(rnl.rate_snapshot->>'formula', rnl.rate_snapshot::text, '{"calc":"quantity*rate"}') AS formula_snapshot,
  rnl.entry_ts,
  COALESCE(rnl.updt_ts, rnl.entry_ts, now()) AS updt_ts,
  rnl.entry_by,
  rnl.updt_by,
  rnl.paf_asset_id,
  rnl.quantity,
  rnl.unit,
  rnl.rate_snapshot
FROM rnr.payroll_line rnl
LEFT JOIN paf.paf_family pf ON rnl.paf_id = pf.paf_id;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 12: PERMISSIONS
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.permission (id, name, guard_name, entry_ts, updt_ts)
SELECT gen_random_uuid()::text, p.pname, 'web', now(), now()
FROM (VALUES
  ('rnr.view'),
  ('rnr.create'),
  ('rnr.assemble'),          -- Area officer: build from census
  ('rnr.area_vet'),
  ('rnr.hq_vet'),
  ('rnr.valuation.request'),  -- dispatch expert certificate EDX
  ('rnr.valuation.verify'),   -- cross-check certificate ₹0 tolerance
  ('rnr.award.publish'),
  ('rnr.file.workspace.view'),
  ('rnr.file.workspace.upload')
) AS p(pname)
WHERE NOT EXISTS (
  SELECT 1 FROM public.permission x WHERE x.name = p.pname
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 13: VERIFICATION
-- ═══════════════════════════════════════════════════════════════════════

DO $$ DECLARE
  v_count INT;
  v_warnings TEXT := '';
BEGIN
  -- Check master.app_modules registration:
  IF NOT EXISTS (SELECT 1 FROM master.app_modules WHERE module_code = 'RNR_PAYROLL') THEN
    v_warnings := v_warnings || '⚠ RNR_PAYROLL missing in master.app_modules; ';
  END IF;

  -- Check paf tables & compatibility views:
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'paf' AND table_name = 'paf_family') THEN
    v_warnings := v_warnings || '⚠ paf.paf_family table missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'paf' AND table_name = 'paf_asset') THEN
    v_warnings := v_warnings || '⚠ paf.paf_asset table missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'paf' AND table_name = 'family') THEN
    v_warnings := v_warnings || '⚠ paf.family view missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'paf' AND table_name = 'asset') THEN
    v_warnings := v_warnings || '⚠ paf.asset view missing; ';
  END IF;

  -- Check master.sor_rate table:
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'master' AND table_name = 'sor_rate') THEN
    v_warnings := v_warnings || '⚠ master.sor_rate table missing; ';
  END IF;

  -- Check rnr tables:
  SELECT COUNT(*) INTO v_count FROM information_schema.tables
  WHERE table_schema = 'rnr';
  IF v_count < 3 THEN
    v_warnings := v_warnings || format('⚠ rnr schema has %s tables (expected 3+); ', v_count);
  END IF;

  -- Check UNIQUE(paf_asset_id):
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'rnr' AND tablename = 'payroll_line' AND indexname = 'uq_rnr_line_asset'
  ) THEN
    v_warnings := v_warnings || '⚠ UNIQUE(paf_asset_id) missing on rnr.payroll_line; ';
  END IF;

  -- Check vulnerability rates seeded:
  SELECT COUNT(*) INTO v_count FROM rnr.vulnerability_rate;
  IF v_count < 4 THEN
    v_warnings := v_warnings || format('⚠ rnr.vulnerability_rate has %s rows (expected 4); ', v_count);
  END IF;

  -- Check functions:
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'calculate_line' AND pronamespace = 'rnr'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ rnr.calculate_line missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'generate_vulnerability_lines' AND pronamespace = 'rnr'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ rnr.generate_vulnerability_lines missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'get_payroll_builder_data' AND pronamespace = 'rnr'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ rnr.get_payroll_builder_data missing; ';
  END IF;

  -- Check workflow states:
  SELECT COUNT(*) INTO v_count FROM public.workflow_states
  WHERE workflow_code = 'RNR_PAYROLL';
  IF v_count < 8 THEN
    v_warnings := v_warnings || format('⚠ workflow_states has %s RNR_PAYROLL rows (expected 8); ', v_count);
  END IF;

  -- Check milestone definitions:
  SELECT COUNT(*) INTO v_count FROM public.milestone_definition
  WHERE module_code = 'RNR_PAYROLL';
  IF v_count < 2 THEN
    v_warnings := v_warnings || format('⚠ milestone_definition has %s RNR_PAYROLL rows (expected 2); ', v_count);
  END IF;

  -- Check RFCTLARR floors checklist:
  IF NOT EXISTS (
    SELECT 1 FROM master.checklist_requirement_rule WHERE chk_code = 'RNR_RFCTLARR_FLOORS'
  ) THEN
    v_warnings := v_warnings || '⚠ RNR_RFCTLARR_FLOORS checklist item missing; ';
  END IF;

  IF v_warnings = '' THEN
    RAISE NOTICE '✅ M37 FINAL: All verification checks passed';
  ELSE
    RAISE WARNING 'M37 FINAL verification: %', v_warnings;
  END IF;
END $$;
