-- =========================================================================================
-- COALRR MIGRATION: CADASTRE, OWNER & BENEFIT OVER-ALLOCATION AND DUPLICATE GUARDS
-- Migration File: db/migrations/M98_add_plot_owner_area_duplicate_guards.sql
-- Modules: M2 (Land Acquisition Cadastre), M3 (Claims & Share Register),
--          M9/M10 (Nominee Pooling & Employment), M4/M8 (Disbursement & Entitlement Ledger)
-- Invariant Targets: BR-1, BR-2, BR-9, BR-10, BR-14, BR-30, BR-31, BR-32, BR-33, BR-52, BR-53
-- Protocol Compliance: DEC-1, DEC-2, DEC-6, DEC-17, AGENTS.md (SQL Delivery Preference)
-- =========================================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 1: MASTER CADASTRE & PLOT DEDUPLICATION (master.land_plot, master.khatian_plot, master.land_owner)
-- ─────────────────────────────────────────────────────────────────────────────────────────

-- 1.1 Normalized Partial Unique Index on master.land_plot
-- Guarantees case-insensitive and trimmed uniqueness for active plots within a Mouza.
CREATE UNIQUE INDEX IF NOT EXISTS uq_land_plot_clean
ON master.land_plot (
    mouza_lgd,
    UPPER(TRIM(plot_ty)),
    UPPER(TRIM(plot_number)),
    UPPER(TRIM(COALESCE(bata_no, '')))
)
WHERE (del_ts IS NULL);

-- 1.2 Non-negative RoR Area check constraint on master.land_plot
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_land_plot_ror_area_positive'
    ) THEN
        ALTER TABLE master.land_plot
        ADD CONSTRAINT chk_land_plot_ror_area_positive
        CHECK (total_ror_area >= 0.0000);
    END IF;
END $$;

-- 1.3 Trigger on master.khatian_plot: Prevent Plot Over-Allocation across Multiple Khatians
-- Guarantees that the cumulative plot share acres across all khatians claiming this plot
-- does not exceed the gross cadastral plot area in master.land_plot(total_ror_area).
CREATE OR REPLACE FUNCTION master.chk_khatian_plot_total_area_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_total_ror_area NUMERIC(12, 4);
    v_existing_shares NUMERIC(12, 4) := 0.0000;
BEGIN
    IF NEW.plot_id IS NOT NULL THEN
        SELECT total_ror_area INTO v_total_ror_area
        FROM master.land_plot
        WHERE plot_id = NEW.plot_id AND del_ts IS NULL;

        IF v_total_ror_area IS NOT NULL AND v_total_ror_area > 0 THEN
            SELECT COALESCE(SUM(plot_share_acres), 0.0000) INTO v_existing_shares
            FROM master.khatian_plot
            WHERE plot_id = NEW.plot_id
              AND khatian_plot_id <> COALESCE(NEW.khatian_plot_id, '00000000-0000-0000-0000-000000000000'::uuid);

            IF (v_existing_shares + NEW.plot_share_acres) > (v_total_ror_area + 0.0001) THEN
                RAISE EXCEPTION 'Statutory Invariant Violation (BR-30/BR-52): Total khatian plot allocations (% Ac) exceed plot gross RoR area (% Ac) on plot_id %',
                    (v_existing_shares + NEW.plot_share_acres), v_total_ror_area, NEW.plot_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_khatian_plot_total_area_limit ON master.khatian_plot;
CREATE TRIGGER trg_khatian_plot_total_area_limit
BEFORE INSERT OR UPDATE OF plot_id, plot_share_acres
ON master.khatian_plot
FOR EACH ROW
EXECUTE FUNCTION master.chk_khatian_plot_total_area_limit();

-- 1.4 Data Remediation for Synthetic Legacy Landowner Hashes (63-char fix)
-- Existing synthetic seed records (owners 9 through 19) were generated with 63 hex digits
-- instead of 64 digits. Pad them cleanly with a trailing '0' to make them 64-hex SHA-256 compliant.
UPDATE master.land_owner
SET pan_hash = RPAD(btrim(pan_hash), 64, '0')
WHERE pan_hash IS NOT NULL 
  AND length(btrim(pan_hash)) = 63 
  AND btrim(pan_hash) ~ '^[a-fA-F0-9]{63}$';

