-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M93: FIX COMPENSATION PAYROLL ELIGIBLE SHARES (M4)
--
-- Remediates statutory and architectural defects in get_eligible_shares():
-- 1. Fixes column reference: master.khatian has no share_acres column; acreage
--    is maintained in master.khatian_share (ks.share_acres) and claims.form_i_claim_plot (own_share_acres).
-- 2. Integrates master.khatian_share to resolve accurate share acreage.
-- 3. Fixes claims.form_i_claim lateral join condition: claims attach via share_reg_id
--    or sr.claim_id, as plot_id on form_i_claim is null in the canonical schema.
-- 4. Ensures fallback to proposal notification/proposal date if statutory gazette dates are null.
-- 5. Explicitly casts all return columns to match the declared table schema.
-- 6. Synchronizes both payroll.get_eligible_shares and public.get_eligible_shares.
-- ═══════════════════════════════════════════════════════════════════════════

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
DECLARE
  v_esc_date DATE;
BEGIN
  -- Determine statutory escalation start date by acquisition mode
  SELECT
    CASE
      WHEN ap.acq_mode_id = 1 THEN COALESCE(ap.gazette_s9_dt, ap.notification_dt, ap.proposal_dt)
      WHEN ap.acq_mode_id = 2 THEN COALESCE(ap.s19_notified_dt, ap.notification_dt, ap.proposal_dt)
      ELSE NULL
    END
  INTO v_esc_date
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  RETURN QUERY
  SELECT
    COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT)::TEXT AS share_reg_id,
    COALESCE(lo.owner_id::TEXT, sr.owner_id::TEXT, c.citizen_id_hash, 'OWNER_' || ps.schedule_id::TEXT)::VARCHAR(64) AS owner_id,
    COALESCE(lo.full_name, c.claimant_name, 'Plot Landowner (Plot ' || ps.plot_no || ')')::TEXT AS owner_name,
    COALESCE(lo.pan_last4, '0000')::VARCHAR(4) AS pan_last4,
    COALESCE(sr.owner_type, 'INDIVIDUAL')::VARCHAR(20) AS owner_type,
    COALESCE(c.payee_type, 'INDIVIDUAL')::VARCHAR(20) AS payee_type,
    ps.plot_no::VARCHAR(30) AS plot_no,
    ps.mouza_lgd::BIGINT AS mouza_lgd,
    COALESCE(kh.khatian_no, 'KH-' || COALESCE(ps.jl_no, '1'))::VARCHAR(20) AS khatian_no,
    COALESCE(ks.share_acres, c.own_share_acres, ps.to_be_acquired_area)::NUMERIC(12,4) AS share_acres,
    COALESCE(sr.share_status, 'ELIGIBLE')::VARCHAR(20) AS share_status,
    c.id::TEXT AS claim_id,
    COALESCE(c.opted_monetary_in_lieu_of_employment, FALSE)::BOOLEAN AS monetary_in_lieu,
    EXISTS (
      SELECT 1 FROM payroll.compensation_payroll_line pcl
      JOIN payroll.compensation_payroll cp ON pcl.payroll_id = cp.id
      WHERE pcl.share_reg_id = COALESCE(sr.share_reg_id, 'PLOT_' || ps.schedule_id::TEXT)
        AND cp.state != 'Rejected'
    )::BOOLEAN AS already_in_payroll,
    v_esc_date::DATE AS escalation_from
  FROM acquisition.plot_schedule ps
  LEFT JOIN claims.share_register sr
    ON sr.schedule_id = ps.schedule_id AND sr.proposal_id = ps.proposal_id
  LEFT JOIN master.khatian kh
    ON kh.khatian_id = sr.khatian_id
  LEFT JOIN master.khatian_share ks
    ON ks.share_id = sr.share_id
  LEFT JOIN master.land_owner lo
    ON lo.owner_id = sr.owner_id
  LEFT JOIN LATERAL (
    SELECT c1.*
    FROM claims.form_i_claim c1
    WHERE (c1.share_reg_id IS NOT NULL AND c1.share_reg_id = sr.share_reg_id)
       OR (sr.claim_id IS NOT NULL AND c1.id = sr.claim_id)
       OR c1.plot_id = ps.schedule_id::TEXT
    ORDER BY c1.entry_ts DESC NULLS LAST
    LIMIT 1
  ) c ON TRUE
  WHERE ps.proposal_id = p_proposal_id
  ORDER BY ps.plot_no;
END;
$$ LANGUAGE plpgsql STABLE;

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
  RETURN QUERY SELECT * FROM payroll.get_eligible_shares(p_proposal_id);
END;
$$ LANGUAGE plpgsql STABLE;
