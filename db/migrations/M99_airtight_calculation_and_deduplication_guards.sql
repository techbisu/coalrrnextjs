-- =========================================================================================
-- COALRR MIGRATION: AIRTIGHT CALCULATION, DEDUPLICATION & SANCTIONED QUOTA GUARDS
-- Migration File: db/migrations/M99_airtight_calculation_and_deduplication_guards.sql
-- Modules: M2 (Land Acquisition Cadastre), M3 (Claims & Share Register),
--          M4 (Compensation Payroll), M8 (Disbursement & Ledger),
--          M9/M10 (Nominee Pooling & Employment Appointments)
-- Invariant Targets: BR-1, BR-2, BR-3, BR-6, BR-7, BR-9, BR-10, BR-14, BR-30, BR-52, BR-53
-- Protocol Compliance: DEC-1, DEC-2, DEC-6, DEC-17, DEC-56, AGENTS.md (SQL Delivery Preference)
-- =========================================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 1: FIX 2.3 — DIRECT PURCHASE REGISTERED SALE DEED DEDUPLICATION
-- ─────────────────────────────────────────────────────────────────────────────────────────
-- Context: In the physical catalog, registered sale deeds for Direct Purchase are tracked at 
-- the proposal level in `acquisition.acq_proposal(deed_reg_no)`, NOT on `compensation_payroll`.
-- This partial unique index ensures no registered deed can be reused across active proposals.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_acq_proposal_deed_non_empty'
    ) THEN
        ALTER TABLE acquisition.acq_proposal
        ADD CONSTRAINT chk_acq_proposal_deed_non_empty
        CHECK (deed_reg_no IS NULL OR length(btrim(deed_reg_no)) > 0);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_acq_proposal_deed_reg_no
ON acquisition.acq_proposal (UPPER(TRIM(deed_reg_no)))
WHERE (deed_reg_no IS NOT NULL AND btrim(deed_reg_no) <> '' AND del_ts IS NULL);


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 2: CONFIRMATION ON 3.1 — LIFETIME PAN EMPLOYMENT DEDUPLICATION & EARLY INTAKE GUARD
-- ─────────────────────────────────────────────────────────────────────────────────────────
-- Note: Aadhaar storage is permanently decommissioned per DPDP Act privacy rules.
-- Candidate deduplication is strictly anchored on deterministic HMAC-SHA256 (`nominee_pan_hash`).
-- `employment.application` already carries `uq_employment_application_appointed_pan_lifetime`.
-- The trigger below adds an EARLY GATE on `employment.nominee_pool` to block already-appointed
-- candidates from even being entered into a new nomination pool.

CREATE OR REPLACE FUNCTION employment.chk_nominee_not_previously_appointed()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.nominee_pan_hash IS NOT NULL AND NEW.status <> 'REVOKED' THEN
        IF EXISTS (
            SELECT 1 
            FROM employment.application
            WHERE nominee_pan_hash = NEW.nominee_pan_hash
              AND (state = 'APPOINTED' OR job_serial_no IS NOT NULL)
        ) THEN
            RAISE EXCEPTION 'Statutory Invariant Violation (BR-1): Candidate with PAN hash % has already received a lifetime employment appointment and cannot be nominated in a new pool',
                NEW.nominee_pan_hash;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_nominee_candidate_not_appointed ON employment.nominee_pool;
CREATE TRIGGER trg_nominee_candidate_not_appointed
BEFORE INSERT OR UPDATE OF nominee_pan_hash, status
ON employment.nominee_pool
FOR EACH ROW
EXECUTE FUNCTION employment.chk_nominee_not_previously_appointed();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 3: FIX 3.3 — SANCTIONED PROJECT EMPLOYMENT QUOTA BACKSTOPS (COLUMN: proj_cd)
-- ─────────────────────────────────────────────────────────────────────────────────────────
-- Context: Audited catalog verifies that the column name across master.project, 
-- disbursement.entitlement_ledger, employment.application, and employment.nominee_pool
-- is strictly `proj_cd` (NOT `project_id`).

-- 3.1 Hard Quota Trigger on disbursement.entitlement_ledger (JOB_CONSUMED)
CREATE OR REPLACE FUNCTION disbursement.chk_project_job_quota_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_sanctioned INT;
    v_consumed INT;