UPDATE claims.share_register
SET pan_hash = RPAD(btrim(pan_hash), 64, '0')
WHERE pan_hash IS NOT NULL 
  AND length(btrim(pan_hash)) = 63 
  AND btrim(pan_hash) ~ '^[a-fA-F0-9]{63}$';

-- 1.5 Strict PAN Hash Format and Non-Empty Name Constraints on master.land_owner (BR-14)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_land_owner_pan_hash_format'
    ) THEN
        ALTER TABLE master.land_owner
        ADD CONSTRAINT chk_land_owner_pan_hash_format
        CHECK (pan_hash IS NULL OR btrim(pan_hash) ~ '^[a-fA-F0-9]{64}$');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_land_owner_name_non_empty'
    ) THEN
        ALTER TABLE master.land_owner
        ADD CONSTRAINT chk_land_owner_name_non_empty
        CHECK (length(btrim(full_name)) > 0);
    END IF;
END $$;

-- 1.6 Normalized Case-Insensitive Unique Index on master.land_owner PAN Hash
CREATE UNIQUE INDEX IF NOT EXISTS uq_land_owner_pan_hash_lower
ON master.land_owner (LOWER(pan_hash))
WHERE (pan_hash IS NOT NULL);


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 2: ACQUISITION PROPOSAL CADASTRE (acquisition.plot_schedule, plot_schedule_land_type)
-- ─────────────────────────────────────────────────────────────────────────────────────────

-- 2.1 Prevent duplicate scheduling of the same physical cadastral plot in an active proposal
CREATE UNIQUE INDEX IF NOT EXISTS uq_plot_schedule_proposal_plot_id
ON acquisition.plot_schedule (proposal_id, plot_id)
WHERE (
    plot_id IS NOT NULL AND 
    del_ts IS NULL AND 
    acq_status NOT IN ('CANCELLED', 'WITHDRAWN', 'CLOSED', 'DROPPED')
);

-- 2.2 Enforce Annexure Capacity Gate on acquisition.plot_schedule (BR-9, BR-33)
-- to_be_acquired_area + previously_purchased_area cannot exceed total_ror_area
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_plot_schedule_area_capacity'
    ) THEN
        ALTER TABLE acquisition.plot_schedule
        ADD CONSTRAINT chk_plot_schedule_area_capacity
        CHECK (
            to_be_acquired_area > 0.0000 AND 
            (to_be_acquired_area + previously_purchased_area) <= (total_ror_area + 0.0001)
        );
    END IF;
END $$;

-- 2.3 Non-negative and positive area checks on acquisition.plot_schedule_land_type
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_pslt_area_to_acquire_non_negative'
    ) THEN
        ALTER TABLE acquisition.plot_schedule_land_type
        ADD CONSTRAINT chk_pslt_area_to_acquire_non_negative
        CHECK (area_to_acquire >= 0.0000);
    END IF;
END $$;

-- 2.4 Trigger on acquisition.plot_schedule_land_type:
-- Prevent breakdown land-type acquired areas from exceeding the parent plot schedule to_be_acquired_area
CREATE OR REPLACE FUNCTION acquisition.chk_plot_schedule_land_type_area_limit()
RETURNS TRIGGER AS $$
DECLARE
    v_to_be_acquired NUMERIC(12, 4);
    v_existing_land_type_area NUMERIC(12, 4) := 0.0000;
