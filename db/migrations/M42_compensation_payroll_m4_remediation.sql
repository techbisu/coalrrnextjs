-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M42: LAND COMPENSATION PAYROLL (M4) COMPREHENSIVE REMEDIATION
--
-- Remediates statutory and architectural defects identified in M4 Audit:
-- 1. Seeds missing EDX exchange types: VALUATION_FOREST, VALUATION_PWD
-- 2. Creates per-project sequence table: payroll.award_sequence
-- 3. Implements atomic allocation function: payroll.allocate_award_no()
-- 4. Seeds canonical workflow transitions into public.workflow_transitions
-- 5. Rewrites get_eligible_shares() to integrate claims.share_register and
--    statutory notification dates (gazette_s9_dt, s19_notified_dt)
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 1: UNIQUE CONSTRAINT ON claims.share_register
-- ───────────────────────────────────────────────────────────────────────────

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'share_register') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_share_register_share_reg_id ON claims.share_register(share_reg_id);
  END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 2: EDX EXCHANGE TYPES (Forest & PWD Valuation Certificates)
-- ───────────────────────────────────────────────────────────────────────────

INSERT INTO master.external_exchange_type (exchange_type, description, expected_days, outcome_schema)
VALUES
  ('VALUATION_FOREST',
   'Forest / Horticulture tree, standing crops and timber valuation certificate',
   15,
   '{"outcome":{"enum":["RECORDED","REJECTED"]},"certificate_no":{"type":"string"},"total_valuation_inr":{"type":"number"}}'::jsonb),
  ('VALUATION_PWD',
   'State PWD itemized structure, masonry and borewell valuation certificate',
   20,
   '{"outcome":{"enum":["RECORDED","REJECTED"]},"certificate_no":{"type":"string"},"total_valuation_inr":{"type":"number"}}'::jsonb)
ON CONFLICT (exchange_type) DO UPDATE
SET description = EXCLUDED.description,
    outcome_schema = EXCLUDED.outcome_schema;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 3: PER-PROJECT AWARD NUMBER ALLOCATION SEQUENCE & FUNCTION
-- ───────────────────────────────────────────────────────────────────────────

CREATE SCHEMA IF NOT EXISTS payroll;