BEGIN
    IF NEW.delta_type = 'JOB_CONSUMED' AND NEW.proj_cd IS NOT NULL THEN
        SELECT total_emp_sanctioned INTO v_sanctioned
        FROM master.project
        WHERE proj_cd = NEW.proj_cd;

        IF v_sanctioned IS NOT NULL AND v_sanctioned > 0 THEN
            SELECT COUNT(*) INTO v_consumed
            FROM disbursement.entitlement_ledger
            WHERE proj_cd = NEW.proj_cd
              AND delta_type = 'JOB_CONSUMED'
              AND entry_id <> COALESCE(NEW.entry_id, '');

            IF (v_consumed + 1) > v_sanctioned THEN
                RAISE EXCEPTION 'Statutory Quota Overdraw (BR-7): Project % has % sanctioned jobs; cannot allocate job #%',
                    NEW.proj_cd, v_sanctioned, (v_consumed + 1);
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_project_job_quota_limit ON disbursement.entitlement_ledger;
CREATE TRIGGER trg_project_job_quota_limit
BEFORE INSERT OR UPDATE OF delta_type, proj_cd
ON disbursement.entitlement_ledger
FOR EACH ROW
EXECUTE FUNCTION disbursement.chk_project_job_quota_limit();

-- 3.2 Hard Quota Trigger on employment.application (APPOINTED / job_serial_no)
CREATE OR REPLACE FUNCTION employment.chk_application_project_job_quota()
RETURNS TRIGGER AS $$
DECLARE
    v_sanctioned INT;
    v_appointed INT;
BEGIN
    IF (NEW.state = 'APPOINTED' OR NEW.job_serial_no IS NOT NULL) AND NEW.proj_cd IS NOT NULL THEN
        SELECT total_emp_sanctioned INTO v_sanctioned
        FROM master.project
        WHERE proj_cd = NEW.proj_cd;

        IF v_sanctioned IS NOT NULL AND v_sanctioned > 0 THEN
            SELECT COUNT(*) INTO v_appointed
            FROM employment.application
            WHERE proj_cd = NEW.proj_cd
              AND (state = 'APPOINTED' OR job_serial_no IS NOT NULL)
              AND application_id <> COALESCE(NEW.application_id, '00000000-0000-0000-0000-000000000000'::uuid);

            IF (v_appointed + 1) > v_sanctioned THEN
                RAISE EXCEPTION 'Statutory Employment Quota Exceeded (BR-7): Project % has % sanctioned jobs; cannot appoint candidate #%',
                    NEW.proj_cd, v_sanctioned, (v_appointed + 1);
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_chk_application_project_job_quota ON employment.application;
CREATE TRIGGER trg_chk_application_project_job_quota
BEFORE INSERT OR UPDATE OF state, job_serial_no, proj_cd
ON employment.application
FOR EACH ROW
EXECUTE FUNCTION employment.chk_application_project_job_quota();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 4: MATHEMATICAL CLOSURE & ARITHMETIC INVARIANTS (PREVENT FAILED CALCULATIONS)
-- ─────────────────────────────────────────────────────────────────────────────────────────

-- 4.1 Strict Mathematical Closure on payroll.compensation_payroll_line
-- Guarantees total_award equals land_value + asset_value + solatium_amount + escalation_amount
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_cpl_mathematical_closure'
    ) THEN
        ALTER TABLE payroll.compensation_payroll_line
        ADD CONSTRAINT chk_cpl_mathematical_closure
        CHECK (
            land_value >= 0.00 AND 
            asset_value >= 0.00 AND 
            solatium_amount >= 0.00 AND 
            escalation_amount >= 0.00 AND 
            total_award >= 0.00 AND 
            ABS(total_award - (land_value + asset_value + solatium_amount + escalation_amount)) <= 0.02
        );
    END IF;
END $$;

-- 4.2 Order Component Sum Closure on disbursement.order
-- Guarantees total_amount matches the sum of land and R&R allocations
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_order_component_sum'
    ) THEN
        ALTER TABLE disbursement.order
        ADD CONSTRAINT chk_order_component_sum
        CHECK (
            total_amount >= 0.00 AND
            ABS(total_amount - (COALESCE(amount_land, 0.00) + COALESCE(amount_rnr, 0.00))) <= 0.02
        );
    END IF;
END $$;

-- 4.3 Non-negative Amounts and Quantities on rnr.payroll_line
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_rnr_payroll_line_amounts'
    ) THEN
        ALTER TABLE rnr.payroll_line
        ADD CONSTRAINT chk_rnr_payroll_line_amounts
        CHECK (
            amount >= 0.00 AND
            (quantity IS NULL OR quantity >= 0.00) AND
            (rate_per_unit IS NULL OR rate_per_unit >= 0.00)
        );
    END IF;
END $$;

