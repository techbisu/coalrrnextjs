-- =========================================================================================
-- COALRR MIGRATION: LAND PURCHASE TALLY & BENEFIT RECONCILIATION INTEGRITY REINFORCEMENT
-- Migration File: db/migrations/M91_land_purchase_tally_deduplication_guards.sql
-- Invariant Targets: BR-1, BR-2, BR-9, BR-10, BR-14, BR-19, BR-27, BR-46, BR-52, BR-53
-- Applied Protocol: DEC-1, DEC-2, DEC-6, DEC-41
-- =========================================================================================

BEGIN;

-- -----------------------------------------------------------------------------------------
-- PART 1: MASTER CADASTRE & KHATIAN INTEGRITY
-- -----------------------------------------------------------------------------------------

-- 1.1 Ensure khatian has a composite unique constraint per village and type
-- Prevents duplicate Khatian numbers within the same Mouza
CREATE UNIQUE INDEX IF NOT EXISTS uq_khatian_mouza_no_type
ON master.khatian (mouza_lgd, UPPER(TRIM(khatian_no)), khatian_type)
WHERE (mouza_lgd IS NOT NULL);

-- 1.2 Enforce non-negative and realistic acreage on master.khatian
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_khatian_total_area_positive'
    ) THEN
        ALTER TABLE master.khatian
        ADD CONSTRAINT chk_khatian_total_area_positive
        CHECK (total_area >= 0.0000);
    END IF;
END $$;

-- 1.3 Strict non-negative area checks on master.khatian_plot and master.khatian_share
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_khatian_plot_share_acres_positive'
    ) THEN
        ALTER TABLE master.khatian_plot
        ADD CONSTRAINT chk_khatian_plot_share_acres_positive
        CHECK (plot_share_acres >= 0.0000);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_khatian_share_acres_positive'
    ) THEN
        ALTER TABLE master.khatian_share
        ADD CONSTRAINT chk_khatian_share_acres_positive
        CHECK (share_acres >= 0.0000);
    END IF;
END $$;

-- -----------------------------------------------------------------------------------------
-- PART 2: ACQUISITION PLOT SCHEDULE INTEGRITY (FIXING FALSE COLLISION HAZARD)
-- -----------------------------------------------------------------------------------------

-- 2.1 Replace flawed single-column plot_no active unique index with composite mouza + plot_no
-- A plot number is ONLY unique within its Mouza (Revenue Village), not globally across all proposals!
DROP INDEX IF EXISTS acquisition.uq_plot_schedule_active_plot;

CREATE UNIQUE INDEX IF NOT EXISTS uq_plot_schedule_mouza_plot_active
ON acquisition.plot_schedule (proposal_id, mouza_lgd, UPPER(TRIM(plot_no)))
WHERE (
    del_ts IS NULL AND 
    acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED')
);

-- 2.2 Index for fast tally joins across proposal cadastre
CREATE INDEX IF NOT EXISTS idx_plot_schedule_tally_lookup
ON acquisition.plot_schedule (proposal_id, mouza_lgd, plot_id, schedule_id)
WHERE (del_ts IS NULL);

-- -----------------------------------------------------------------------------------------
-- PART 3: CO-OWNER AGGREGATE SHARE VALIDATION (TRIGGERS PREVENTING OVER-ALLOCATION)
-- -----------------------------------------------------------------------------------------

-- 3.1 Trigger on master.khatian_share: Sum of co-owner shares cannot exceed plot share limit
CREATE OR REPLACE FUNCTION master.chk_khatian_share_aggregate_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_plot_share NUMERIC(12, 4);
    v_total_share NUMERIC(12, 4);
BEGIN
    IF NEW.khatian_plot_id IS NOT NULL AND NEW.status = 'ACTIVE' THEN
        SELECT plot_share_acres INTO v_plot_share
        FROM master.khatian_plot
        WHERE khatian_plot_id = NEW.khatian_plot_id;

        IF v_plot_share IS NOT NULL THEN
            SELECT COALESCE(SUM(share_acres), 0.0000) INTO v_total_share
            FROM master.khatian_share
            WHERE khatian_plot_id = NEW.khatian_plot_id
              AND status = 'ACTIVE'
              AND share_id <> COALESCE(NEW.share_id, '00000000-0000-0000-0000-000000000000'::uuid);

            IF (v_total_share + NEW.share_acres) > (v_plot_share + 0.0001) THEN
                RAISE EXCEPTION 'Statutory Invariant Violation (BR-52/BR-53): Cumulative co-owner shares (% Ac) exceed plot allocation limit (% Ac) on khatian_plot_id %',
                    (v_total_share + NEW.share_acres), v_plot_share, NEW.khatian_plot_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_khatian_share_aggregate_limit ON master.khatian_share;