BEGIN
    IF NEW.schedule_id IS NOT NULL THEN
        SELECT to_be_acquired_area INTO v_to_be_acquired
        FROM acquisition.plot_schedule
        WHERE schedule_id = NEW.schedule_id AND del_ts IS NULL;

        IF v_to_be_acquired IS NOT NULL THEN
            SELECT COALESCE(SUM(area_to_acquire), 0.0000) INTO v_existing_land_type_area
            FROM acquisition.plot_schedule_land_type
            WHERE schedule_id = NEW.schedule_id
              AND schedule_land_type_id <> COALESCE(NEW.schedule_land_type_id, 0);

            IF (v_existing_land_type_area + NEW.area_to_acquire) > (v_to_be_acquired + 0.0001) THEN
                RAISE EXCEPTION 'Statutory Invariant Violation (BR-9): Cumulative land-type acquired area (% Ac) exceeds plot schedule to_be_acquired_area (% Ac) on schedule_id %',
                    (v_existing_land_type_area + NEW.area_to_acquire), v_to_be_acquired, NEW.schedule_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_plot_schedule_land_type_area_limit ON acquisition.plot_schedule_land_type;
CREATE TRIGGER trg_plot_schedule_land_type_area_limit
BEFORE INSERT OR UPDATE OF schedule_id, area_to_acquire
ON acquisition.plot_schedule_land_type
FOR EACH ROW
EXECUTE FUNCTION acquisition.chk_plot_schedule_land_type_area_limit();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 3: CLAIMS & SHARE REGISTER INTEGRITY (claims.share_register, form_i_claim, form_i_claim_plot)
-- ─────────────────────────────────────────────────────────────────────────────────────────

-- 3.1 Unlinked Share Register Owner Uniqueness (Pre-materialized Direct Purchase / Manual intake)
CREATE UNIQUE INDEX IF NOT EXISTS uq_share_register_unlinked_owner
ON claims.share_register (proposal_id, schedule_id, owner_id)
WHERE (
    share_id IS NULL AND 
    owner_id IS NOT NULL AND 
    share_status NOT IN ('CANCELLED', 'SUPERSEDED')
);

-- 3.2 Dept / Institutional Land Slice Deduplication
CREATE UNIQUE INDEX IF NOT EXISTS uq_share_register_dept_slice
ON claims.share_register (proposal_id, schedule_id, dept_code)
WHERE (
    owner_type IN ('GOVT_DEPARTMENT', 'FOREST_DEPARTMENT') AND 
    dept_code IS NOT NULL AND 
    share_status NOT IN ('CANCELLED', 'SUPERSEDED')
);

-- 3.3 Exactly one active Form-I Claim per Share Register Slice
CREATE UNIQUE INDEX IF NOT EXISTS uq_form_i_claim_active_share_reg
ON claims.form_i_claim (share_reg_id)
WHERE (
    share_reg_id IS NOT NULL AND 
    state NOT IN ('Rejected', 'Withdrawn', 'CANCELLED')
);

-- 3.4 Non-negative claimed acreage on claims.form_i_claim
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_fic_own_share_non_negative'
    ) THEN
        ALTER TABLE claims.form_i_claim
        ADD CONSTRAINT chk_fic_own_share_non_negative
        CHECK (own_share_acres IS NULL OR own_share_acres >= 0.0000);
    END IF;
END $$;

-- 3.5 Deduplication of plot holdings inside a single Form-I claim
CREATE UNIQUE INDEX IF NOT EXISTS uq_form_i_claim_plot_share
ON claims.form_i_claim_plot (form_i_claim_id, share_reg_id)
WHERE (share_reg_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_form_i_claim_plot_unlinked_plot
ON claims.form_i_claim_plot (form_i_claim_id, plot_id)
WHERE (plot_id IS NOT NULL AND share_reg_id IS NULL);

-- 3.6 Positive claimed area check on claims.form_i_claim_plot
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_fcp_own_share_positive'
    ) THEN
        ALTER TABLE claims.form_i_claim_plot
        ADD CONSTRAINT chk_fcp_own_share_positive
        CHECK (own_share_acres > 0.0000);
    END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 4: EMPLOYMENT NOMINEE POOLING & BR-2 XOR INVARIANT HARDENING
-- ─────────────────────────────────────────────────────────────────────────────────────────