-- 4.4 Trigger on claims.form_i_claim_plot: Auto-sync / Validate claim total acreage
CREATE OR REPLACE FUNCTION claims.trg_sync_form_i_claim_plots_acreage()
RETURNS TRIGGER AS $$
DECLARE
    v_target_claim_id VARCHAR(64);
    v_total_plots_acres NUMERIC(12, 4);
BEGIN
    v_target_claim_id := COALESCE(NEW.form_i_claim_id, OLD.form_i_claim_id);

    IF v_target_claim_id IS NOT NULL THEN
        SELECT COALESCE(SUM(own_share_acres), 0.0000) INTO v_total_plots_acres
        FROM claims.form_i_claim_plot
        WHERE form_i_claim_id = v_target_claim_id;

        -- Synchronize parent form_i_claim total acreage to maintain 100% mathematical closure
        UPDATE claims.form_i_claim
        SET own_share_acres = v_total_plots_acres
        WHERE id = v_target_claim_id
          AND (own_share_acres IS NULL OR ABS(own_share_acres - v_total_plots_acres) > 0.0001);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_form_i_claim_plots_sync ON claims.form_i_claim_plot;
CREATE TRIGGER trg_form_i_claim_plots_sync
AFTER INSERT OR UPDATE OF own_share_acres OR DELETE
ON claims.form_i_claim_plot
FOR EACH ROW
EXECUTE FUNCTION claims.trg_sync_form_i_claim_plots_acreage();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 5: CROSS-PROPOSAL PLOT OVER-ACQUISITION GATE (PREVENT DUPLICATE PURCHASES)
-- ─────────────────────────────────────────────────────────────────────────────────────────
-- Guarantees that the cumulative to_be_acquired_area across ALL active proposals
-- cannot exceed the physical gross cadastral plot area in master.land_plot(total_ror_area).

CREATE OR REPLACE FUNCTION acquisition.chk_cross_proposal_plot_capacity()
RETURNS TRIGGER AS $$
DECLARE
    v_total_ror_area NUMERIC(12, 4);
    v_total_scheduled_area NUMERIC(12, 4) := 0.0000;
BEGIN
    IF NEW.plot_id IS NOT NULL AND NEW.del_ts IS NULL AND 
       NEW.acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED', 'DROPPED') THEN
        
        SELECT total_ror_area INTO v_total_ror_area
        FROM master.land_plot
        WHERE plot_id = NEW.plot_id AND del_ts IS NULL;

        IF v_total_ror_area IS NOT NULL AND v_total_ror_area > 0 THEN
            SELECT COALESCE(SUM(to_be_acquired_area), 0.0000) INTO v_total_scheduled_area
            FROM acquisition.plot_schedule
            WHERE plot_id = NEW.plot_id
              AND del_ts IS NULL
              AND acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED', 'DROPPED')
              AND schedule_id <> COALESCE(NEW.schedule_id, 0);

            IF (v_total_scheduled_area + NEW.to_be_acquired_area) > (v_total_ror_area + 0.0001) THEN
                RAISE EXCEPTION 'Cross-Proposal Over-Acquisition Violation (BR-9/BR-30): Total scheduled acquisition across all proposals (% Ac) exceeds gross plot area (% Ac) on plot_id %',
                    (v_total_scheduled_area + NEW.to_be_acquired_area), v_total_ror_area, NEW.plot_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cross_proposal_plot_capacity ON acquisition.plot_schedule;
CREATE TRIGGER trg_cross_proposal_plot_capacity
BEFORE INSERT OR UPDATE OF plot_id, to_be_acquired_area, acq_status, del_ts
ON acquisition.plot_schedule
FOR EACH ROW
EXECUTE FUNCTION acquisition.chk_cross_proposal_plot_capacity();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 6: DUPLICATE COMPENSATION & DISBURSEMENT CEILING GUARDS
-- ─────────────────────────────────────────────────────────────────────────────────────────
-- Context: `disbursement.order_line` ALREADY carries `@unique(map: "uq_dol_once")` on 
-- `payroll_line_id`, which physically prevents disbursing a single payroll line twice.
-- The trigger below guarantees that the disbursed line amount cannot exceed the determined award.

CREATE OR REPLACE FUNCTION disbursement.chk_order_line_amount_vs_award()
RETURNS TRIGGER AS $$
DECLARE
    v_total_award NUMERIC(15, 2);