CREATE TRIGGER trg_khatian_share_aggregate_limit
BEFORE INSERT OR UPDATE OF share_acres, status, khatian_plot_id
ON master.khatian_share
FOR EACH ROW
EXECUTE FUNCTION master.chk_khatian_share_aggregate_limit();

-- 3.2 Trigger on claims.share_register: Cumulative claimed shares cannot exceed plot to_be_acquired_area
CREATE OR REPLACE FUNCTION claims.chk_share_register_plot_area_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_to_be_acquired NUMERIC(12, 4);
    v_new_share_acres NUMERIC(12, 4) := 0.0000;
    v_allocated_acres NUMERIC(12, 4) := 0.0000;
BEGIN
    IF NEW.schedule_id IS NOT NULL AND NEW.share_status <> 'CANCELLED' THEN
        SELECT to_be_acquired_area INTO v_to_be_acquired
        FROM acquisition.plot_schedule
        WHERE schedule_id = NEW.schedule_id AND del_ts IS NULL;

        IF v_to_be_acquired IS NOT NULL THEN
            IF NEW.share_id IS NOT NULL THEN
                SELECT COALESCE(share_acres, 0.0000) INTO v_new_share_acres
                FROM master.khatian_share
                WHERE share_id = NEW.share_id;
            END IF;

            SELECT COALESCE(SUM(ks.share_acres), 0.0000) INTO v_allocated_acres
            FROM claims.share_register sr
            JOIN master.khatian_share ks ON ks.share_id = sr.share_id
            WHERE sr.schedule_id = NEW.schedule_id
              AND sr.share_status <> 'CANCELLED'
              AND sr.share_reg_id <> COALESCE(NEW.share_reg_id, '');

            IF (v_allocated_acres + v_new_share_acres) > (v_to_be_acquired + 0.0001) THEN
                RAISE EXCEPTION 'Statutory Invariant Violation (BR-52/BR-53): Cumulative claimed shares (% Ac) exceed plot acquired area (% Ac) on schedule_id %',
                    (v_allocated_acres + v_new_share_acres), v_to_be_acquired, NEW.schedule_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_share_register_plot_area_limit ON claims.share_register;
CREATE TRIGGER trg_share_register_plot_area_limit
BEFORE INSERT OR UPDATE OF schedule_id, share_id, share_status
ON claims.share_register
FOR EACH ROW
EXECUTE FUNCTION claims.chk_share_register_plot_area_limit();

-- -----------------------------------------------------------------------------------------
-- PART 4: CLAIMS SHARE REGISTER & CITIZEN IDENTITY REINFORCEMENT
-- -----------------------------------------------------------------------------------------

-- 4.1 Guarantee exactly one active share slice per proposal and khatian_share
CREATE UNIQUE INDEX IF NOT EXISTS uq_share_register_active_slice
ON claims.share_register (proposal_id, plot_id, share_id)
WHERE (share_id IS NOT NULL AND share_status <> 'CANCELLED');

-- 4.2 Index for fast tally join on share_register
CREATE INDEX IF NOT EXISTS idx_share_register_tally_grain
ON claims.share_register (share_reg_id, proposal_id, plot_id, owner_id);

-- 4.3 Unique compensation payroll line per share slice (Double-Claim Prevention)
CREATE UNIQUE INDEX IF NOT EXISTS uq_compensation_payroll_line_share
ON payroll.compensation_payroll_line (share_reg_id)
WHERE (share_reg_id IS NOT NULL);

-- -----------------------------------------------------------------------------------------
-- PART 5: PAF FAMILY & NOMINEE POOL IDENTITY INTEGRITY (BR-1, BR-10, BR-27, BR-46)
-- -----------------------------------------------------------------------------------------

-- 5.1 Enforce single active PAF Family per PAN per Project Code (BR-27)
CREATE UNIQUE INDEX IF NOT EXISTS uq_paf_family_proj_pan_active
ON paf.paf_family (proj_cd, pan_hash)
WHERE (superseded_by IS NULL);

-- 5.2 Enforce single active Nominee Pool per PAN per Project Code (BR-10)
CREATE UNIQUE INDEX IF NOT EXISTS uq_nominee_pool_proj_pan_active
ON employment.nominee_pool (proj_cd, nominee_pan_hash)
WHERE (status <> 'REVOKED');

-- 5.3 Absolute lifetime limit: Single colliery employment appointment per PAN across all time (BR-1)
CREATE UNIQUE INDEX IF NOT EXISTS uq_employment_application_appointed_pan_lifetime
ON employment.application (nominee_pan_hash)
WHERE (state = 'APPOINTED' OR job_serial_no IS NOT NULL);