CREATE TABLE IF NOT EXISTS payroll.award_sequence (
  project_id VARCHAR(64) PRIMARY KEY,
  last_seq   INTEGER NOT NULL DEFAULT 0,
  updt_ts    TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE OR REPLACE FUNCTION payroll.allocate_award_no(p_project_id VARCHAR)
RETURNS VARCHAR AS $$
DECLARE
  v_seq  INTEGER;
  v_proj VARCHAR := COALESCE(NULLIF(TRIM(p_project_id), ''), 'GEN');
BEGIN
  INSERT INTO payroll.award_sequence (project_id, last_seq, updt_ts)
  VALUES (v_proj, 1, clock_timestamp())
  ON CONFLICT (project_id)
  DO UPDATE SET
    last_seq = payroll.award_sequence.last_seq + 1,
    updt_ts  = clock_timestamp()
  RETURNING last_seq INTO v_seq;

  RETURN 'AWD/' || v_proj || '/' || LPAD(v_seq::TEXT, 5, '0');
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.allocate_award_no(p_project_id VARCHAR)
RETURNS VARCHAR AS $$
BEGIN
  RETURN payroll.allocate_award_no(p_project_id);
END;
$$ LANGUAGE plpgsql;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 4: CANONICAL WORKFLOW TRANSITIONS FOR COMPENSATION_PAYROLL
-- ───────────────────────────────────────────────────────────────────────────

DELETE FROM public.workflow_transitions WHERE workflow_code = 'COMPENSATION_PAYROLL';

INSERT INTO public.workflow_transitions (
  transition_id, workflow_code, transition_name, label, from_state, to_state,
  required_role, guard_key, is_active, sort_order, entry_by, updt_by,
  routing_type, allow_self, max_recipients, require_justification, allow_recommendations
) VALUES
  -- 1. Unit Submission (Requires 4-signature anti-dup certificate)
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'submit_to_unit',
   'Submit for Unit Sign-off & Verification', 'Drafting', 'UnitSubmitted',
   'unit_office', 'AntiDupSignaturesGuard', true, 10, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 2. Forward to Area Vetting (Requires all statutory checklists satisfied)
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'forward_area',
   'Forward for Area Land Cell Vetting', 'UnitSubmitted', 'AreaVetting',
   'colliery_manager', 'ChecklistFullySatisfied', true, 20, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 3. Return from Area to Drafting (for revision)
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'return_from_area_to_drafting',
   'Return Batch to Drafting for Correction', 'AreaVetting', 'Drafting',
   'area_office', NULL, true, 25, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 4. Forward to HQ Vetting (Requires project baseline budget verification)
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'forward_hq',
   'Forward for HQ Clearances (Planning & Finance)', 'AreaVetting', 'HqVetting',
   'area_office', 'WithinProjectBaseline', true, 30, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 5. Return from HQ to Area
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'return_from_hq_to_area',
   'Return to Area Office for Clarification', 'HqVetting', 'AreaVetting',
   'gm_finance', NULL, true, 35, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 6. Submit for Director Consent (Physical paper file sent to Functional Directors)
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'submit_directors',
   'Submit Paper File for Director Consent', 'HqVetting', 'DirectorConsent',
   'gm_finance', 'ValuationReconciledGuard', true, 40, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 7. Reject at Director Level
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'reject_from_directors',
   'Reject Batch at Director Level', 'DirectorConsent', 'Rejected',
   'director_tech', NULL, true, 45, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 8. Return from Directors to HQ Vetting
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'return_from_directors_to_hq',
   'Directors Return to HQ for Resubmission', 'DirectorConsent', 'HqVetting',
   'gm_land', NULL, true, 48, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 9. Submit to CMD for Administrative Sanction
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'submit_cmd',
   'Submit Paper File for CMD Sanction', 'DirectorConsent', 'CmdSanction',
   'gm_land', 'EdxOutcomeGuard', true, 50, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 10. Reject at CMD Level
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'reject_from_cmd',
   'Reject Batch at CMD Level', 'CmdSanction', 'Rejected',
   'cmd', NULL, true, 55, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 11. Return from CMD to Directors
  (gen_random_uuid()::text, 'COMPENSATION_PAYROLL', 'return_from_cmd_to_directors',
   'CMD Return to Directors for Review', 'CmdSanction', 'DirectorConsent',
   'gm_land', NULL, true, 58, 'system', 'system',
   'FORCED', false, 1, true, true);

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 5: STATUTORY BATCH PICKER (get_eligible_shares)
-- ───────────────────────────────────────────────────────────────────────────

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
DECLARE
  v_esc_date DATE;
BEGIN
  -- Statutory Escalation Start Date:
  -- Mode 1 (CBA): gazette_s9_dt
  -- Mode 2 (RFCTLARR): s19_notified_dt
  -- Mode 6 (Direct Purchase): NULL
  SELECT
    CASE
      WHEN ap.acq_mode_id = 1 THEN ap.gazette_s9_dt
      WHEN ap.acq_mode_id = 2 THEN ap.s19_notified_dt
      ELSE NULL
    END
  INTO v_esc_date
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  RETURN QUERY
  SELECT
    COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT) AS share_reg_id,
    COALESCE(sr.owner_id::TEXT, c.citizen_id_hash, 'OWNER_' || ps.schedule_id::TEXT)::VARCHAR(64) AS owner_id,
    COALESCE(lo.full_name, c.claimant_name, 'Plot Landowner (Plot ' || ps.plot_no || ')') AS owner_name,
    COALESCE(lo.pan_last4, '0000')::VARCHAR(4) AS pan_last4,
    COALESCE(sr.owner_type, 'INDIVIDUAL')::VARCHAR(20) AS owner_type,
    'INDIVIDUAL'::VARCHAR(20) AS payee_type,
    ps.plot_no::VARCHAR(30) AS plot_no,
    ps.mouza_lgd,
    COALESCE(kh.khatian_no, 'KH-' || COALESCE(ps.jl_no, '1'))::VARCHAR(20) AS khatian_no,
    COALESCE(kh.share_acres, c.own_share_acres, ps.to_be_acquired_area) AS share_acres,
    COALESCE(sr.share_status, 'ELIGIBLE')::VARCHAR(20) AS share_status,
    c.id AS claim_id,
    COALESCE(c.opted_monetary_in_lieu_of_employment, FALSE) AS monetary_in_lieu,
    EXISTS (
      SELECT 1 FROM public.compensation_payroll_line pcl
      JOIN public.compensation_payroll cp ON pcl.payroll_id = cp.id
      WHERE pcl.share_reg_id = COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT)
        AND cp.state != 'Rejected'
    ) AS already_in_payroll,
    v_esc_date AS escalation_from
  FROM acquisition.plot_schedule ps
  LEFT JOIN claims.share_register sr
    ON sr.schedule_id = ps.schedule_id AND sr.proposal_id = ps.proposal_id
  LEFT JOIN master.khatian kh
    ON kh.khatian_id = sr.khatian_id
  LEFT JOIN master.land_owner lo
    ON lo.owner_id = sr.owner_id
  LEFT JOIN LATERAL (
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
