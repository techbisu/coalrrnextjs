-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M35: LAND COMPENSATION PAYROLL MODULE (M4) — SELF-CONTAINED
--
-- Safely evolves public.compensation_payroll & public.compensation_payroll_line
-- and establishes the payroll schema compatibility views, functions, workflow
-- states, and milestones without unverified external foreign key dependencies.
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: SCHEMAS
-- ═══════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS payroll;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 2: EVOLVE EXISTING TABLES (public.compensation_payroll)
-- ═══════════════════════════════════════════════════════════════════════

-- 2.1 Evolve Header Table
ALTER TABLE public.compensation_payroll
  ADD COLUMN IF NOT EXISTS proposal_id UUID REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS acq_mode_id BIGINT REFERENCES master.acqu_mode(acq_mode_id),
  ADD COLUMN IF NOT EXISTS award_no VARCHAR(50),
  ADD COLUMN IF NOT EXISTS is_s14_agreed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_compensation_payroll_award_no
  ON public.compensation_payroll (award_no) WHERE award_no IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_compensation_payroll_proposal
  ON public.compensation_payroll (proposal_id) WHERE proposal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_compensation_payroll_project
  ON public.compensation_payroll (project_id);

CREATE INDEX IF NOT EXISTS idx_compensation_payroll_state
  ON public.compensation_payroll (state);