-- 5.4 Resettlement colony plot 1-per-displaced-PAF limit (BR-46)
CREATE UNIQUE INDEX IF NOT EXISTS uq_colony_plot_allotment
ON rnr.colony_plot (allotted_paf_id)
WHERE (allotted_paf_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rnr_plot_allotment_paf
ON rnr.plot_allotment (paf_id)
WHERE (paf_id IS NOT NULL);

-- 5.5 R&R Grant line deduplication per PAF family per payroll (prevent duplicate statutory allowances)
CREATE UNIQUE INDEX IF NOT EXISTS uq_rnr_payroll_line_grant
ON rnr.payroll_line (payroll_id, paf_id, asset_class)
WHERE (line_kind = 'GRANT' AND supersedes_id IS NULL);

-- -----------------------------------------------------------------------------------------
-- PART 6: RECONCILIATION TALLY AGGREGATE VIEW (ZERO-DUPLICATION SSoT)
-- -----------------------------------------------------------------------------------------

-- Create high-performance, deduplicated tally view
CREATE OR REPLACE VIEW acquisition.v_land_purchase_tally_report AS
WITH 
-- 1. Monetary Compensation pre-aggregated per share_reg_id
cte_monetary_summary AS (
    SELECT 
        cpl.share_reg_id,
        COUNT(cpl.id) AS payroll_line_count,
        COALESCE(SUM(cpl.land_value), 0.00) AS total_land_value,
        COALESCE(SUM(cpl.asset_value), 0.00) AS total_asset_value,
        COALESCE(SUM(cpl.solatium_amount), 0.00) AS total_solatium,
        COALESCE(SUM(cpl.escalation_amount), 0.00) AS total_escalation,
        COALESCE(SUM(cpl.total_award), 0.00) AS total_award_determined,
        BOOL_OR(COALESCE(cpl.monetary_in_lieu, false)) AS is_monetary_in_lieu
    FROM payroll.compensation_payroll_line cpl
    WHERE cpl.share_reg_id IS NOT NULL
    GROUP BY cpl.share_reg_id
),

-- 2. Disbursed Cash pre-aggregated per share_reg_id (Bank Payouts)
cte_disbursed_summary AS (
    SELECT 
        dol.share_reg_id,
        COUNT(dol.line_id) AS payment_order_count,
        COALESCE(SUM(dol.amount), 0.00) AS total_disbursed_amount,
        STRING_AGG(DISTINCT dord.order_no, ', ') AS disbursement_order_nos,
        MAX(dord.executed_ts) AS latest_disbursement_ts
    FROM disbursement.order_line dol
    JOIN disbursement.order dord ON dord.order_id = dol.order_id
    WHERE dol.share_reg_id IS NOT NULL 
      AND dord.status IN ('EXECUTED', 'RECONCILED')
    GROUP BY dol.share_reg_id
),

-- 3. Employment Nominee pre-aggregated per share_reg_id (BR-1, BR-2)
cte_employment_summary AS (
    SELECT 
        npc.share_reg_id,
        MAX(ea.application_code) AS application_code,
        MAX(ea.job_serial_code) AS job_serial_code,
        MAX(ea.nominee_name) AS nominee_name,
        MAX(ea.state) AS employment_state,
        MAX(ea.entry_ts) AS appointment_ts
    FROM employment.nominee_pool_contribution npc
    JOIN employment.application ea ON ea.pool_id = npc.pool_id
    WHERE npc.status = 'ACTIVE'
    GROUP BY npc.share_reg_id
),

-- 4. R&R Resettlement Benefits pre-aggregated per Owner/PAF
cte_rnr_summary AS (
    SELECT 
        pf.owner_id,
        COALESCE(SUM(rnl.amount), 0.00) AS total_rnr_cash_awarded,
        COUNT(DISTINCT rnl.id) AS rnr_line_count,
        MAX(pa.allotment_ref) AS colony_plot_ref,
        MAX(pa.colony_name) AS colony_name
    FROM paf.paf_family pf
    LEFT JOIN rnr.payroll_line rnl ON rnl.paf_id = pf.paf_id
    LEFT JOIN (
        SELECT rpa.paf_id, rpa.allotment_ref, rc.colony_name
        FROM rnr.plot_allotment rpa
        LEFT JOIN rnr.colony rc ON rc.colony_code = rpa.colony_code
    ) pa ON pa.paf_id = pf.paf_id
    WHERE pf.superseded_by IS NULL AND pf.owner_id IS NOT NULL
    GROUP BY pf.owner_id
)

-- 5. Canonical Joined Projection at the exact Grain of (plot_schedule x share_register)
SELECT 
    -- Proposal & Cadastral Geographic Context
    ps.proposal_id,
    ap.proposal_no,
    ap.proj_cd,
    proj.proj_nm AS project_name,
    ps.schedule_id,
    m.mouza_lgd,
    m.mouza_en AS mouza_name,
    ps.jl_no,
    ps.plot_no,
    ps.plot_ty,
    ps.bata_no,
    ps.total_ror_area AS plot_gross_ror_acres,
    ps.to_be_acquired_area AS plot_acquired_acres,
    ps.annexure_state,
    ps.acq_status AS plot_acq_status,

    -- Legal Tenancy & Share Register Context
    sr.share_reg_id,
    k.khatian_no,
    k.khatian_type,
    ks.share_acres AS legal_share_acres,
    sr.share_status,
    lo.owner_id,
    lo.full_name AS landowner_name,
    lo.owner_type,
    lo.pan_last4,
    lo.pan_hash,

    -- Statutory Financial Valuation Side (Payroll)
    COALESCE(ms.total_land_value, 0.00) AS award_land_value,
    COALESCE(ms.total_asset_value, 0.00) AS award_asset_value,
    COALESCE(ms.total_solatium, 0.00) AS award_solatium,
    COALESCE(ms.total_escalation, 0.00) AS award_escalation,
    COALESCE(ms.total_award_determined, 0.00) AS total_award_determined,
    COALESCE(ms.is_monetary_in_lieu, false) AS monetary_in_lieu_flag,

    -- Statutory Benefit Side: 1. Monetary Disbursement Released
    COALESCE(ds.total_disbursed_amount, 0.00) AS total_disbursed_amount,
    COALESCE(ms.total_award_determined, 0.00) - COALESCE(ds.total_disbursed_amount, 0.00) AS undisbursed_balance,
    ds.disbursement_order_nos,
    ds.latest_disbursement_ts,

    -- Statutory Benefit Side: 2. Colliery Employment Awarded (BR-1, BR-2)
    emp.application_code AS emp_application_code,
    emp.job_serial_code AS emp_job_serial_code,
    emp.nominee_name AS emp_nominee_name,
    emp.employment_state,

    -- Statutory Benefit Side: 3. R&R Resettlement Entitlements
    COALESCE(rnr.total_rnr_cash_awarded, 0.00) AS rnr_cash_awarded,
    rnr.colony_plot_ref AS rnr_colony_plot_ref,
    rnr.colony_name AS rnr_colony_name,

    -- Reconciliation Audit Flag
    CASE 
        WHEN COALESCE(ds.total_disbursed_amount, 0.00) >= COALESCE(ms.total_award_determined, 0.00) 
             AND ms.total_award_determined > 0 THEN 'FULLY_DISBURSED'
        WHEN COALESCE(ds.total_disbursed_amount, 0.00) > 0 THEN 'PARTIALLY_DISBURSED'
        WHEN ms.total_award_determined > 0 THEN 'AWARDED_PENDING_PAYMENT'
        ELSE 'UNCLAIMED_OR_PRE_AWARD'
    END AS financial_tally_status,

    CASE
        WHEN emp.job_serial_code IS NOT NULL THEN 'JOB_APPOINTED'
        WHEN COALESCE(ms.is_monetary_in_lieu, false) = true THEN 'MONEY_IN_LIEU_EXHAUSTED'
        WHEN emp.employment_state IS NOT NULL THEN 'EMPLOYMENT_IN_PROCESS'
        ELSE 'NO_EMPLOYMENT_CLAIM'
    END AS employment_tally_status

FROM acquisition.plot_schedule ps
JOIN acquisition.acq_proposal ap ON ap.proposal_id = ps.proposal_id
JOIN master.project proj ON proj.proj_cd = ap.proj_cd
JOIN master.mouza m ON m.mouza_lgd = ps.mouza_lgd
LEFT JOIN claims.share_register sr ON (sr.proposal_id = ps.proposal_id AND sr.schedule_id = ps.schedule_id)
LEFT JOIN master.khatian_share ks ON ks.share_id = sr.share_id
LEFT JOIN master.khatian k ON k.khatian_id = ks.khatian_id
LEFT JOIN master.land_owner lo ON lo.owner_id = sr.owner_id
LEFT JOIN cte_monetary_summary ms ON ms.share_reg_id = sr.share_reg_id
LEFT JOIN cte_disbursed_summary ds ON ds.share_reg_id = sr.share_reg_id
LEFT JOIN cte_employment_summary emp ON emp.share_reg_id = sr.share_reg_id
LEFT JOIN cte_rnr_summary rnr ON rnr.owner_id = sr.owner_id
WHERE ps.del_ts IS NULL;

COMMIT;