-- 4.1 Enforce positive contribution acreage on employment.nominee_pool_contribution
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_npc_share_acres_positive'
    ) THEN
        ALTER TABLE employment.nominee_pool_contribution
        ADD CONSTRAINT chk_npc_share_acres_positive
        CHECK (share_acres > 0.0000);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_nominee_pool_acreage_non_negative'
    ) THEN
        ALTER TABLE employment.nominee_pool
        ADD CONSTRAINT chk_nominee_pool_acreage_non_negative
        CHECK (pooled_acreage >= 0.0000);
    END IF;
END $$;

-- 4.2 Comprehensive Nominee Pool Contribution Guard:
--   a) Prevents double-pledging a share across multiple active pools
--   b) Enforces BR-2 XOR: Rejects shares already exhausted for monetary compensation
--   c) Enforces Area Bounding: Contributed acreage cannot exceed the registered share acreage
CREATE OR REPLACE FUNCTION employment.fn_check_nominee_share_unique()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_legal_share_acres NUMERIC(12, 4);
    v_share_status VARCHAR(20);
BEGIN
    IF NEW.status <> 'REVOKED' THEN
        -- A. Anti-Double Pooling: Ensure share_reg_id is not already pledged in another active pool
        IF EXISTS (
            SELECT 1
            FROM employment.nominee_pool_contribution
            WHERE share_reg_id = NEW.share_reg_id
              AND status <> 'REVOKED'
              AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
        ) THEN
            RAISE EXCEPTION 'STATUTORY_VIOLATION: Share % is already pledged to another active or consumed nominee pool', NEW.share_reg_id;
        END IF;

        -- B. BR-2 XOR Monetary Entitlement Burn: Reject if monetary compensation was accepted
        SELECT sr.share_status, ks.share_acres INTO v_share_status, v_legal_share_acres
        FROM claims.share_register sr
        LEFT JOIN master.khatian_share ks ON ks.share_id = sr.share_id
        WHERE sr.share_reg_id = NEW.share_reg_id;

        IF v_share_status IN ('EXHAUSTED_MONETARY', 'CANCELLED') THEN
            RAISE EXCEPTION 'Statutory Invariant Violation (BR-2 XOR): Share % has status % (monetary compensation exhausted) and cannot be pledged for employment',
                NEW.share_reg_id, v_share_status;
        END IF;

        IF EXISTS (
            SELECT 1 FROM disbursement.entitlement_ledger
            WHERE share_reg_id = NEW.share_reg_id
              AND delta_type = 'AREA_EXHAUSTED_MONETARY'
        ) THEN
            RAISE EXCEPTION 'Statutory Invariant Violation (BR-2 XOR): Share % has an active AREA_EXHAUSTED_MONETARY ledger record and cannot be pledged for employment',
                NEW.share_reg_id;
        END IF;

        -- C. Over-Allocation Prevention: Pledged acreage cannot exceed registered legal share
        IF v_legal_share_acres IS NOT NULL AND v_legal_share_acres > 0 THEN
            IF NEW.share_acres > (v_legal_share_acres + 0.0001) THEN
                RAISE EXCEPTION 'Statutory Invariant Violation (BR-10/BR-52): Pledged acreage (% Ac) exceeds registered share limit (% Ac) for share %',
                    NEW.share_acres, v_legal_share_acres, NEW.share_reg_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chk_nominee_pool_share_unique ON employment.nominee_pool_contribution;
CREATE TRIGGER trg_chk_nominee_pool_share_unique
BEFORE INSERT OR UPDATE OF share_reg_id, share_acres, status
ON employment.nominee_pool_contribution
FOR EACH ROW
EXECUTE FUNCTION employment.fn_check_nominee_share_unique();


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 5: DISBURSEMENT LEDGER & ENTITLEMENT INTEGRITY (disbursement.order, entitlement_ledger)
-- ─────────────────────────────────────────────────────────────────────────────────────────