BEGIN
    IF NEW.payroll_line_id IS NOT NULL AND NEW.source_module = 'COMPENSATION_PAYROLL' THEN
        SELECT total_award INTO v_total_award
        FROM payroll.compensation_payroll_line
        WHERE id = NEW.payroll_line_id;

        IF v_total_award IS NOT NULL THEN
            IF NEW.amount > (v_total_award + 0.01) THEN
                RAISE EXCEPTION 'Statutory Award Overdraw (BR-3): Disbursement order line amount (₹%) exceeds determined compensation award (₹%) on payroll line %',
                    NEW.amount, v_total_award, NEW.payroll_line_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_order_line_amount_vs_award ON disbursement.order_line;
CREATE TRIGGER trg_order_line_amount_vs_award
BEFORE INSERT OR UPDATE OF amount, payroll_line_id, source_module
ON disbursement.order_line
FOR EACH ROW
EXECUTE FUNCTION disbursement.chk_order_line_amount_vs_award();

-- 6.2 Prevent Duplicate Reversals on disbursement.form_d_ledger (BR-6)
CREATE OR REPLACE FUNCTION disbursement.chk_prevent_double_reversal()
RETURNS TRIGGER AS $$
BEGIN
    -- Idempotency key prefix 'REV:' denotes an append-only reversal ledger row
    IF NEW.idempotency_key LIKE 'REV:%' THEN
        IF EXISTS (
            SELECT 1 
            FROM disbursement.form_d_ledger
            WHERE idempotency_key = NEW.idempotency_key
              AND entry_id <> COALESCE(NEW.entry_id, '')
        ) THEN
            RAISE EXCEPTION 'Double Reversal Rejected (BR-6): Reversal entry % already exists in Form-D financial ledger',
                NEW.idempotency_key;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_double_reversal ON disbursement.form_d_ledger;
CREATE TRIGGER trg_prevent_double_reversal
BEFORE INSERT
ON disbursement.form_d_ledger
FOR EACH ROW
EXECUTE FUNCTION disbursement.chk_prevent_double_reversal();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 7: SELF-VERIFYING ASSERTION BLOCK
-- ─────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    v_idx_count INT;
    v_chk_count INT;
    v_trg_count INT;
BEGIN
    -- Verify Index
    SELECT COUNT(*) INTO v_idx_count
    FROM pg_indexes
    WHERE indexname = 'uq_acq_proposal_deed_reg_no';
    IF v_idx_count < 1 THEN
        RAISE EXCEPTION 'M99 Verification Failed: Expected index uq_acq_proposal_deed_reg_no not found';
    END IF;

    -- Verify Check Constraints
    SELECT COUNT(*) INTO v_chk_count
    FROM pg_constraint con
    JOIN pg_namespace n ON n.oid = con.connamespace
    WHERE con.conname IN (
        'chk_acq_proposal_deed_non_empty',
        'chk_cpl_mathematical_closure',
        'chk_order_component_sum',
        'chk_rnr_payroll_line_amounts'
    );
    IF v_chk_count < 4 THEN
        RAISE EXCEPTION 'M99 Verification Failed: Expected 4 check constraints, found %', v_chk_count;
    END IF;

    -- Verify Triggers
    SELECT COUNT(DISTINCT t.tgname) INTO v_trg_count
    FROM pg_trigger t
    WHERE t.tgname IN (
        'trg_nominee_candidate_not_appointed',
        'trg_project_job_quota_limit',
        'trg_chk_application_project_job_quota',
        'trg_form_i_claim_plots_sync',
        'trg_cross_proposal_plot_capacity',
        'trg_order_line_amount_vs_award',
        'trg_prevent_double_reversal'
    ) AND NOT t.tgisinternal;
    IF v_trg_count < 7 THEN
        RAISE EXCEPTION 'M99 Verification Failed: Expected 7 triggers, found %', v_trg_count;
    END IF;

    RAISE NOTICE '====================================================================';
    RAISE NOTICE 'M99 VERIFICATION SUCCESSFUL:';
    RAISE NOTICE '  - Direct Purchase Deed Index (uq_acq_proposal_deed_reg_no) verified';
    RAISE NOTICE '  - Sanctioned Project Employment Quotas (proj_cd) dual-guarded';
    RAISE NOTICE '  - Compensation & Order Arithmetic Closure constraints active';
    RAISE NOTICE '  - Cross-Proposal Land Over-Acquisition prevention active';
    RAISE NOTICE '  - Early Nominee Pooling Appointment Gate active';
    RAISE NOTICE '  - Single Disbursement per Award Ceiling active';
    RAISE NOTICE '  - All 4 check constraints and 7 database triggers installed cleanly';
    RAISE NOTICE '====================================================================';
END $$;

COMMIT;
