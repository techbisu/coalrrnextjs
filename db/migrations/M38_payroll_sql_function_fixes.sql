-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M38: PAYROLL SQL FUNCTION FIXES (M4)
--
-- Fixes two statutory defects in the M35 Land Compensation Payroll functions:
--
-- FIX 1 (calculate_award): CBA Act STANDARD branch applied 30% solatium on
--   LAND ONLY, deviating from the authoritative M32 comp-rate configuration
--   (LAND_PLUS_ASSETS) and from CompensationCalculationService (TypeScript).
--   Root cause: the review finding "SQL vs TypeScript solatium drift".
--   Golden test: Land ₹10,00,000 + Assets ₹2,00,000
--     → Solatium = 30% × ₹12,00,000 = ₹3,60,000 (NOT ₹3,00,000)
--
-- FIX 2 (get_eligible_shares): joined form_i_claim ON c.plot_id = ps.plot_no.
--   form_i_claim.plot_id stores plot_schedule.SCHEDULE_ID (the seed and
--   PrismaPayrollsRepository lineage both use schedule_id), and plot_no is
--   non-unique across mouzas → wrong claims attached + row fan-out.
--   Replaced with LEFT JOIN LATERAL (one latest claim per schedule row):
--   fixes join key, fan-out, AND claim multiplicity in one statement.
--
-- Idempotent (CREATE OR REPLACE). Both public.* and payroll.* wrapper
-- functions are recreated. Run once; verification section is fail-visible.
-- ═══════════════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: FIX calculate_award — CBA standard solatium on (Land + Assets)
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
      -- CBA Standard: 30% Solatium on (Land + Assets), 12% Escalation on Land Base
      -- (aligned with M32 comp-rate config LAND_PLUS_ASSETS and
      --  CompensationCalculationService — closes the SQL/TS drift)
      v_land := ROUND(v_base * v_acres, 2);
      v_solatium := ROUND((v_land + v_asset) * 0.30, 2);
      v_escalation := ROUND(v_land * 0.12 * v_years, 2);
      v_total := v_land + v_asset + v_solatium + v_escalation;
      v_formula := 'CBA ACT 1957: Land + Assets + 30% Solatium (Land + Assets) + 12% Escalation (Land)';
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
-- SECTION 2: FIX get_eligible_shares — join on schedule_id, one claim per plot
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
  LEFT JOIN LATERAL (
    -- form_i_claim.plot_id stores plot_schedule.schedule_id (see seed +
    -- PrismaPayrollsRepository lineage). LATERAL picks the latest submitted
    -- claim per schedule row → correct key, no fan-out, one claim per plot.
    SELECT c1.*
    FROM public.form_i_claim c1
    WHERE c1.plot_id = ps.schedule_id::TEXT
    ORDER BY c1.submitted_at DESC NULLS LAST
    LIMIT 1
  ) c ON TRUE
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

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: VERIFICATION (fail-visible)
-- ═══════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_cba_land NUMERIC;
  v_cba_solatium NUMERIC;
  v_cba_total NUMERIC;
  v_s14_land NUMERIC;
BEGIN
  -- Golden test (mirrors tests/unit/payrolls/compensation-math.test.ts):
  -- CBA standard, Land ₹10L + Assets ₹2L, 1 year → Solatium ₹3,60,000; Total ₹16,80,000
  SELECT land_value, solatium_amount, total_award
    INTO v_cba_land, v_cba_solatium, v_cba_total
    FROM public.calculate_award(1, 1000000, 200000, 1.0, 1.0, 1, FALSE);

  IF v_cba_solatium IS DISTINCT FROM 360000.00 OR v_cba_total IS DISTINCT FROM 1680000.00 THEN
    RAISE WARNING 'M38 FIX 1 FAILED: CBA solatium=% (expected 360000.00), total=% (expected 1680000.00)',
      v_cba_solatium, v_cba_total;
  ELSE
    RAISE NOTICE 'M38 FIX 1 OK: CBA standard solatium on (Land + Assets) = %; total = %', v_cba_solatium, v_cba_total;
  END IF;

  -- S.14(1) regression guard: agreed rate ₹15L, MF 2.0 must be ignored → land ₹15L, total ₹19.5L
  SELECT land_value INTO v_s14_land
    FROM public.calculate_award(1, 1500000, 0, 1.0, 2.0, 0, TRUE);
  IF v_s14_land IS DISTINCT FROM 1500000.00 THEN
    RAISE WARNING 'M38 S.14(1) REGRESSION: land=% (expected 1500000.00 — MF must be bypassed)', v_s14_land;
  ELSE
    RAISE NOTICE 'M38 S.14(1) OK: land = % (MF bypassed)', v_s14_land;
  END IF;

  -- Join sanity: fan-out check runs per real seed data (needs a proposal_id):
  --   SELECT count(*), count(DISTINCT es.share_reg_id)
  --   FROM public.get_eligible_shares('<real proposal_id>') es;
  -- → both numbers must be identical (one row per scheduled plot).
  IF EXISTS (SELECT 1 FROM acquisition.plot_schedule LIMIT 1) THEN
    RAISE NOTICE 'M38 FIX 2 CHECK: run the fan-out query below against a real proposal_id — counts must match.';
  ELSE
    RAISE NOTICE 'M38 FIX 2 CHECK: no plot_schedule data — run the fan-out check after seeding.';
  END IF;
END;
$$;

-- Section 3b (manual): eligible-shares fan-out check after M35/M36 data is present:
--   SELECT count(*), count(DISTINCT es.share_reg_id)
--   FROM public.get_eligible_shares('<a real proposal_id>') es;
--   → both numbers must be identical.
--
-- Pairs with (already applied in code, no SQL needed):
--   - CompensationCalculationService MF now applies to RFCTLARR ONLY
--   - /api/payrolls POST: Zod-validated, nullable proposal_id (nil-UUID sentinel removed)
--   - PrismaPayrollsRepository: fail-closed SQL error surfacing