-- 5.1 Enforce non-negative amounts on disbursement.order
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_do_amounts_valid'
    ) THEN
        ALTER TABLE disbursement.order
        ADD CONSTRAINT chk_do_amounts_valid
        CHECK (
            total_amount >= 0.00 AND 
            COALESCE(amount_land, 0.00) >= 0.00 AND 
            COALESCE(amount_rnr, 0.00) >= 0.00
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_dol_amount_positive'
    ) THEN
        ALTER TABLE disbursement.order_line
        ADD CONSTRAINT chk_dol_amount_positive
        CHECK (amount > 0.00);
    END IF;
END $$;

-- 5.2 Unique XOR Burn Entry per Share in Entitlement Ledger (BR-2, BR-6)
CREATE UNIQUE INDEX IF NOT EXISTS uq_entitlement_ledger_share_burn
ON disbursement.entitlement_ledger (share_reg_id, delta_type)
WHERE (
    share_reg_id IS NOT NULL AND 
    delta_type IN ('AREA_EXHAUSTED_MONETARY', 'JOB_CONSUMED')
);


-- ─────────────────────────────────────────────────────────────────────────────────────────
-- PART 6: SELF-VERIFYING ASSERTION BLOCK
-- ─────────────────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    v_idx_count INT;
    v_chk_count INT;
    v_trg_count INT;
BEGIN
    -- Verify Indexes
    SELECT COUNT(*) INTO v_idx_count
    FROM pg_indexes
    WHERE indexname IN (
        'uq_land_plot_clean',
        'uq_land_owner_pan_hash_lower',
        'uq_plot_schedule_proposal_plot_id',
        'uq_share_register_unlinked_owner',
        'uq_share_register_dept_slice',
        'uq_form_i_claim_active_share_reg',
        'uq_form_i_claim_plot_share',
        'uq_form_i_claim_plot_unlinked_plot',
        'uq_entitlement_ledger_share_burn'
    );
    IF v_idx_count < 9 THEN
        RAISE EXCEPTION 'M98 Verification Failed: Expected 9 unique indexes, found %', v_idx_count;
    END IF;

    -- Verify Check Constraints
    SELECT COUNT(*) INTO v_chk_count
    FROM pg_constraint con
    JOIN pg_namespace n ON n.oid = con.connamespace
    WHERE con.conname IN (
        'chk_land_plot_ror_area_positive',
        'chk_land_owner_pan_hash_format',
        'chk_land_owner_name_non_empty',
        'chk_plot_schedule_area_capacity',
        'chk_pslt_area_to_acquire_non_negative',
        'chk_fic_own_share_non_negative',
        'chk_fcp_own_share_positive',
        'chk_npc_share_acres_positive',
        'chk_nominee_pool_acreage_non_negative',
        'chk_do_amounts_valid',
        'chk_dol_amount_positive'
    );
    IF v_chk_count < 11 THEN
        RAISE EXCEPTION 'M98 Verification Failed: Expected 11 check constraints, found %', v_chk_count;
    END IF;

    -- Verify Triggers
    SELECT COUNT(DISTINCT t.tgname) INTO v_trg_count
    FROM pg_trigger t
    WHERE t.tgname IN (
        'trg_khatian_plot_total_area_limit',
        'trg_plot_schedule_land_type_area_limit',
        'trg_chk_nominee_pool_share_unique'
    ) AND NOT t.tgisinternal;
    IF v_trg_count < 3 THEN
        RAISE EXCEPTION 'M98 Verification Failed: Expected 3 triggers, found %', v_trg_count;
    END IF;

    RAISE NOTICE '====================================================================';
    RAISE NOTICE 'M98 VERIFICATION SUCCESSFUL:';
    RAISE NOTICE '  - 9 Partial/Unique Indexes created/verified';
    RAISE NOTICE '  - 11 Data-integrity CHECK constraints installed';
    RAISE NOTICE '  - 3 Cross-table validation TRIGGERS active';
    RAISE NOTICE '  - Anti-duplicate plots, owners, shares, and XOR guards fully locked';
    RAISE NOTICE '====================================================================';
END $$;

COMMIT;