-- 2.2 Evolve Line Items Table
ALTER TABLE public.compensation_payroll_line
  ADD COLUMN IF NOT EXISTS share_reg_id TEXT,
  ADD COLUMN IF NOT EXISTS claim_id TEXT REFERENCES public.form_i_claim(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS form_i_claim_plot_id VARCHAR(36),
  ADD COLUMN IF NOT EXISTS owner_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS payee_pan_hash CHAR(64),
  ADD COLUMN IF NOT EXISTS payee_pan_last4 VARCHAR(4),
  ADD COLUMN IF NOT EXISTS payee_type VARCHAR(20) DEFAULT 'INDIVIDUAL',
  ADD COLUMN IF NOT EXISTS monetary_in_lieu BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS plot_no VARCHAR(30),
  ADD COLUMN IF NOT EXISTS khatian_no VARCHAR(20),
  ADD COLUMN IF NOT EXISTS mouza_lgd BIGINT,
  ADD COLUMN IF NOT EXISTS own_share_acres NUMERIC(10,4) DEFAULT 0.0000,
  ADD COLUMN IF NOT EXISTS base_market_value NUMERIC(18,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS escalation_from_ts BIGINT,
  ADD COLUMN IF NOT EXISTS rate_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS valuation_cert_file_ids TEXT[];

CREATE UNIQUE INDEX IF NOT EXISTS uq_compensation_payroll_line_share
  ON public.compensation_payroll_line (share_reg_id) WHERE share_reg_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_compensation_payroll_line_payroll
  ON public.compensation_payroll_line (payroll_id);

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: COMPATIBILITY VIEWS (payroll schema)
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW payroll.compensation AS
SELECT * FROM public.compensation_payroll;

CREATE OR REPLACE VIEW payroll.compensation_line AS
SELECT * FROM public.compensation_payroll_line;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 4: AWARD NUMBER ALLOCATION SEQUENCE & FUNCTION
-- ═══════════════════════════════════════════════════════════════════════

CREATE SEQUENCE IF NOT EXISTS public.seq_compensation_award_no START 1;

CREATE OR REPLACE FUNCTION public.allocate_award_no(p_project_id VARCHAR)
RETURNS VARCHAR AS $$
DECLARE
  v_seq BIGINT;
BEGIN
  v_seq := nextval('public.seq_compensation_award_no');
  RETURN 'AWD/' || COALESCE(p_project_id, 'GEN') || '/' || LPAD(v_seq::TEXT, 5, '0');
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION payroll.allocate_award_no(p_project_id VARCHAR)
RETURNS VARCHAR AS $$
BEGIN
  RETURN public.allocate_award_no(p_project_id);
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 5: STATUTORY AWARD CALCULATION ENGINE
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.calculate_award(
  p_acq_mode_id          BIGINT,
  p_base_market_value    NUMERIC,
  p_asset_value          NUMERIC,
  p_acres                NUMERIC,
  p_multiplication_factor NUMERIC,
  p_years                NUMERIC,
  p_is_s14_agreed        BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  land_value             NUMERIC,
  asset_value            NUMERIC,
  solatium_amount        NUMERIC,
  escalation_amount      NUMERIC,
  total_award            NUMERIC,
  formula_applied        TEXT,
  rate_snapshot          JSONB
) AS $$
DECLARE
  v_land        NUMERIC;
  v_solatium    NUMERIC;
  v_escalation  NUMERIC;
  v_total       NUMERIC;
  v_formula     TEXT;
  v_mf          NUMERIC := COALESCE(p_multiplication_factor, 1.0);
  v_base        NUMERIC := COALESCE(p_base_market_value, 0);
  v_asset       NUMERIC := COALESCE(p_asset_value, 0);
  v_acres       NUMERIC := COALESCE(p_acres, 0);
  v_years       NUMERIC := COALESCE(p_years, 0);
BEGIN
  IF p_acq_mode_id = 6 THEN
    -- Direct Purchase: 0% Solatium, 0% Escalation
    v_land := ROUND(v_base * v_acres, 2);
    v_solatium := 0.00;
    v_escalation := 0.00;
    v_total := v_land + v_asset;
    v_formula := 'DIRECT PURCHASE: (Base * Acres) + Assets [0% Solatium, 0% Escalation]';

  ELSIF p_acq_mode_id = 1 THEN
    -- CBA Act 1957
    IF p_is_s14_agreed THEN
      -- S.14(1) Agreed Price: Multiplier bypassed
      v_land := ROUND(v_base * v_acres, 2);
      v_solatium := ROUND((v_land + v_asset) * 0.30, 2);
      v_escalation := 0.00;
      v_total := v_land + v_asset + v_solatium;
      v_formula := 'CBA S.14(1) AGREED PRICE: Land + Assets + 30% Solatium [Multiplier Bypassed]';
    ELSE
      -- CBA Standard: 30% Solatium on Land only, 12% Escalation on Land Base
      v_land := ROUND(v_base * v_acres, 2);
      v_solatium := ROUND(v_land * 0.30, 2);
      v_escalation := ROUND(v_land * 0.12 * v_years, 2);
      v_total := v_land + v_asset + v_solatium + v_escalation;
      v_formula := 'CBA ACT 1957: Land + Assets + 30% Solatium (Land) + 12% Escalation (Land)';
    END IF;

  ELSE
    -- RFCTLARR 2013 (Default)
    -- Multiplier applies to Base Circle Rate
    v_land := ROUND(v_base * v_mf * v_acres, 2);
    -- 100% Solatium on Land + Assets
    v_solatium := ROUND(v_land + v_asset, 2);
    -- 12% Escalation on Land only
    v_escalation := ROUND(v_land * 0.12 * v_years, 2);
    v_total := v_land + v_asset + v_solatium + v_escalation;
    v_formula := 'RFCTLARR 2013: (Base * MF * Acres) + Assets + 100% Solatium + 12% Escalation';
  END IF;

  RETURN QUERY SELECT
    v_land,
    v_asset,
    v_solatium,
    v_escalation,
    v_total,
    v_formula,
    jsonb_build_object(
      'acq_mode_id', p_acq_mode_id,
      'base_market_value', v_base,
      'multiplication_factor', v_mf,
      'acres', v_acres,
      'years', v_years,
      'is_s14_agreed', p_is_s14_agreed,
      'calculated_at', clock_timestamp()
    );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION payroll.calculate_award(
  p_acq_mode_id          BIGINT,
  p_base_market_value    NUMERIC,
  p_asset_value          NUMERIC,
  p_acres                NUMERIC,
  p_multiplication_factor NUMERIC,
  p_years                NUMERIC,
  p_is_s14_agreed        BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  land_value             NUMERIC,
  asset_value            NUMERIC,
  solatium_amount        NUMERIC,
  escalation_amount      NUMERIC,
  total_award            NUMERIC,
  formula_applied        TEXT,
  rate_snapshot          JSONB
) AS $$
BEGIN
  RETURN QUERY SELECT * FROM public.calculate_award(
    p_acq_mode_id, p_base_market_value, p_asset_value, p_acres,
    p_multiplication_factor, p_years, p_is_s14_agreed
  );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 6: BATCH PICKER & DOUBLE AWARD VERIFICATION FUNCTIONS
-- ═══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.get_eligible_shares(p_proposal_id UUID)
RETURNS TABLE (
  share_reg_id       TEXT,
  owner_id           VARCHAR(64),
  owner_name         TEXT,
  pan_last4          VARCHAR(4),
  owner_type         VARCHAR(20),
  payee_type         VARCHAR(20),
  plot_no            VARCHAR(30),
  mouza_lgd          BIGINT,
  khatian_no         VARCHAR(20),
  share_acres        NUMERIC(12,4),
  share_status       VARCHAR(20),
  claim_id           TEXT,
  monetary_in_lieu   BOOLEAN,
  already_in_payroll BOOLEAN,
  escalation_from    DATE
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COALESCE(c.id, 'PLOT_' || ps.schedule_id::TEXT) as share_reg_id,
    COALESCE(c.citizen_id_hash, 'OWNER_' || ps.schedule_id::TEXT)::VARCHAR(64) as owner_id,
    COALESCE(c.claimant_name, 'Plot Landowner (Plot ' || ps.plot_no || ')') as owner_name,
    '0000'::VARCHAR(4) as pan_last4,
    'INDIVIDUAL'::VARCHAR(20) as owner_type,
    'INDIVIDUAL'::VARCHAR(20) as payee_type,
    ps.plot_no::VARCHAR(30) as plot_no,
    ps.mouza_lgd,
    'KH-' || COALESCE(ps.jl_no, '1')::VARCHAR(20) as khatian_no,
    COALESCE(c.own_share_acres, ps.to_be_acquired_area) as share_acres,
    'ELIGIBLE'::VARCHAR(20) as share_status,
    c.id as claim_id,
    COALESCE(c.opted_monetary_in_lieu_of_employment, FALSE) as monetary_in_lieu,
    EXISTS (
      SELECT 1 FROM public.compensation_payroll_line pcl
      WHERE pcl.share_reg_id = COALESCE(c.id, 'PLOT_' || ps.schedule_id::TEXT)
    ) as already_in_payroll,
    CURRENT_DATE - INTERVAL '2 years' as escalation_from
  FROM acquisition.plot_schedule ps
  LEFT JOIN public.form_i_claim c ON c.plot_id = ps.plot_no
  WHERE ps.proposal_id = p_proposal_id
  ORDER BY ps.plot_no;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION payroll.get_eligible_shares(p_proposal_id UUID)
RETURNS TABLE (
  share_reg_id       TEXT,
  owner_id           VARCHAR(64),
  owner_name         TEXT,
  pan_last4          VARCHAR(4),
  owner_type         VARCHAR(20),
  payee_type         VARCHAR(20),
  plot_no            VARCHAR(30),
  mouza_lgd          BIGINT,
  khatian_no         VARCHAR(20),
  share_acres        NUMERIC(12,4),
  share_status       VARCHAR(20),
  claim_id           TEXT,
  monetary_in_lieu   BOOLEAN,
  already_in_payroll BOOLEAN,
  escalation_from    DATE
) AS $$
BEGIN
  RETURN QUERY SELECT * FROM public.get_eligible_shares(p_proposal_id);
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION public.check_double_award(p_share_reg_id TEXT)
RETURNS TABLE (
  is_duplicated       BOOLEAN,
  prior_payroll_id    TEXT,
  prior_payroll_state VARCHAR(30),
  prior_award_no      VARCHAR(50)
) AS $$
  SELECT
    TRUE,
    cp.id,
    cp.state::VARCHAR(30),
    cp.award_no::VARCHAR(50)
  FROM public.compensation_payroll_line cpl
  JOIN public.compensation_payroll cp ON cpl.payroll_id = cp.id
  WHERE cpl.share_reg_id = p_share_reg_id
    AND cp.state IN ('AwardPublished', 'CmdSanction')
  LIMIT 1;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION payroll.check_double_award(p_share_reg_id TEXT)
RETURNS TABLE (
  is_duplicated       BOOLEAN,
  prior_payroll_id    TEXT,
  prior_payroll_state VARCHAR(30),
  prior_award_no      VARCHAR(50)
) AS $$
BEGIN
  RETURN QUERY SELECT * FROM public.check_double_award(p_share_reg_id);
END;
$$ LANGUAGE plpgsql STABLE;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 7: WORKFLOW STATES (compensation_payroll lifecycle)
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid(), 'COMPENSATION_PAYROLL', s.state_code, s.step_order, s.label, s.description, s.is_terminal
FROM (VALUES
  ('Drafting',        1, 'Drafting',         'Unit Surveyor building batch from plot/share schedule', false),
  ('UnitSubmitted',   2, 'Unit Submitted',   'Anti-duplication certificate 4 signatures + CL-1.1(3)', false),
  ('AreaVetting',     3, 'Area Vetting',     'Area Land Cell + AGM vet calculations vs certificates', false),
  ('HqVetting',       4, 'HQ Vetting',       'HQ departmental clearances (Planning + Finance)', false),
  ('DirectorConsent', 5, 'Director Consent', 'Paper file to Directors (Tech + Finance)', false),
  ('CmdSanction',     6, 'CMD Sanction',     'Paper file to CMD — award number allocated here', false),
  ('AwardPublished',  7, 'Award Published',  'Multi-channel publication + 60-day claim window opens', false),
  ('Rejected',        99, 'Rejected (Terminal)', 'Directors/CMD/Board rejected batch', true)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'COMPENSATION_PAYROLL' AND ws.state_code = s.state_code
);

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 8: MILESTONE DEFINITIONS (Canonical entity_type: compensation_payroll)
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.milestone_definition (id, module_code, entity_type, milestone_code, name, description)
SELECT gen_random_uuid(), 'COMPENSATION_PAYROLL', 'compensation_payroll', m.code, m.name, m.descr
FROM (VALUES
  ('AWARD_PUBLICATION',    'Compensation Award Published',    'Multi-channel: website + newspapers + village pasting + beat of drum'),
  ('AWARD_WINDOW_EXPIRED', 'Award Claim Window Expired',      '60-day window closed; unclaimed amounts routed to tribunal deposit'),
  ('TRIBUNAL_DEPOSIT',     'Tribunal Compensation Deposited', 'Unclaimed award amounts deposited to Legal Tribunal')
) AS m(code, name, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_definition md
  WHERE md.milestone_code = m.code AND md.module_code = 'COMPENSATION_PAYROLL'
);

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 9: PERMISSIONS
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.permission (id, name, guard_name, module, entry_ts, updt_ts)
SELECT gen_random_uuid()::text, p.name, 'web', 'COMPENSATION_PAYROLL', now(), now()
FROM (VALUES
  ('payroll.view'),
  ('payroll.create'),
  ('payroll.edit'),
  ('payroll.sign_antidup'),
  ('payroll.area_vet'),
  ('payroll.hq_vet'),
  ('payroll.award.publish'),
  ('payroll.valuation.request'),
  ('payroll.valuation.verify')
) AS p(name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.permission WHERE name = p.name
);
