-- ==============================================================================
-- COALRR ENTERPRISE PIPELINE SEED: DEMO CROSS-MODULE INTEGRATION & STAGE TEST FIXTURES
-- Target Proposal: 235d4791-928f-4cc7-a3f7-9100096013dc (ECL/4101/4103/0001/ACQ/0001)
-- Target Project:  19410141030001 (Bankola CoalMine OCP Phase-I, Area 4101, Mine 4103)
-- Master Mouza:    30501108 (KOTALSHOLE / Bankola Area, J.L. No. 108, State LGD 19, Dist LGD 305)
-- Invariants:      BR-1, BR-2, BR-3, BR-4, BR-6, BR-9, BR-10, BR-13, BR-14, BR-16, BR-17, BR-19, BR-27, BR-46, DEC-36
-- New M91 Guards:  uq_khatian_mouza_no_type, uq_plot_schedule_mouza_plot_active,
--                  uq_share_register_active_slice, master.trg_khatian_share_aggregate_limit,
--                  claims.trg_share_register_plot_area_limit, uq_compensation_payroll_line_share,
--                  uq_paf_family_proj_pan_active, uq_colony_plot_allotment, uq_rnr_plot_allotment_paf
--
-- Operational Stages & Test Scenarios Provided for Manual Module Testing:
--   Stage 1 (M2 -> M3 Ready): Approved Plot Schedule 19305011081201 (Plot 201, 2.0000 Ac) ready for Joint Survey & Claims
--   Stage 2 (M3 -> M4 Ready): Title-Verified Schedule 19305011081202 (Plot 202, 1.8000 Ac) ready for Compensation Award
--   Stage 3 (M4 -> M5 Ready): Sanctioned Award Schedule 19305011081203 (Plot 203, 1.2500 Ac) ready for Field Possession & Form-IV
--   Stage 4 (M5 Dispute/Ref): Disputed Schedule 19305011081204 (Plot 204, 2.5000 Ac) ready for Section 64 Tribunal Court Reference
--   Stage 5 (M6 -> M7 Ready): Displaced PAF Homestead on Plot 205 (19305011081205, 1.0000 Ac) ready for R&R Payroll & Colony Allotment
--   Stage 6 (M7 -> M8 Ready): Finance-Approved Order ready for RTGS Execution & Form-D Ledger (Plot 203, DO-2026-0002)
--   Stage 7 (End-to-End M10): Full Verified Pipeline for Ramesh Kumar Sahoo (Plots 101 + 102, 2.2500 Ac Nominee Appointment)
--   Stage 8 (M2/M3 Subdivided Bata): Subdivided Bata Plot 206/1 (193050110812061, 1.2000 Ac, Goutam Roy) for Cadastral Split & Joint Survey
--   Stage 9 (Annexure C Validation): Partial Acquisition on Plot 207 (19305011081207, 3.5000 Ac RoR, 0.5000 Ac Prev, 1.5000 Ac Acq, Tapas Sen) for B+C=T Invariant
--   Stage 10 (Multi-Owner Tenancy): Tenancy Distribution on Plot 208 (19305011081208, 3.0000 Ac, Sunita 1.2Ac Claimed, Kalyan 1.05Ac Unclaimed, Madhumita 0.75Ac Employment Opted)
--   Stage 11 (M4 Section 30 Award): Multi-Asset Valuation on Plot 209 (19305011081209, 1.5000 Ac, Pradip Chatterjee, Land ₹30L + Assets ₹5L + Solatium ₹35L + Escalation ₹7.2L = ₹77.20L in AreaVetting)
--   Stage 12 (M5 Anti-Fraud Rejection Gate): Satellite Freeze Differential on Plot 210 (19305011081210, 1.0000 Ac, Debabrata Banerjee, M5 possession blocked by post-freeze commercial structure flag under BR-17)
--   Stage 13 (M7 Vulnerable ST PAF Grant): Vulnerable ST PAF Resettlement on Plot 211 (19305011081211, 0.8000 Ac, Biren Murmu ST, Special ₹50k Tribal Grant under Sched II Para 7 + House ₹3L)
--   Stage 14 (M9 Real-Time Pooling Unlock): Dynamic Nominee Pooling on Plots 212 & 213 (Plot 212 Kamal Das 1.1Ac Contributed + Plot 213 Sukumar Das 0.95Ac Verified Ready for M9 Live Threshold Unlock)
--   Stage 15 (M8 Direct Purchase Convergence): Registered Sale Deed Payment Order on Plot 214 (19305011081214, 1.5000 Ac, Alok Mukherjee, M8 Payment Order DO-2026-0214 for ₹45L)
-- ==============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Pre-requisite: Resettlement Colony & Plot Allotment Schema Tables (M7)
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS rnr;

CREATE TABLE IF NOT EXISTS rnr.colony (
  colony_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  colony_code     VARCHAR(50) NOT NULL UNIQUE,
  colony_name     VARCHAR(200) NOT NULL,
  proj_cd         VARCHAR(30) REFERENCES master.project(proj_cd),
  mouza_lgd       BIGINT REFERENCES master.mouza(mouza_lgd),
  total_plots     INT NOT NULL DEFAULT 0,
  is_urban        BOOLEAN NOT NULL DEFAULT FALSE,
  status          VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  entry_by        VARCHAR(64) DEFAULT 'system',
  entry_ts        TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rnr.colony_plot (
  id              TEXT PRIMARY KEY,
  colony_code     VARCHAR(50) NOT NULL,
  plot_no         VARCHAR(30) NOT NULL,
  area_sqm        NUMERIC(10,2) NOT NULL DEFAULT 100.00,
  status          VARCHAR(20) NOT NULL DEFAULT 'VACANT',
  allotted_paf_id VARCHAR(64) REFERENCES paf.paf_family(paf_id),
  allotment_ref   VARCHAR(100),
  allotted_at     TIMESTAMP,
  allotted_by     VARCHAR(64),
  possession_status VARCHAR(30) DEFAULT 'PENDING',
  possession_date TIMESTAMP,
  entry_by        VARCHAR(64) DEFAULT 'system',
  entry_ts        TIMESTAMP DEFAULT now(),
  updt_ts         TIMESTAMP,
  CONSTRAINT uq_colony_plot UNIQUE (colony_code, plot_no)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_colony_plot_allotment') THEN
    ALTER TABLE rnr.colony_plot ADD CONSTRAINT uq_colony_plot_allotment UNIQUE (allotted_paf_id);
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS rnr.plot_allotment (
  allotment_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allotment_ref   VARCHAR(100) NOT NULL UNIQUE,
  paf_id          VARCHAR(64) NOT NULL REFERENCES paf.paf_family(paf_id),
  colony_code     VARCHAR(50) NOT NULL,
  plot_no         VARCHAR(30) NOT NULL,
  plot_area_sqm   NUMERIC(10,2) NOT NULL DEFAULT 100.00,
  allotted_at     TIMESTAMP NOT NULL DEFAULT now(),
  allotted_by     VARCHAR(64) DEFAULT 'system',
  status          VARCHAR(30) NOT NULL DEFAULT 'ALLOTTED',
  possession_status VARCHAR(30) DEFAULT 'POSSESSION_GIVEN',
  order_no        VARCHAR(100),
  entry_by        VARCHAR(64) DEFAULT 'system',
  entry_ts        TIMESTAMP DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_rnr_plot_allotment_paf') THEN
    ALTER TABLE rnr.plot_allotment ADD CONSTRAINT uq_rnr_plot_allotment_paf UNIQUE (paf_id);
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- MAIN SEED TRANSACTION BLOCK
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  -- Master Geographic & Proposal Anchors
  v_proposal_id   CONSTANT UUID := '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid;
  v_proj_cd       CONSTANT VARCHAR(30) := '19410141030001';
  v_mouza_lgd     CONSTANT BIGINT := 30501108;
  v_jl_no         CONSTANT VARCHAR(10) := '108';
  v_state_lgd     CONSTANT BIGINT := 19;
  v_district_lgd  CONSTANT BIGINT := 305;
  v_block_lgd     CONSTANT BIGINT := 30501;
  v_acq_mode_id   CONSTANT BIGINT := 1; -- Mode 1 = CBA Act 1957 (or Mode 6 = Direct Purchase)

  -- Landowner Identities
  v_owner_id            CONSTANT UUID := 'b1010001-0000-4000-8000-000000000001'::uuid; -- Ramesh Kumar Sahoo
  v_pan_hash            CONSTANT CHAR(64) := 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef';
  v_pan_last4           CONSTANT VARCHAR(4) := '970K';
  v_paf_id              CONSTANT VARCHAR(64) := '4101847293051640';

  v_savitri_owner_id    CONSTANT UUID := 'b1010001-0000-4000-8000-000000000002'::uuid; -- Savitri Sahoo
  v_savitri_pan_hash    CONSTANT CHAR(64) := 'a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8821';
  v_savitri_pan_last4   CONSTANT VARCHAR(4) := '8821';

  v_nominee_pan_hash    CONSTANT CHAR(64) := 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122'; -- Rajesh Sahoo
  v_nominee_pan_last4   CONSTANT VARCHAR(4) := '1122';

  v_sita_owner_id       CONSTANT UUID := 'b1010001-0000-4000-8000-000000000003'::uuid; -- Sita Devi Mohanty (M3)
  v_sita_pan_hash       CONSTANT CHAR(64) := 'd2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f9312';
  v_sita_pan_last4      CONSTANT VARCHAR(4) := '9312';

  v_bhagirathi_owner_id CONSTANT UUID := 'b1010001-0000-4000-8000-000000000004'::uuid; -- Bhagirathi Behera (M4)
  v_bhagirathi_pan_hash CONSTANT CHAR(64) := 'e2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f6640';
  v_bhagirathi_pan_last4 CONSTANT VARCHAR(4) := '6640';

  v_anjali_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000005'::uuid; -- Anjali Pradhan (M5/M8)
  v_anjali_pan_hash     CONSTANT CHAR(64) := 'f2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f7829';
  v_anjali_pan_last4    CONSTANT VARCHAR(4) := '7829';

  v_bikram_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000006'::uuid; -- Bikram Das (Dispute)
  v_bikram_pan_hash     CONSTANT CHAR(64) := 'a3b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f5511';
  v_bikram_pan_last4    CONSTANT VARCHAR(4) := '5511';

  v_manoranjan_owner_id CONSTANT UUID := 'b1010001-0000-4000-8000-000000000007'::uuid; -- Manoranjan Das (Dispute)
  v_manoranjan_pan_hash CONSTANT CHAR(64) := 'b3b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f5522';
  v_manoranjan_pan_last4 CONSTANT VARCHAR(4) := '5522';

  v_nirmal_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000008'::uuid; -- Nirmal Chandra Mondal (M7 PAF)
  v_nirmal_pan_hash     CONSTANT CHAR(64) := 'c3b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f3344';
  v_nirmal_pan_last4    CONSTANT VARCHAR(4) := '3344';
  v_nirmal_paf_id       CONSTANT VARCHAR(64) := '4101847293051645';

  -- Additional Stage Landowners (Stages 8 to 15)
  v_goutam_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000009'::uuid; -- Goutam Roy (Stage 8 Bata Subdivided)
  v_goutam_pan_hash     CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914401';
  v_goutam_pan_last4    CONSTANT VARCHAR(4) := '4401';

  v_tapas_owner_id      CONSTANT UUID := 'b1010001-0000-4000-8000-000000000010'::uuid; -- Tapas Sen (Stage 9 Annexure C)
  v_tapas_pan_hash      CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914402';
  v_tapas_pan_last4     CONSTANT VARCHAR(4) := '4402';

  v_sunita_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000011'::uuid; -- Sunita Ghosh (Stage 10 Multi-Owner Co-Tenancy)
  v_sunita_pan_hash     CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914403';
  v_sunita_pan_last4    CONSTANT VARCHAR(4) := '4403';

  v_kalyan_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000012'::uuid; -- Kalyan Ghosh (Stage 10 Unclaimed Co-Owner)
  v_kalyan_pan_hash     CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914404';
  v_kalyan_pan_last4    CONSTANT VARCHAR(4) := '4404';

  v_madhumita_owner_id  CONSTANT UUID := 'b1010001-0000-4000-8000-000000000013'::uuid; -- Madhumita Ghosh (Stage 10 Employment Opted)
  v_madhumita_pan_hash  CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914405';
  v_madhumita_pan_last4 CONSTANT VARCHAR(4) := '4405';

  v_pradip_owner_id     CONSTANT UUID := 'b1010001-0000-4000-8000-000000000014'::uuid; -- Pradip Chatterjee (Stage 11 Section 30 Multi-Asset Award)
  v_pradip_pan_hash     CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914406';
  v_pradip_pan_last4    CONSTANT VARCHAR(4) := '4406';

  v_debabrata_owner_id  CONSTANT UUID := 'b1010001-0000-4000-8000-000000000015'::uuid; -- Debabrata Banerjee (Stage 12 Post-Freeze Gate)
  v_debabrata_pan_hash  CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914407';
  v_debabrata_pan_last4 CONSTANT VARCHAR(4) := '4407';

  v_biren_owner_id      CONSTANT UUID := 'b1010001-0000-4000-8000-000000000016'::uuid; -- Biren Murmu (Stage 13 Vulnerable ST PAF)
  v_biren_pan_hash      CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914408';
  v_biren_pan_last4     CONSTANT VARCHAR(4) := '4408';
  v_biren_paf_id        CONSTANT VARCHAR(64) := '4101847293051648';

  v_kamal_owner_id      CONSTANT UUID := 'b1010001-0000-4000-8000-000000000017'::uuid; -- Kamal Das (Stage 14 Pool Contributor 1)
  v_kamal_pan_hash      CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914409';
  v_kamal_pan_last4     CONSTANT VARCHAR(4) := '4409';

  v_sukumar_owner_id    CONSTANT UUID := 'b1010001-0000-4000-8000-000000000018'::uuid; -- Sukumar Das (Stage 14 Pool Contributor 2 Ready)
  v_sukumar_pan_hash    CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914410';
  v_sukumar_pan_last4   CONSTANT VARCHAR(4) := '4410';

  v_alok_owner_id       CONSTANT UUID := 'b1010001-0000-4000-8000-000000000019'::uuid; -- Alok Mukherjee (Stage 15 Direct Purchase Deed)
  v_alok_pan_hash       CONSTANT CHAR(64) := 'd4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80914411';
  v_alok_pan_last4      CONSTANT VARCHAR(4) := '4411';

  v_amit_nominee_pan_hash CONSTANT CHAR(64) := 'e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f80911127701'; -- Amit Das
  v_amit_nominee_pan_last4 CONSTANT VARCHAR(4) := '7701';

  -- Cadastral IDs for Plot 101 (Ramesh Sahoo, 1.5000 ac)
  v_plot_101_no         CONSTANT VARCHAR(30) := '19305011081101';
  v_khatian_101_id      CONSTANT VARCHAR(64) := '305011081101';
  v_kp_101_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000001'::uuid;
  v_share_101_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000001'::uuid;
  v_share_reg_101_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-101';
  v_claim_101_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0001';
  v_claim_plot_101_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0001';
  v_plot_101_id         BIGINT;
  v_schedule_101_id     BIGINT;

  -- Cadastral IDs for Plot 102 (Savitri Sahoo, 0.7500 ac)
  v_plot_102_no         CONSTANT VARCHAR(30) := '19305011081102';
  v_khatian_102_id      CONSTANT VARCHAR(64) := '305011081102';
  v_kp_102_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000002'::uuid;
  v_share_102_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000002'::uuid;
  v_share_reg_102_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-102';
  v_claim_102_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0002';
  v_claim_plot_102_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0002';
  v_plot_102_id         BIGINT;
  v_schedule_102_id     BIGINT;

  -- Cadastral IDs for Stage 1: Plot 201 (Sita Mohanty, 2.0000 ac, M3 Ready)
  v_plot_201_no         CONSTANT VARCHAR(30) := '19305011081201';
  v_khatian_201_id      CONSTANT VARCHAR(64) := '305011081201';
  v_kp_201_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000201'::uuid;
  v_share_201_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000201'::uuid;
  v_share_reg_201_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-201';
  v_plot_201_id         BIGINT;
  v_schedule_201_id     BIGINT;

  -- Cadastral IDs for Stage 2: Plot 202 (Bhagirathi Behera, 1.8000 ac, M4 Ready)
  v_plot_202_no         CONSTANT VARCHAR(30) := '19305011081202';
  v_khatian_202_id      CONSTANT VARCHAR(64) := '305011081202';
  v_kp_202_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000202'::uuid;
  v_share_202_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000202'::uuid;
  v_share_reg_202_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-202';
  v_claim_202_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0202';
  v_claim_plot_202_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0202';
  v_plot_202_id         BIGINT;
  v_schedule_202_id     BIGINT;

  -- Cadastral IDs for Stage 3: Plot 203 (Anjali Pradhan, 1.2500 ac, M5/M8 Ready)
  v_plot_203_no         CONSTANT VARCHAR(30) := '19305011081203';
  v_khatian_203_id      CONSTANT VARCHAR(64) := '305011081203';
  v_kp_203_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000203'::uuid;
  v_share_203_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000203'::uuid;
  v_share_reg_203_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-203';
  v_claim_203_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0203';
  v_claim_plot_203_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0203';
  v_payroll_203_id      CONSTANT VARCHAR(64) := 'PR-PAYROLL-235D-0203';
  v_line_203_id         CONSTANT VARCHAR(64) := 'PR-LINE-235D-0203';
  v_poss_203_id         CONSTANT VARCHAR(64) := 'POSS-2026-BANKOLA-0203';
  v_order_203_id        CONSTANT UUID := 'b1010004-0000-4000-8000-000000000203'::uuid;
  v_order_line_203_id   CONSTANT VARCHAR(64) := 'ORD-LINE-235D-0203';
  v_plot_203_id         BIGINT;
  v_schedule_203_id     BIGINT;

  -- Cadastral IDs for Stage 4: Plot 204 (Dispute / Section 64 Tribunal, 2.5000 ac)
  v_plot_204_no         CONSTANT VARCHAR(30) := '19305011081204';
  v_khatian_204_id      CONSTANT VARCHAR(64) := '305011081204';
  v_kp_204_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000204'::uuid;
  v_share_204_a_id      CONSTANT UUID := 'b1010003-0000-4000-8000-000000000204'::uuid; -- Bikram Das
  v_share_204_b_id      CONSTANT UUID := 'b1010003-0000-4000-8000-000000000205'::uuid; -- Manoranjan Das
  v_share_reg_204_a_id  CONSTANT VARCHAR(64) := 'SR-235D-4101-204A';
  v_share_reg_204_b_id  CONSTANT VARCHAR(64) := 'SR-235D-4101-204B';
  v_claim_204_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0204';
  v_claim_plot_204_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0204';
  v_court_id            CONSTANT UUID := 'c1010002-0000-4000-8000-000000000001'::uuid;
  v_grievance_204_id    CONSTANT VARCHAR(64) := 'GRV-2026-4101-0204';
  v_plot_204_id         BIGINT;
  v_schedule_204_id     BIGINT;

  -- Cadastral IDs for Stage 5: Plot 205 (Nirmal Chandra Mondal, 1.0000 ac, M7 R&R Ready)
  v_plot_205_no         CONSTANT VARCHAR(30) := '19305011081205';
  v_rnr_payroll_205_id  CONSTANT VARCHAR(64) := 'RNR-PR-235D-0205';
  v_rnr_line_205_house_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0205-H';
  v_rnr_line_205_shifting_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0205-S';
  v_rnr_line_205_subsistence_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0205-B';
  v_order_rnr_205_id    CONSTANT UUID := 'b1010004-0000-4000-8000-000000000205'::uuid;
  v_order_line_rnr_205_id CONSTANT VARCHAR(64) := 'ORD-LINE-235D-RNR-0205';
  v_khatian_205_id      CONSTANT VARCHAR(64) := '305011081205';
  v_kp_205_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000205'::uuid;
  v_share_205_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000206'::uuid;
  v_share_reg_205_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-205';
  v_claim_205_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0205';
  v_claim_plot_205_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0205';
  v_paf_asset_205_id    CONSTANT VARCHAR(64) := 'AST-4101-HOMESTEAD-005';
  v_plot_205_id         BIGINT;
  v_schedule_205_id     BIGINT;

  -- Cadastral IDs for Stage 8: Plot 206/1 (Goutam Roy, 1.2000 ac, Subdivided Bata Plot)
  v_plot_206_no         CONSTANT VARCHAR(30) := '193050110812061';
  v_khatian_206_id      CONSTANT VARCHAR(64) := '3050110812061';
  v_kp_206_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000206'::uuid;
  v_share_206_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000207'::uuid;
  v_share_reg_206_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-206';
  v_plot_206_id         BIGINT;
  v_schedule_206_id     BIGINT;

  -- Cadastral IDs for Stage 9: Plot 207 (Tapas Sen, 3.5000 ac RoR, 1.5000 ac Acq, Annexure C Partial Acq)
  v_plot_207_no         CONSTANT VARCHAR(30) := '19305011081207';
  v_khatian_207_id      CONSTANT VARCHAR(64) := '305011081207';
  v_kp_207_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000207'::uuid;
  v_share_207_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000208'::uuid;
  v_share_reg_207_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-207';
  v_plot_207_id         BIGINT;
  v_schedule_207_id     BIGINT;

  -- Cadastral IDs for Stage 10: Plot 208 (Multi-Owner Tenancy Distribution, 3.0000 ac)
  v_plot_208_no         CONSTANT VARCHAR(30) := '19305011081208';
  v_khatian_208_id      CONSTANT VARCHAR(64) := '305011081208';
  v_kp_208_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000208'::uuid;
  v_share_208_a_id      CONSTANT UUID := 'b1010003-0000-4000-8000-000000000209'::uuid; -- Sunita Ghosh (1.2000 ac, Claimed)
  v_share_208_b_id      CONSTANT UUID := 'b1010003-0000-4000-8000-000000000210'::uuid; -- Kalyan Ghosh (1.0500 ac, Unclaimed)
  v_share_208_c_id      CONSTANT UUID := 'b1010003-0000-4000-8000-000000000211'::uuid; -- Madhumita Ghosh (0.7500 ac, Emp Opted)
  v_share_reg_208_a_id  CONSTANT VARCHAR(64) := 'SR-235D-4101-208A';
  v_share_reg_208_b_id  CONSTANT VARCHAR(64) := 'SR-235D-4101-208B';
  v_share_reg_208_c_id  CONSTANT VARCHAR(64) := 'SR-235D-4101-208C';
  v_claim_208_a_id      CONSTANT VARCHAR(36) := 'CLM-2026-4101-0208A';
  v_claim_plot_208_a_id CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0208A';
  v_claim_208_c_id      CONSTANT VARCHAR(36) := 'CLM-2026-4101-0208C';
  v_claim_plot_208_c_id CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0208C';
  v_plot_208_id         BIGINT;
  v_schedule_208_id     BIGINT;

  -- Cadastral IDs for Stage 11: Plot 209 (Pradip Chatterjee, 1.5000 ac, Section 30 Multi-Asset Valuation)
  v_plot_209_no         CONSTANT VARCHAR(30) := '19305011081209';
  v_khatian_209_id      CONSTANT VARCHAR(64) := '305011081209';
  v_kp_209_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000209'::uuid;
  v_share_209_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000212'::uuid;
  v_share_reg_209_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-209';
  v_claim_209_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0209';
  v_claim_plot_209_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0209';
  v_payroll_209_id      CONSTANT VARCHAR(64) := 'PR-PAYROLL-235D-0209';
  v_line_209_id         CONSTANT VARCHAR(64) := 'PR-LINE-235D-0209';
  v_plot_209_id         BIGINT;
  v_schedule_209_id     BIGINT;

  -- Cadastral IDs for Stage 12: Plot 210 (Debabrata Banerjee, 1.0000 ac, M5 Post-Freeze Rejection Gate)
  v_plot_210_no         CONSTANT VARCHAR(30) := '19305011081210';
  v_khatian_210_id      CONSTANT VARCHAR(64) := '305011081210';
  v_kp_210_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000210'::uuid;
  v_share_210_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000213'::uuid;
  v_share_reg_210_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-210';
  v_claim_210_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0210';
  v_claim_plot_210_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0210';
  v_poss_210_id         CONSTANT VARCHAR(64) := 'POSS-2026-BANKOLA-0210';
  v_plot_210_id         BIGINT;
  v_schedule_210_id     BIGINT;

  -- Cadastral IDs for Stage 13: Plot 211 (Biren Murmu ST, 0.8000 ac, M7 Vulnerable Tribal PAF Grant)
  v_plot_211_no         CONSTANT VARCHAR(30) := '19305011081211';
  v_khatian_211_id      CONSTANT VARCHAR(64) := '305011081211';
  v_kp_211_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000211'::uuid;
  v_share_211_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000214'::uuid;
  v_share_reg_211_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-211';
  v_claim_211_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0211';
  v_claim_plot_211_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0211';
  v_paf_asset_211_id    CONSTANT VARCHAR(64) := 'AST-4101-HOMESTEAD-011';
  v_rnr_payroll_211_id  CONSTANT VARCHAR(64) := 'RNR-PR-235D-0211';
  v_rnr_line_211_house_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0211-H';
  v_rnr_line_211_tribal_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0211-T';
  v_plot_211_id         BIGINT;
  v_schedule_211_id     BIGINT;

  -- Cadastral IDs for Stage 14: Plots 212 & 213 (Kamal Das 1.1000 ac & Sukumar Das 0.9500 ac, M9 Pooling)
  v_plot_212_no         CONSTANT VARCHAR(30) := '19305011081212';
  v_khatian_212_id      CONSTANT VARCHAR(64) := '305011081212';
  v_kp_212_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000212'::uuid;
  v_share_212_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000215'::uuid;
  v_share_reg_212_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-212';
  v_claim_212_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0212';
  v_claim_plot_212_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0212';
  v_plot_212_id         BIGINT;
  v_schedule_212_id     BIGINT;

  v_plot_213_no         CONSTANT VARCHAR(30) := '19305011081213';
  v_khatian_213_id      CONSTANT VARCHAR(64) := '305011081213';
  v_kp_213_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000213'::uuid;
  v_share_213_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000216'::uuid;
  v_share_reg_213_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-213';
  v_claim_213_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0213';
  v_claim_plot_213_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0213';
  v_plot_213_id         BIGINT;
  v_schedule_213_id     BIGINT;

  v_pool_das_id         CONSTANT UUID := 'e1010001-0000-4000-8000-000000000002'::uuid;
  v_contrib_das_1_id    CONSTANT UUID := 'e1010002-0000-4000-8000-000000000003'::uuid;

  -- Cadastral IDs for Stage 15: Plot 214 (Alok Mukherjee, 1.5000 ac, M8 Direct Purchase Payment Order)
  v_plot_214_no         CONSTANT VARCHAR(30) := '19305011081214';
  v_khatian_214_id      CONSTANT VARCHAR(64) := '305011081214';
  v_kp_214_id           CONSTANT UUID := 'b1010002-0000-4000-8000-000000000214'::uuid;
  v_share_214_id        CONSTANT UUID := 'b1010003-0000-4000-8000-000000000217'::uuid;
  v_share_reg_214_id    CONSTANT VARCHAR(64) := 'SR-235D-4101-214';
  v_claim_214_id        CONSTANT VARCHAR(36) := 'CLM-2026-4101-0214';
  v_claim_plot_214_id   CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0214';
  v_payroll_214_id      CONSTANT VARCHAR(64) := 'PR-PAYROLL-235D-0214';
  v_line_214_id         CONSTANT VARCHAR(64) := 'PR-LINE-235D-0214';
  v_order_214_id        CONSTANT UUID := 'b1010004-0000-4000-8000-000000000214'::uuid;
  v_order_line_214_id   CONSTANT VARCHAR(64) := 'ORD-LINE-235D-0214';
  v_plot_214_id         BIGINT;
  v_schedule_214_id     BIGINT;

  -- Baseline Ramesh Sahoo Financial & Employment IDs
  v_payroll_id          CONSTANT VARCHAR(64) := 'PR-PAYROLL-235D-0001';
  v_line_id             CONSTANT VARCHAR(64) := 'PR-LINE-235D-0001';
  v_order_id            CONSTANT UUID := 'b1010004-0000-4000-8000-000000000001'::uuid;
  v_order_line_id       CONSTANT VARCHAR(64) := 'ORD-LINE-235D-0001';
  v_formd_id            CONSTANT VARCHAR(64) := 'FORMD-235D-0001';

  v_paf_asset_id        CONSTANT VARCHAR(64) := 'AST-4101-HOMESTEAD-001';
  v_rnr_payroll_id      CONSTANT VARCHAR(64) := 'RNR-PR-235D-0001';
  v_rnr_line_resettlement_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0001';
  v_rnr_line_shifting_id     CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0002';
  v_rnr_line_subsistence_id  CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0003';
  v_colony_id           CONSTANT UUID := 'c1010001-0000-4000-8000-000000000001'::uuid;
  v_colony_code         CONSTANT VARCHAR(50) := 'COL-BANKOLA-01';
  v_colony_plot_id      CONSTANT VARCHAR(64) := 'PLOT-COL-BANKOLA-RP101';
  v_plot_no_col         CONSTANT VARCHAR(30) := 'RP-101';
  v_allotment_id        CONSTANT UUID := 'a1010001-0000-4000-8000-000000000001'::uuid;
  v_allotment_ref       CONSTANT VARCHAR(100) := 'ALLOT/COL-BANKOLA-01/2026/0001';
  v_allot_order_no      CONSTANT VARCHAR(100) := 'RNR-ORD-2026-RP101';

  v_pool_id             CONSTANT UUID := 'e1010001-0000-4000-8000-000000000001'::uuid;
  v_contrib_1_id        CONSTANT UUID := 'e1010002-0000-4000-8000-000000000001'::uuid;
  v_contrib_2_id        CONSTANT UUID := 'e1010002-0000-4000-8000-000000000002'::uuid;
  v_application_id      CONSTANT UUID := 'e1010003-0000-4000-8000-000000000001'::uuid;

  v_citizen_id          CONSTANT UUID := 'b1010005-0000-4000-8000-000000000001'::uuid;
  v_consent_id          CONSTANT UUID := 'b1010006-0000-4000-8000-000000000001'::uuid;
  v_session_id          CONSTANT UUID := 'b1010007-0000-4000-8000-000000000001'::uuid;

BEGIN
  -- ---------------------------------------------------------------------------
  -- 1. MASTER CADASTRE: MOUZA LGD & PROPOSAL ANCHOR (Clean Hierarchy)
  -- ---------------------------------------------------------------------------
  INSERT INTO master.mouza (
    mouza_lgd, mouza_en, mouza_loc_vern, block_lgd, is_active, jl_no, entry_by, state_lgd, district_lgd
  ) VALUES (
    v_mouza_lgd, 'KOTALSHOLE', 'কোটালশোল', v_block_lgd, true, v_jl_no, 'system', v_state_lgd, v_district_lgd
  ) ON CONFLICT (mouza_lgd) DO UPDATE
    SET is_active = true, jl_no = v_jl_no, state_lgd = v_state_lgd, district_lgd = v_district_lgd, block_lgd = v_block_lgd;

  -- Ensure Target Project exists
  INSERT INTO master.project (
    proj_cd, proj_nm, tenant_id, status, is_active, total_emp_sanctioned, entry_by
  ) VALUES (
    v_proj_cd, 'Bankola CoalMine OCP Phase-I', 'ecl', 1, true, 50, 'system'
  ) ON CONFLICT (proj_cd) DO UPDATE
    SET is_active = true, total_emp_sanctioned = 50;

  -- Ensure Target Proposal Exists with 23.3500 Ac total acquisition
  INSERT INTO acquisition.acq_proposal (
    proposal_id, proposal_no, proj_cd, area_cd, mine_cd, acq_mode_id,
    overall_status, purpose_justification, tot_acq_area, is_within_pr_limit, entry_by, proposal_dt,
    notification_dt, gazette_s4_dt, gazette_s7_dt, gazette_s9_dt
  ) VALUES (
    v_proposal_id, 'ECL/4101/4103/0001/ACQ/0001', v_proj_cd, '4101', '4103', v_acq_mode_id,
    'AdministrativeApproval', 'Demo Cross-Module Integration Proposal (M2-M8 Full Lifecycles)', 23.3500, true, 'system', CURRENT_DATE,
    CURRENT_DATE - INTERVAL '2 years', CURRENT_DATE - INTERVAL '3 years', CURRENT_DATE - INTERVAL '2 years 6 months', CURRENT_DATE - INTERVAL '2 years'
  ) ON CONFLICT (proposal_id) DO UPDATE
    SET overall_status = 'AdministrativeApproval', tot_acq_area = 23.3500, proj_cd = v_proj_cd, acq_mode_id = v_acq_mode_id,
        proposal_dt = COALESCE(acquisition.acq_proposal.proposal_dt, CURRENT_DATE),
        notification_dt = COALESCE(acquisition.acq_proposal.notification_dt, CURRENT_DATE - INTERVAL '2 years'),
        gazette_s9_dt = COALESCE(acquisition.acq_proposal.gazette_s9_dt, CURRENT_DATE - INTERVAL '2 years');

  -- Clean up legacy unformatted plot_no rows ('101', '102') if previously seeded
  DELETE FROM acquisition.plot_schedule_land_type
  WHERE schedule_id IN (
    SELECT schedule_id FROM acquisition.plot_schedule
    WHERE proposal_id = v_proposal_id AND plot_no IN ('101', '102')
  );

  DELETE FROM acquisition.plot_schedule
  WHERE proposal_id = v_proposal_id AND plot_no IN ('101', '102');

  -- ---------------------------------------------------------------------------
  -- 2. MASTER LANDOWNERS (Canonical Identity Anchors)
  -- ---------------------------------------------------------------------------
  INSERT INTO master.land_owner (owner_id, pan_hash, pan_last4, full_name, owner_type, owner_code, entry_by)
  VALUES
    (v_owner_id, v_pan_hash, v_pan_last4, 'Ramesh Kumar Sahoo', 'PERSON', 'OWN-4101-0001', 'system'),
    (v_savitri_owner_id, v_savitri_pan_hash, v_savitri_pan_last4, 'Savitri Sahoo', 'PERSON', 'OWN-4101-0002', 'system'),
    (v_sita_owner_id, v_sita_pan_hash, v_sita_pan_last4, 'Sita Devi Mohanty', 'PERSON', 'OWN-4101-0003', 'system'),
    (v_bhagirathi_owner_id, v_bhagirathi_pan_hash, v_bhagirathi_pan_last4, 'Bhagirathi Behera', 'PERSON', 'OWN-4101-0004', 'system'),
    (v_anjali_owner_id, v_anjali_pan_hash, v_anjali_pan_last4, 'Anjali Pradhan', 'PERSON', 'OWN-4101-0005', 'system'),
    (v_bikram_owner_id, v_bikram_pan_hash, v_bikram_pan_last4, 'Bikram Das', 'PERSON', 'OWN-4101-0006', 'system'),
    (v_manoranjan_owner_id, v_manoranjan_pan_hash, v_manoranjan_pan_last4, 'Manoranjan Das', 'PERSON', 'OWN-4101-0007', 'system'),
    (v_nirmal_owner_id, v_nirmal_pan_hash, v_nirmal_pan_last4, 'Nirmal Chandra Mondal', 'PERSON', 'OWN-4101-0008', 'system'),
    (v_goutam_owner_id, v_goutam_pan_hash, v_goutam_pan_last4, 'Goutam Roy', 'PERSON', 'OWN-4101-0009', 'system'),
    (v_tapas_owner_id, v_tapas_pan_hash, v_tapas_pan_last4, 'Tapas Sen', 'PERSON', 'OWN-4101-0010', 'system'),
    (v_sunita_owner_id, v_sunita_pan_hash, v_sunita_pan_last4, 'Sunita Ghosh', 'PERSON', 'OWN-4101-0011', 'system'),
    (v_kalyan_owner_id, v_kalyan_pan_hash, v_kalyan_pan_last4, 'Kalyan Ghosh', 'PERSON', 'OWN-4101-0012', 'system'),
    (v_madhumita_owner_id, v_madhumita_pan_hash, v_madhumita_pan_last4, 'Madhumita Ghosh', 'PERSON', 'OWN-4101-0013', 'system'),
    (v_pradip_owner_id, v_pradip_pan_hash, v_pradip_pan_last4, 'Pradip Chatterjee', 'PERSON', 'OWN-4101-0014', 'system'),
    (v_debabrata_owner_id, v_debabrata_pan_hash, v_debabrata_pan_last4, 'Debabrata Banerjee', 'PERSON', 'OWN-4101-0015', 'system'),
    (v_biren_owner_id, v_biren_pan_hash, v_biren_pan_last4, 'Biren Murmu', 'PERSON', 'OWN-4101-0016', 'system'),
    (v_kamal_owner_id, v_kamal_pan_hash, v_kamal_pan_last4, 'Kamal Das', 'PERSON', 'OWN-4101-0017', 'system'),
    (v_sukumar_owner_id, v_sukumar_pan_hash, v_sukumar_pan_last4, 'Sukumar Das', 'PERSON', 'OWN-4101-0018', 'system'),
    (v_alok_owner_id, v_alok_pan_hash, v_alok_pan_last4, 'Alok Mukherjee', 'PERSON', 'OWN-4101-0019', 'system')
  ON CONFLICT (owner_id) DO UPDATE
    SET pan_hash = EXCLUDED.pan_hash, pan_last4 = EXCLUDED.pan_last4, full_name = EXCLUDED.full_name;

  -- ---------------------------------------------------------------------------
  -- 3. CADASTRE: MASTER LAND PLOTS (master.land_plot)
  -- ---------------------------------------------------------------------------
  -- Plot 101 (1.5000 ac)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '101', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.5000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.5000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_101_id;
  IF v_plot_101_id IS NULL THEN
    SELECT plot_id INTO v_plot_101_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '101' AND bata_no = '';
  END IF;

  -- Plot 102 (0.7500 ac)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '102', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 0.7500, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 0.7500, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_102_id;
  IF v_plot_102_id IS NULL THEN
    SELECT plot_id INTO v_plot_102_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '102' AND bata_no = '';
  END IF;

  -- Plot 201 (2.0000 ac, M3 Ready)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '201', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 2.0000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 2.0000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_201_id;
  IF v_plot_201_id IS NULL THEN
    SELECT plot_id INTO v_plot_201_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '201' AND bata_no = '';
  END IF;

  -- Plot 202 (1.8000 ac, M4 Ready)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '202', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.8000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.8000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_202_id;
  IF v_plot_202_id IS NULL THEN
    SELECT plot_id INTO v_plot_202_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '202' AND bata_no = '';
  END IF;

  -- Plot 203 (1.2500 ac, M5/M8 Ready)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '203', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.2500, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.2500, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_203_id;
  IF v_plot_203_id IS NULL THEN
    SELECT plot_id INTO v_plot_203_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '203' AND bata_no = '';
  END IF;

  -- Plot 204 (2.5000 ac, Dispute Ready)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '204', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 2.5000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 2.5000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_204_id;
  IF v_plot_204_id IS NULL THEN
    SELECT plot_id INTO v_plot_204_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '204' AND bata_no = '';
  END IF;

  -- Plot 205 (1.0000 ac, M7 PAF Structure Ready)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '205', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.0000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.0000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_205_id;
  IF v_plot_205_id IS NULL THEN
    SELECT plot_id INTO v_plot_205_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '205' AND bata_no = '';
  END IF;

  -- Plot 206/1 (1.2000 ac, Subdivided Bata Plot)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '206', '1', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.2000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.2000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_206_id;
  IF v_plot_206_id IS NULL THEN
    SELECT plot_id INTO v_plot_206_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '206' AND bata_no = '1';
  END IF;

  -- Plot 207 (3.5000 ac, Annexure C Partial Acq)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '207', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 3.5000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 3.5000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_207_id;
  IF v_plot_207_id IS NULL THEN
    SELECT plot_id INTO v_plot_207_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '207' AND bata_no = '';
  END IF;

  -- Plot 208 (3.0000 ac, Multi-Owner Tenancy)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '208', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 3.0000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 3.0000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_208_id;
  IF v_plot_208_id IS NULL THEN
    SELECT plot_id INTO v_plot_208_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '208' AND bata_no = '';
  END IF;

  -- Plot 209 (1.5000 ac, Section 30 Multi-Asset Valuation)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '209', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.5000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.5000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_209_id;
  IF v_plot_209_id IS NULL THEN
    SELECT plot_id INTO v_plot_209_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '209' AND bata_no = '';
  END IF;

  -- Plot 210 (1.0000 ac, M5 Post-Freeze Rejection Gate)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '210', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.0000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.0000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_210_id;
  IF v_plot_210_id IS NULL THEN
    SELECT plot_id INTO v_plot_210_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '210' AND bata_no = '';
  END IF;

  -- Plot 211 (0.8000 ac, M7 Vulnerable ST PAF)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '211', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 0.8000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 0.8000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_211_id;
  IF v_plot_211_id IS NULL THEN
    SELECT plot_id INTO v_plot_211_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '211' AND bata_no = '';
  END IF;

  -- Plot 212 (1.1000 ac, M9 Pool Contributor 1)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '212', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.1000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.1000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_212_id;
  IF v_plot_212_id IS NULL THEN
    SELECT plot_id INTO v_plot_212_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '212' AND bata_no = '';
  END IF;

  -- Plot 213 (0.9500 ac, M9 Pool Contributor 2 Ready)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '213', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 0.9500, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 0.9500, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_213_id;
  IF v_plot_213_id IS NULL THEN
    SELECT plot_id INTO v_plot_213_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '213' AND bata_no = '';
  END IF;

  -- Plot 214 (1.5000 ac, M8 Direct Purchase Deed)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, state_lgd, district_lgd, block_lgd, total_ror_area, is_active, entry_by)
  VALUES (v_mouza_lgd, 'LR', '214', '', v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, 1.5000, true, 'system')
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = 1.5000, jl_no = v_jl_no
  RETURNING plot_id INTO v_plot_214_id;
  IF v_plot_214_id IS NULL THEN
    SELECT plot_id INTO v_plot_214_id FROM master.land_plot WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '214' AND bata_no = '';
  END IF;

  -- ---------------------------------------------------------------------------
  -- 4. CADASTRE: PROPOSAL SCHEDULE PLOTS (acquisition.plot_schedule)
  -- ---------------------------------------------------------------------------
  -- Plot 101 Schedule
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_101_no, 'LR', '101', '', 'RS', '101',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_101_id,
    1.5000, 1.5000, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.5000, total_ror_area = 1.5000, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_101_id;
  IF v_schedule_101_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_101_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_101_no;
  END IF;

  -- Plot 102 Schedule
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_102_no, 'LR', '102', '', 'RS', '102',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_102_id,
    0.7500, 0.7500, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 0.7500, total_ror_area = 0.7500, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_102_id;
  IF v_schedule_102_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_102_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_102_no;
  END IF;

  -- Plot 201 Schedule (STAGE 1: M2 APPROVED -> M3 READY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_201_no, 'LR', '201', '', 'RS', '201',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_201_id,
    2.0000, 2.0000, 0.0000, 'APPROVED', 'PENDING', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 2.0000, total_ror_area = 2.0000, acq_status = 'APPROVED', poss_status = 'PENDING'
  RETURNING schedule_id INTO v_schedule_201_id;
  IF v_schedule_201_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_201_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_201_no;
  END IF;

  -- Plot 202 Schedule (STAGE 2: M3 VERIFIED -> M4 READY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_202_no, 'LR', '202', '', 'RS', '202',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_202_id,
    1.8000, 1.8000, 0.0000, 'VERIFIED', 'PENDING', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.8000, total_ror_area = 1.8000, acq_status = 'VERIFIED', poss_status = 'PENDING'
  RETURNING schedule_id INTO v_schedule_202_id;
  IF v_schedule_202_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_202_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_202_no;
  END IF;

  -- Plot 203 Schedule (STAGE 3: M4 SANCTIONED -> M5 POSSESSION READY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_203_no, 'LR', '203', '', 'RS', '203',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_203_id,
    1.2500, 1.2500, 0.0000, 'NOTIFIED', 'IN_PROGRESS', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.2500, total_ror_area = 1.2500, acq_status = 'NOTIFIED', poss_status = 'IN_PROGRESS'
  RETURNING schedule_id INTO v_schedule_203_id;
  IF v_schedule_203_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_203_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_203_no;
  END IF;

  -- Plot 204 Schedule (STAGE 4: DISPUTED CLAIM -> TRIBUNAL REF READY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_204_no, 'LR', '204', '', 'RS', '204',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_204_id,
    2.5000, 2.5000, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 2.5000, total_ror_area = 2.5000, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_204_id;
  IF v_schedule_204_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_204_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_204_no;
  END IF;

  -- Plot 205 Schedule (STAGE 5: M6 PAF STRUCTURE -> M7 R&R READY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_205_no, 'LR', '205', '', 'RS', '205',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_205_id,
    1.0000, 1.0000, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.0000, total_ror_area = 1.0000, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_205_id;
  IF v_schedule_205_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_205_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_205_no;
  END IF;

  -- Plot 206/1 Schedule (STAGE 8: SUBDIVIDED BATA PLOT -> JOINT SURVEY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_206_no, 'LR', '206', '1', 'RS', '206/1',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_206_id,
    1.2000, 1.2000, 0.0000, 'APPROVED', 'PENDING', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.2000, total_ror_area = 1.2000, acq_status = 'APPROVED', poss_status = 'PENDING'
  RETURNING schedule_id INTO v_schedule_206_id;
  IF v_schedule_206_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_206_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_206_no;
  END IF;

  -- Plot 207 Schedule (STAGE 9: ANNEXURE C PARTIAL ACQ -> B+C=T VALIDATION)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_207_no, 'LR', '207', '', 'RS', '207',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_207_id,
    1.5000, 3.5000, 0.5000, 'APPROVED', 'PENDING', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.5000, total_ror_area = 3.5000, previously_purchased_area = 0.5000, acq_status = 'APPROVED', poss_status = 'PENDING'
  RETURNING schedule_id INTO v_schedule_207_id;
  IF v_schedule_207_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_207_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_207_no;
  END IF;

  -- Plot 208 Schedule (STAGE 10: MULTI-OWNER TENANCY DISTRIBUTION)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_208_no, 'LR', '208', '', 'RS', '208',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_208_id,
    3.0000, 3.0000, 0.0000, 'VERIFIED', 'PENDING', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 3.0000, total_ror_area = 3.0000, acq_status = 'VERIFIED', poss_status = 'PENDING'
  RETURNING schedule_id INTO v_schedule_208_id;
  IF v_schedule_208_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_208_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_208_no;
  END IF;

  -- Plot 209 Schedule (STAGE 11: SECTION 30 MULTI-ASSET VALUATION)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_209_no, 'LR', '209', '', 'RS', '209',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_209_id,
    1.5000, 1.5000, 0.0000, 'NOTIFIED', 'PENDING', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.5000, total_ror_area = 1.5000, acq_status = 'NOTIFIED', poss_status = 'PENDING'
  RETURNING schedule_id INTO v_schedule_209_id;
  IF v_schedule_209_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_209_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_209_no;
  END IF;

  -- Plot 210 Schedule (STAGE 12: M5 POST-FREEZE REJECTION GATE)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_210_no, 'LR', '210', '', 'RS', '210',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_210_id,
    1.0000, 1.0000, 0.0000, 'NOTIFIED', 'IN_PROGRESS', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.0000, total_ror_area = 1.0000, acq_status = 'NOTIFIED', poss_status = 'IN_PROGRESS'
  RETURNING schedule_id INTO v_schedule_210_id;
  IF v_schedule_210_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_210_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_210_no;
  END IF;

  -- Plot 211 Schedule (STAGE 13: M7 VULNERABLE ST PAF RESETTLEMENT)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_211_no, 'LR', '211', '', 'RS', '211',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_211_id,
    0.8000, 0.8000, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 0.8000, total_ror_area = 0.8000, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_211_id;
  IF v_schedule_211_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_211_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_211_no;
  END IF;

  -- Plot 212 Schedule (STAGE 14: M9 POOL CONTRIBUTOR 1)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_212_no, 'LR', '212', '', 'RS', '212',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_212_id,
    1.1000, 1.1000, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.1000, total_ror_area = 1.1000, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_212_id;
  IF v_schedule_212_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_212_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_212_no;
  END IF;

  -- Plot 213 Schedule (STAGE 14: M9 POOL CONTRIBUTOR 2 READY)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_213_no, 'LR', '213', '', 'RS', '213',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_213_id,
    0.9500, 0.9500, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 0.9500, total_ror_area = 0.9500, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_213_id;
  IF v_schedule_213_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_213_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_213_no;
  END IF;

  -- Plot 214 Schedule (STAGE 15: M8 DIRECT PURCHASE PAYMENT ORDER)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, plot_ty, plot_number, bata_no, opt_plot_ty, opt_plot,
    mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area, acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, v_plot_214_no, 'LR', '214', '', 'RS', '214',
    v_mouza_lgd, v_jl_no, v_state_lgd, v_district_lgd, v_block_lgd, v_plot_214_id,
    1.5000, 1.5000, 0.0000, 'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id, to_be_acquired_area = 1.5000, total_ror_area = 1.5000, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_214_id;
  IF v_schedule_214_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_214_id FROM acquisition.plot_schedule WHERE proposal_id = v_proposal_id AND plot_no = v_plot_214_no;
  END IF;

  -- Land Classification Entries (Tenancy = 2, Rayati = 7)
  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, entry_by)
  VALUES
    (v_schedule_101_id, 2, 7, 1.5000, 1.5000, 'system'),
    (v_schedule_102_id, 2, 7, 0.7500, 0.7500, 'system'),
    (v_schedule_201_id, 2, 7, 2.0000, 2.0000, 'system'),
    (v_schedule_202_id, 2, 7, 1.8000, 1.8000, 'system'),
    (v_schedule_203_id, 2, 7, 1.2500, 1.2500, 'system'),
    (v_schedule_204_id, 2, 7, 2.5000, 2.5000, 'system'),
    (v_schedule_205_id, 2, 7, 1.0000, 1.0000, 'system'),
    (v_schedule_206_id, 2, 7, 1.2000, 1.2000, 'system'),
    (v_schedule_207_id, 2, 7, 3.5000, 1.5000, 'system'),
    (v_schedule_208_id, 2, 7, 3.0000, 3.0000, 'system'),
    (v_schedule_209_id, 2, 7, 1.5000, 1.5000, 'system'),
    (v_schedule_210_id, 2, 7, 1.0000, 1.0000, 'system'),
    (v_schedule_211_id, 2, 7, 0.8000, 0.8000, 'system'),
    (v_schedule_212_id, 2, 7, 1.1000, 1.1000, 'system'),
    (v_schedule_213_id, 2, 7, 0.9500, 0.9500, 'system'),
    (v_schedule_214_id, 2, 7, 1.5000, 1.5000, 'system')
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE
    SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  -- ---------------------------------------------------------------------------
  -- 5. CADASTRE: KHATIAN, CO-OWNER SHARES & SHARE REGISTER (M91 COMPLIANT)
  -- ---------------------------------------------------------------------------
  -- Clean up legacy unformatted khatian IDs
  DELETE FROM master.khatian WHERE khatian_id = 'KH-4101-BANKOLA-101';

  -- 5.1 Khatians
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by)
  VALUES
    (v_khatian_101_id, '101', v_mouza_lgd, '1', 1.5000, 'system'),
    (v_khatian_102_id, '102', v_mouza_lgd, '1', 0.7500, 'system'),
    (v_khatian_201_id, '201', v_mouza_lgd, '1', 2.0000, 'system'),
    (v_khatian_202_id, '202', v_mouza_lgd, '1', 1.8000, 'system'),
    (v_khatian_203_id, '203', v_mouza_lgd, '1', 1.2500, 'system'),
    (v_khatian_204_id, '204', v_mouza_lgd, '1', 2.5000, 'system'),
    (v_khatian_205_id, '205', v_mouza_lgd, '1', 1.0000, 'system'),
    (v_khatian_206_id, '206/1', v_mouza_lgd, '1', 1.2000, 'system'),
    (v_khatian_207_id, '207', v_mouza_lgd, '1', 3.5000, 'system'),
    (v_khatian_208_id, '208', v_mouza_lgd, '1', 3.0000, 'system'),
    (v_khatian_209_id, '209', v_mouza_lgd, '1', 1.5000, 'system'),
    (v_khatian_210_id, '210', v_mouza_lgd, '1', 1.0000, 'system'),
    (v_khatian_211_id, '211', v_mouza_lgd, '1', 0.8000, 'system'),
    (v_khatian_212_id, '212', v_mouza_lgd, '1', 1.1000, 'system'),
    (v_khatian_213_id, '213', v_mouza_lgd, '1', 0.9500, 'system'),
    (v_khatian_214_id, '214', v_mouza_lgd, '1', 1.5000, 'system')
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area, khatian_no = EXCLUDED.khatian_no, mouza_lgd = EXCLUDED.mouza_lgd, khatian_type = '1';

  -- 5.2 Khatian Plots
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by)
  VALUES
    (v_kp_101_id, v_khatian_101_id, v_plot_101_id, 1.5000, 'system'),
    (v_kp_102_id, v_khatian_102_id, v_plot_102_id, 0.7500, 'system'),
    (v_kp_201_id, v_khatian_201_id, v_plot_201_id, 2.0000, 'system'),
    (v_kp_202_id, v_khatian_202_id, v_plot_202_id, 1.8000, 'system'),
    (v_kp_203_id, v_khatian_203_id, v_plot_203_id, 1.2500, 'system'),
    (v_kp_204_id, v_khatian_204_id, v_plot_204_id, 2.5000, 'system'),
    (v_kp_205_id, v_khatian_205_id, v_plot_205_id, 1.0000, 'system'),
    (v_kp_206_id, v_khatian_206_id, v_plot_206_id, 1.2000, 'system'),
    (v_kp_207_id, v_khatian_207_id, v_plot_207_id, 3.5000, 'system'),
    (v_kp_208_id, v_khatian_208_id, v_plot_208_id, 3.0000, 'system'),
    (v_kp_209_id, v_khatian_209_id, v_plot_209_id, 1.5000, 'system'),
    (v_kp_210_id, v_khatian_210_id, v_plot_210_id, 1.0000, 'system'),
    (v_kp_211_id, v_khatian_211_id, v_plot_211_id, 0.8000, 'system'),
    (v_kp_212_id, v_khatian_212_id, v_plot_212_id, 1.1000, 'system'),
    (v_kp_213_id, v_khatian_213_id, v_plot_213_id, 0.9500, 'system'),
    (v_kp_214_id, v_khatian_214_id, v_plot_214_id, 1.5000, 'system')
  ON CONFLICT (khatian_plot_id) DO UPDATE
    SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  -- 5.3 Khatian Shares (Co-Owner Invariant: sum(share_acres) <= plot_share_acres)
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by)
  VALUES
    (v_share_101_id, v_khatian_101_id, v_kp_101_id, v_owner_id, 1.5000, 'ACTIVE', 'system'),
    (v_share_102_id, v_khatian_102_id, v_kp_102_id, v_savitri_owner_id, 0.7500, 'ACTIVE', 'system'),
    (v_share_201_id, v_khatian_201_id, v_kp_201_id, v_sita_owner_id, 2.0000, 'ACTIVE', 'system'),
    (v_share_202_id, v_khatian_202_id, v_kp_202_id, v_bhagirathi_owner_id, 1.8000, 'ACTIVE', 'system'),
    (v_share_203_id, v_khatian_203_id, v_kp_203_id, v_anjali_owner_id, 1.2500, 'ACTIVE', 'system'),
    (v_share_204_a_id, v_khatian_204_id, v_kp_204_id, v_bikram_owner_id, 1.2500, 'ACTIVE', 'system'),
    (v_share_204_b_id, v_khatian_204_id, v_kp_204_id, v_manoranjan_owner_id, 1.2500, 'ACTIVE', 'system'),
    (v_share_205_id, v_khatian_205_id, v_kp_205_id, v_nirmal_owner_id, 1.0000, 'ACTIVE', 'system'),
    (v_share_206_id, v_khatian_206_id, v_kp_206_id, v_goutam_owner_id, 1.2000, 'ACTIVE', 'system'),
    (v_share_207_id, v_khatian_207_id, v_kp_207_id, v_tapas_owner_id, 1.5000, 'ACTIVE', 'system'),
    (v_share_208_a_id, v_khatian_208_id, v_kp_208_id, v_sunita_owner_id, 1.2000, 'ACTIVE', 'system'),
    (v_share_208_b_id, v_khatian_208_id, v_kp_208_id, v_kalyan_owner_id, 1.0500, 'ACTIVE', 'system'),
    (v_share_208_c_id, v_khatian_208_id, v_kp_208_id, v_madhumita_owner_id, 0.7500, 'ACTIVE', 'system'),
    (v_share_209_id, v_khatian_209_id, v_kp_209_id, v_pradip_owner_id, 1.5000, 'ACTIVE', 'system'),
    (v_share_210_id, v_khatian_210_id, v_kp_210_id, v_debabrata_owner_id, 1.0000, 'ACTIVE', 'system'),
    (v_share_211_id, v_khatian_211_id, v_kp_211_id, v_biren_owner_id, 0.8000, 'ACTIVE', 'system'),
    (v_share_212_id, v_khatian_212_id, v_kp_212_id, v_kamal_owner_id, 1.1000, 'ACTIVE', 'system'),
    (v_share_213_id, v_khatian_213_id, v_kp_213_id, v_sukumar_owner_id, 0.9500, 'ACTIVE', 'system'),
    (v_share_214_id, v_khatian_214_id, v_kp_214_id, v_alok_owner_id, 1.5000, 'ACTIVE', 'system')
  ON CONFLICT (share_id) DO UPDATE
    SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  -- 5.4 Claims Share Register (M91: sum(share_acres) <= to_be_acquired_area)
  INSERT INTO claims.share_register (
    share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id,
    khatian_id, owner_id, owner_type, share_id, pan_hash,
    share_status, claim_id, entry_by
  ) VALUES
    (v_share_reg_101_id, v_proposal_id, v_schedule_101_id, v_acq_mode_id, v_plot_101_id, v_khatian_101_id, v_owner_id, 'CITIZEN', v_share_101_id, v_pan_hash, 'CONFIRMED', v_claim_101_id, 'system'),
    (v_share_reg_102_id, v_proposal_id, v_schedule_102_id, v_acq_mode_id, v_plot_102_id, v_khatian_102_id, v_savitri_owner_id, 'CITIZEN', v_share_102_id, v_savitri_pan_hash, 'CONFIRMED', v_claim_102_id, 'system'),
    (v_share_reg_201_id, v_proposal_id, v_schedule_201_id, v_acq_mode_id, v_plot_201_id, v_khatian_201_id, v_sita_owner_id, 'CITIZEN', v_share_201_id, v_sita_pan_hash, 'UNCLAIMED', NULL, 'system'),
    (v_share_reg_202_id, v_proposal_id, v_schedule_202_id, v_acq_mode_id, v_plot_202_id, v_khatian_202_id, v_bhagirathi_owner_id, 'CITIZEN', v_share_202_id, v_bhagirathi_pan_hash, 'CONFIRMED', v_claim_202_id, 'system'),
    (v_share_reg_203_id, v_proposal_id, v_schedule_203_id, v_acq_mode_id, v_plot_203_id, v_khatian_203_id, v_anjali_owner_id, 'CITIZEN', v_share_203_id, v_anjali_pan_hash, 'CONFIRMED', v_claim_203_id, 'system'),
    (v_share_reg_204_a_id, v_proposal_id, v_schedule_204_id, v_acq_mode_id, v_plot_204_id, v_khatian_204_id, v_bikram_owner_id, 'CITIZEN', v_share_204_a_id, v_bikram_pan_hash, 'DISPUTED', v_claim_204_id, 'system'),
    (v_share_reg_204_b_id, v_proposal_id, v_schedule_204_id, v_acq_mode_id, v_plot_204_id, v_khatian_204_id, v_manoranjan_owner_id, 'CITIZEN', v_share_204_b_id, v_manoranjan_pan_hash, 'DISPUTED', v_claim_204_id, 'system'),
    (v_share_reg_205_id, v_proposal_id, v_schedule_205_id, v_acq_mode_id, v_plot_205_id, v_khatian_205_id, v_nirmal_owner_id, 'CITIZEN', v_share_205_id, v_nirmal_pan_hash, 'CONFIRMED', v_claim_205_id, 'system'),
    (v_share_reg_206_id, v_proposal_id, v_schedule_206_id, v_acq_mode_id, v_plot_206_id, v_khatian_206_id, v_goutam_owner_id, 'CITIZEN', v_share_206_id, v_goutam_pan_hash, 'UNCLAIMED', NULL, 'system'),
    (v_share_reg_207_id, v_proposal_id, v_schedule_207_id, v_acq_mode_id, v_plot_207_id, v_khatian_207_id, v_tapas_owner_id, 'CITIZEN', v_share_207_id, v_tapas_pan_hash, 'UNCLAIMED', NULL, 'system'),
    (v_share_reg_208_a_id, v_proposal_id, v_schedule_208_id, v_acq_mode_id, v_plot_208_id, v_khatian_208_id, v_sunita_owner_id, 'CITIZEN', v_share_208_a_id, v_sunita_pan_hash, 'CONFIRMED', v_claim_208_a_id, 'system'),
    (v_share_reg_208_b_id, v_proposal_id, v_schedule_208_id, v_acq_mode_id, v_plot_208_id, v_khatian_208_id, v_kalyan_owner_id, 'CITIZEN', v_share_208_b_id, v_kalyan_pan_hash, 'UNCLAIMED', NULL, 'system'),
    (v_share_reg_208_c_id, v_proposal_id, v_schedule_208_id, v_acq_mode_id, v_plot_208_id, v_khatian_208_id, v_madhumita_owner_id, 'CITIZEN', v_share_208_c_id, v_madhumita_pan_hash, 'CONFIRMED', v_claim_208_c_id, 'system'),
    (v_share_reg_209_id, v_proposal_id, v_schedule_209_id, v_acq_mode_id, v_plot_209_id, v_khatian_209_id, v_pradip_owner_id, 'CITIZEN', v_share_209_id, v_pradip_pan_hash, 'CONFIRMED', v_claim_209_id, 'system'),
    (v_share_reg_210_id, v_proposal_id, v_schedule_210_id, v_acq_mode_id, v_plot_210_id, v_khatian_210_id, v_debabrata_owner_id, 'CITIZEN', v_share_210_id, v_debabrata_pan_hash, 'CONFIRMED', v_claim_210_id, 'system'),
    (v_share_reg_211_id, v_proposal_id, v_schedule_211_id, v_acq_mode_id, v_plot_211_id, v_khatian_211_id, v_biren_owner_id, 'CITIZEN', v_share_211_id, v_biren_pan_hash, 'CONFIRMED', v_claim_211_id, 'system'),
    (v_share_reg_212_id, v_proposal_id, v_schedule_212_id, v_acq_mode_id, v_plot_212_id, v_khatian_212_id, v_kamal_owner_id, 'CITIZEN', v_share_212_id, v_kamal_pan_hash, 'CONFIRMED', v_claim_212_id, 'system'),
    (v_share_reg_213_id, v_proposal_id, v_schedule_213_id, v_acq_mode_id, v_plot_213_id, v_khatian_213_id, v_sukumar_owner_id, 'CITIZEN', v_share_213_id, v_sukumar_pan_hash, 'CONFIRMED', v_claim_213_id, 'system'),
    (v_share_reg_214_id, v_proposal_id, v_schedule_214_id, v_acq_mode_id, v_plot_214_id, v_khatian_214_id, v_alok_owner_id, 'CITIZEN', v_share_214_id, v_alok_pan_hash, 'CONFIRMED', v_claim_214_id, 'system')
  ON CONFLICT (share_reg_id) DO UPDATE
    SET proposal_id = EXCLUDED.proposal_id, schedule_id = EXCLUDED.schedule_id, plot_id = EXCLUDED.plot_id,
        khatian_id = EXCLUDED.khatian_id, owner_id = EXCLUDED.owner_id, share_id = EXCLUDED.share_id,
        pan_hash = EXCLUDED.pan_hash, share_status = EXCLUDED.share_status, claim_id = EXCLUDED.claim_id;

  -- ---------------------------------------------------------------------------
  -- 6. CLAIMS INTAKE & SCRUTINY: FORM-I CLAIMS (claims.form_i_claim)
  -- ---------------------------------------------------------------------------
  -- 6.1 Claim for Ramesh Kumar Sahoo (Plot 101, Baseline)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_101_id, 'FORM1-2026-0001', v_proposal_id, v_share_reg_101_id, v_owner_id,
    'Ramesh Kumar Sahoo', v_pan_hash, 1.5000,
    false, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-001', 'DOC-PASSBOOK-001', 'DOC-AFFIDAVIT-001', 'DOC-TITLE-001',
    'State Bank of India', 'Bankola Branch', '10928374651', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_101_id, v_claim_101_id, v_share_reg_101_id, v_khatian_101_id, v_plot_101_id,
    v_schedule_101_id::text, v_plot_101_no, '101', 'LR',
    1.5000, 1.5000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title scrutiny completed and field-verified against RoR volume.', false
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.2 Claim for Savitri Sahoo (Plot 102, Baseline)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_102_id, 'FORM1-2026-0002', v_proposal_id, v_share_reg_102_id, v_savitri_owner_id,
    'Savitri Sahoo', v_savitri_pan_hash, 0.7500,
    false, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-002', 'DOC-PASSBOOK-002', 'DOC-AFFIDAVIT-002', 'DOC-TITLE-002',
    'State Bank of India', 'Bankola Branch', '10928374652', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_102_id, v_claim_102_id, v_share_reg_102_id, v_khatian_102_id, v_plot_102_id,
    v_schedule_102_id::text, v_plot_102_no, '102', 'LR',
    0.7500, 0.7500, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title scrutiny completed and field-verified against RoR volume.', false
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.3 Claim for Bhagirathi Behera (Plot 202, Stage 2: M4 Ready)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_202_id, 'FORM1-2026-0202', v_proposal_id, v_share_reg_202_id, v_bhagirathi_owner_id,
    'Bhagirathi Behera', v_bhagirathi_pan_hash, 1.8000,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-202', 'DOC-PASSBOOK-202', 'DOC-AFFIDAVIT-202', 'DOC-TITLE-202',
    'Punjab National Bank', 'Ukhra Branch', '20938475612', 'PUNB0009012', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_202_id, v_claim_202_id, v_share_reg_202_id, v_khatian_202_id, v_plot_202_id,
    v_schedule_202_id::text, v_plot_202_no, '202', 'LR',
    1.8000, 1.8000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Verified title. Unencumbered clear title ready for Section 30 Compensation Payroll.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.4 Claim for Anjali Pradhan (Plot 203, Stage 3: M5/M8 Ready)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_203_id, 'FORM1-2026-0203', v_proposal_id, v_share_reg_203_id, v_anjali_owner_id,
    'Anjali Pradhan', v_anjali_pan_hash, 1.2500,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-203', 'DOC-PASSBOOK-203', 'DOC-AFFIDAVIT-203', 'DOC-TITLE-203',
    'Union Bank of India', 'Andal Branch', '30948576123', 'UBIN0003456', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_203_id, v_claim_203_id, v_share_reg_203_id, v_khatian_203_id, v_plot_203_id,
    v_schedule_203_id::text, v_plot_203_no, '203', 'LR',
    1.2500, 1.2500, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Award confirmed. Title verified for Section 30 award.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.5 Disputed Claim for Bikram Das & Manoranjan Das (Plot 204, Stage 4: Dispute Ready)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_204_id, 'FORM1-2026-0204', v_proposal_id, v_share_reg_204_a_id, v_bikram_owner_id,
    'Bikram Das', v_bikram_pan_hash, 1.2500,
    true, 'Published',
    'DISPUTED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-204', 'DOC-PASSBOOK-204', 'DOC-AFFIDAVIT-204', 'DOC-TITLE-204',
    'State Bank of India', 'Ukhra Branch', '10928374659', 'SBIN0001234', 'DISPUTED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'DISPUTED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_204_id, v_claim_204_id, v_share_reg_204_a_id, v_khatian_204_id, v_plot_204_id,
    v_schedule_204_id::text, v_plot_204_no, '204', 'LR',
    1.2500, 2.5000, 'REJECTED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title contested between co-sharers. Civil partition suit pending.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'REJECTED';

  -- 6.6 Claim for Nirmal Chandra Mondal (Plot 205, Stage 5: M7 PAF Structure Ready)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_205_id, 'FORM1-2026-0205', v_proposal_id, v_share_reg_205_id, v_nirmal_owner_id,
    'Nirmal Chandra Mondal', v_nirmal_pan_hash, 1.0000,
    false, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-205', 'DOC-PASSBOOK-205', 'DOC-AFFIDAVIT-205', 'DOC-TITLE-205',
    'State Bank of India', 'Bankola Branch', '10928374658', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_205_id, v_claim_205_id, v_share_reg_205_id, v_khatian_205_id, v_plot_205_id,
    v_schedule_205_id::text, v_plot_205_no, '205', 'LR',
    1.0000, 1.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Homestead structure verified. PAF census locked.', false
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.7 Claim for Sunita Ghosh (Plot 208, Stage 10: Multi-Owner Tenancy Claimed Share)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_208_a_id, 'FORM1-2026-0208A', v_proposal_id, v_share_reg_208_a_id, v_sunita_owner_id,
    'Sunita Ghosh', v_sunita_pan_hash, 1.2000,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-208A', 'DOC-PASSBOOK-208A', 'DOC-AFFIDAVIT-208A', 'DOC-TITLE-208A',
    'State Bank of India', 'Bankola Branch', '10928374660', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_208_a_id, v_claim_208_a_id, v_share_reg_208_a_id, v_khatian_208_id, v_plot_208_id,
    v_schedule_208_id::text, v_plot_208_no, '208', 'LR',
    1.2000, 3.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Co-tenancy share 40% (1.2000 Ac) field-verified. Clear title.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.8 Claim for Madhumita Ghosh (Plot 208, Stage 10: Employment Opted)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_208_c_id, 'FORM1-2026-0208C', v_proposal_id, v_share_reg_208_c_id, v_madhumita_owner_id,
    'Madhumita Ghosh', v_madhumita_pan_hash, 0.7500,
    false, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-208C', 'DOC-PASSBOOK-208C', 'DOC-AFFIDAVIT-208C', 'DOC-TITLE-208C',
    'State Bank of India', 'Bankola Branch', '10928374661', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_208_c_id, v_claim_208_c_id, v_share_reg_208_c_id, v_khatian_208_id, v_plot_208_id,
    v_schedule_208_id::text, v_plot_208_no, '208', 'LR',
    0.7500, 3.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Co-tenancy share 25% (0.7500 Ac) field-verified. Opted employment.', false
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.9 Claim for Pradip Chatterjee (Plot 209, Stage 11: Multi-Asset Valuation Ready)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_209_id, 'FORM1-2026-0209', v_proposal_id, v_share_reg_209_id, v_pradip_owner_id,
    'Pradip Chatterjee', v_pradip_pan_hash, 1.5000,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-209', 'DOC-PASSBOOK-209', 'DOC-AFFIDAVIT-209', 'DOC-TITLE-209',
    'Bank of Baroda', 'Andal Branch', '40928374662', 'BARB0ANDALX', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_209_id, v_claim_209_id, v_share_reg_209_id, v_khatian_209_id, v_plot_209_id,
    v_schedule_209_id::text, v_plot_209_no, '209', 'LR',
    1.5000, 1.5000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title verified. Orchard and tubewell assets inventoried for valuation.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.10 Claim for Debabrata Banerjee (Plot 210, Stage 12: Post-Freeze Rejection Gate)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_210_id, 'FORM1-2026-0210', v_proposal_id, v_share_reg_210_id, v_debabrata_owner_id,
    'Debabrata Banerjee', v_debabrata_pan_hash, 1.0000,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-210', 'DOC-PASSBOOK-210', 'DOC-AFFIDAVIT-210', 'DOC-TITLE-210',
    'Canara Bank', 'Ukhra Branch', '50928374663', 'CNRB0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_210_id, v_claim_210_id, v_share_reg_210_id, v_khatian_210_id, v_plot_210_id,
    v_schedule_210_id::text, v_plot_210_no, '210', 'LR',
    1.0000, 1.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title confirmed. Field possession inspection flagged post-freeze commercial shed.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.11 Claim for Biren Murmu (Plot 211, Stage 13: Vulnerable ST PAF)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_211_id, 'FORM1-2026-0211', v_proposal_id, v_share_reg_211_id, v_biren_owner_id,
    'Biren Murmu', v_biren_pan_hash, 0.8000,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-211', 'DOC-PASSBOOK-211', 'DOC-AFFIDAVIT-211', 'DOC-TITLE-211',
    'State Bank of India', 'Bankola Branch', '10928374664', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_211_id, v_claim_211_id, v_share_reg_211_id, v_khatian_211_id, v_plot_211_id,
    v_schedule_211_id::text, v_plot_211_no, '211', 'LR',
    0.8000, 0.8000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title confirmed. ST family certificate verified for Schedule II benefits.', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.12 Claim for Kamal Das (Plot 212, Stage 14: Pool Contributor 1)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_212_id, 'FORM1-2026-0212', v_proposal_id, v_share_reg_212_id, v_kamal_owner_id,
    'Kamal Das', v_kamal_pan_hash, 1.1000,
    false, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-212', 'DOC-PASSBOOK-212', 'DOC-AFFIDAVIT-212', 'DOC-TITLE-212',
    'State Bank of India', 'Bankola Branch', '10928374665', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_212_id, v_claim_212_id, v_share_reg_212_id, v_khatian_212_id, v_plot_212_id,
    v_schedule_212_id::text, v_plot_212_no, '212', 'LR',
    1.1000, 1.1000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title confirmed. Opted employment for pooling.', false
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.13 Claim for Sukumar Das (Plot 213, Stage 14: Pool Contributor 2 Ready)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_213_id, 'FORM1-2026-0213', v_proposal_id, v_share_reg_213_id, v_sukumar_owner_id,
    'Sukumar Das', v_sukumar_pan_hash, 0.9500,
    false, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-213', 'DOC-PASSBOOK-213', 'DOC-AFFIDAVIT-213', 'DOC-TITLE-213',
    'State Bank of India', 'Bankola Branch', '10928374666', 'SBIN0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_213_id, v_claim_213_id, v_share_reg_213_id, v_khatian_213_id, v_plot_213_id,
    v_schedule_213_id::text, v_plot_213_no, '213', 'LR',
    0.9500, 0.9500, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title confirmed. Opted employment for pooling (ready to contribute).', false
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- 6.14 Claim for Alok Mukherjee (Plot 214, Stage 15: Direct Purchase Registered Sale Deed)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state, form_v_eligible, transparency_window_ends_at,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by
  ) VALUES (
    v_claim_214_id, 'FORM1-2026-0214', v_proposal_id, v_share_reg_214_id, v_alok_owner_id,
    'Alok Mukherjee', v_alok_pan_hash, 1.5000,
    true, 'PaymentEligible', true, clock_timestamp() - INTERVAL '1 day',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-214', 'DOC-PASSBOOK-214', 'DOC-AFFIDAVIT-214', 'DOC-TITLE-214',
    'Indian Bank', 'Raniganj Branch', '60928374667', 'IDIB0001234', 'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'PaymentEligible', form_v_eligible = true, ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_214_id, v_claim_214_id, v_share_reg_214_id, v_khatian_214_id, v_plot_214_id,
    v_schedule_214_id::text, v_plot_214_no, '214', 'LR',
    1.5000, 1.5000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Direct purchase registered sale deed verified (Deed No. DEED/2026/WBL/4101/0089).', true
  ) ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- ---------------------------------------------------------------------------
  -- 7. GRIEVANCE & COURT TRIBUNAL ACCOUNT (M5/M8 Dispute & Section 64 Reference)
  -- ---------------------------------------------------------------------------
  INSERT INTO master.court_account (
    court_id, court_name, district, court_type, bank_ifsc, acct_no_enc, is_active, entry_by
  ) VALUES (
    v_court_id, 'District Land Acquisition, Rehabilitation and Resettlement Authority, Paschim Bardhaman',
    'Paschim Bardhaman', 'DISTRICT_TRIBUNAL', 'SBIN0000012', '\x3130393238333734363539'::bytea, true, 'system'
  ) ON CONFLICT (court_id) DO UPDATE
    SET court_name = EXCLUDED.court_name, bank_ifsc = EXCLUDED.bank_ifsc, is_active = true;

  INSERT INTO claims.grievance (
    id, grievance_code, claim_id, form_i_claim_plot_id, complainant_name,
    description, sla_due_at, capa_status, entry_by
  ) VALUES (
    v_grievance_204_id, 'GRV/2026/204', v_claim_204_id, v_claim_plot_204_id, 'Bikram Das',
    'Adverse title claim and injunction filed under Title Suit No. 44/2025 before Civil Judge, Durgapur.',
    now() + INTERVAL '14 days', 'OPEN', 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET capa_status = 'OPEN', description = EXCLUDED.description;

  -- ---------------------------------------------------------------------------
  -- 8. COMPENSATION PAYROLL & SECTION 30 AWARDS (M4 & M5/M8 Test Fixtures)
  -- ---------------------------------------------------------------------------
  -- 8.1 Baseline Payroll for Ramesh Kumar Sahoo (Plot 101: ₹79,00,000.00)
  INSERT INTO payroll.compensation_payroll (
    id, proj_cd, proposal_id, acq_mode_id, payroll_code,
    multiplication_factor, state, landowner_count, total_award, award_no, updt_ts, entry_by
  ) VALUES (
    v_payroll_id, v_proj_cd, v_proposal_id, v_acq_mode_id, 'PR-2026-0412',
    1.0000, 'HqVetting', 1, 7900000.00, 'LA-AWD-2026-0001', clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'HqVetting', total_award = 7900000.00, updt_ts = clock_timestamp();

  INSERT INTO payroll.compensation_payroll_line (
    id, payroll_id, claim_id, share_reg_id, form_i_claim_plot_id,
    owner_id, payee_pan_hash, payee_pan_last4, payee_type, landowner_name,
    plot_reference, plot_no, khatian_no, mouza_lgd, own_share_acres,
    base_market_value, land_value, asset_value, solatium_amount, escalation_amount,
    total_award, years_since_notification, formula_snapshot, updt_ts, entry_by
  ) VALUES (
    v_line_id, v_payroll_id, v_claim_101_id, v_share_reg_101_id, v_claim_plot_101_id,
    v_owner_id::text, v_pan_hash, v_pan_last4, 'INDIVIDUAL', 'Ramesh Kumar Sahoo',
    '101', v_plot_101_no, '101', v_mouza_lgd, 1.5000,
    3125000.00, 3125000.00, 450000.00, 3575000.00, 750000.00,
    7900000.00, 2,
    '{"calculator":"CompensationCalculationService","version":"2.0","statutory_basis":"RFCTLARR_SEC_30","inputs":{"land_value":"3125000.00","asset_value":"450000.00","solatiumRate":"1.00","escalationRate":"0.12","years":2},"breakdown":{"base":"3575000.00","solatium":"3575000.00","escalation":"750000.00"},"output":"7900000.00"}',
    clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET total_award = 7900000.00, plot_no = v_plot_101_no, updt_ts = clock_timestamp();

  -- 8.2 Sanctioned Payroll for Anjali Pradhan (Plot 203: ₹56,00,000.00, M5/M8 Ready)
  INSERT INTO payroll.compensation_payroll (
    id, proj_cd, proposal_id, acq_mode_id, payroll_code,
    multiplication_factor, state, landowner_count, total_award, award_no, updt_ts, entry_by
  ) VALUES (
    v_payroll_203_id, v_proj_cd, v_proposal_id, v_acq_mode_id, 'PR-2026-0203',
    1.0000, 'CmdSanction', 1, 5600000.00, 'LA-AWD-2026-0203', clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'CmdSanction', total_award = 5600000.00, updt_ts = clock_timestamp();

  INSERT INTO payroll.compensation_payroll_line (
    id, payroll_id, claim_id, share_reg_id, form_i_claim_plot_id,
    owner_id, payee_pan_hash, payee_pan_last4, payee_type, landowner_name,
    plot_reference, plot_no, khatian_no, mouza_lgd, own_share_acres,
    base_market_value, land_value, asset_value, solatium_amount, escalation_amount,
    total_award, years_since_notification, formula_snapshot, updt_ts, entry_by
  ) VALUES (
    v_line_203_id, v_payroll_203_id, v_claim_203_id, v_share_reg_203_id, v_claim_plot_203_id,
    v_anjali_owner_id::text, v_anjali_pan_hash, v_anjali_pan_last4, 'INDIVIDUAL', 'Anjali Pradhan',
    '203', v_plot_203_no, '203', v_mouza_lgd, 1.2500,
    2500000.00, 2500000.00, 0.00, 2500000.00, 600000.00,
    5600000.00, 2,
    '{"calculator":"CompensationCalculationService","version":"2.0","statutory_basis":"RFCTLARR_SEC_30","inputs":{"land_value":"2500000.00","asset_value":"0.00","solatiumRate":"1.00","escalationRate":"0.12","years":2},"breakdown":{"base":"2500000.00","solatium":"2500000.00","escalation":"600000.00"},"output":"5600000.00"}',
    clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET total_award = 5600000.00, plot_no = v_plot_203_no, updt_ts = clock_timestamp();

  -- 8.3 AreaVetting Multi-Asset Payroll for Pradip Chatterjee (Plot 209: ₹77,20,000.00, Stage 11 Ready)
  INSERT INTO payroll.compensation_payroll (
    id, proj_cd, proposal_id, acq_mode_id, payroll_code,
    multiplication_factor, state, landowner_count, total_award, award_no, updt_ts, entry_by
  ) VALUES (
    v_payroll_209_id, v_proj_cd, v_proposal_id, v_acq_mode_id, 'PR-2026-0209',
    1.0000, 'AreaVetting', 1, 7720000.00, 'LA-AWD-2026-0209', clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'AreaVetting', total_award = 7720000.00, updt_ts = clock_timestamp();

  INSERT INTO payroll.compensation_payroll_line (
    id, payroll_id, claim_id, share_reg_id, form_i_claim_plot_id,
    owner_id, payee_pan_hash, payee_pan_last4, payee_type, landowner_name,
    plot_reference, plot_no, khatian_no, mouza_lgd, own_share_acres,
    base_market_value, land_value, asset_value, solatium_amount, escalation_amount,
    total_award, years_since_notification, formula_snapshot, updt_ts, entry_by
  ) VALUES (
    v_line_209_id, v_payroll_209_id, v_claim_209_id, v_share_reg_209_id, v_claim_plot_209_id,
    v_pradip_owner_id::text, v_pradip_pan_hash, v_pradip_pan_last4, 'INDIVIDUAL', 'Pradip Chatterjee',
    '209', v_plot_209_no, '209', v_mouza_lgd, 1.5000,
    3500000.00, 3000000.00, 500000.00, 3500000.00, 720000.00,
    7720000.00, 2,
    '{"calculator":"CompensationCalculationService","version":"2.0","statutory_basis":"RFCTLARR_SEC_30","inputs":{"land_value":"3000000.00","asset_value":"500000.00","solatiumRate":"1.00","escalationRate":"0.12","years":2},"breakdown":{"base":"3500000.00","solatium":"3500000.00","escalation":"720000.00"},"output":"7720000.00"}',
    clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET total_award = 7720000.00, plot_no = v_plot_209_no, updt_ts = clock_timestamp();

  -- 8.4 Sanctioned Direct Purchase Payroll for Alok Mukherjee (Plot 214: ₹45,00,000.00, Stage 15 Ready)
  INSERT INTO payroll.compensation_payroll (
    id, proj_cd, proposal_id, acq_mode_id, payroll_code,
    multiplication_factor, state, landowner_count, total_award, award_no, updt_ts, entry_by
  ) VALUES (
    v_payroll_214_id, v_proj_cd, v_proposal_id, v_acq_mode_id, 'PR-2026-0214',
    1.0000, 'CmdSanction', 1, 4500000.00, 'LA-AWD-2026-0214', clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'CmdSanction', total_award = 4500000.00, updt_ts = clock_timestamp();

  INSERT INTO payroll.compensation_payroll_line (
    id, payroll_id, claim_id, share_reg_id, form_i_claim_plot_id,
    owner_id, payee_pan_hash, payee_pan_last4, payee_type, landowner_name,
    plot_reference, plot_no, khatian_no, mouza_lgd, own_share_acres,
    base_market_value, land_value, asset_value, solatium_amount, escalation_amount,
    total_award, years_since_notification, formula_snapshot, updt_ts, entry_by
  ) VALUES (
    v_line_214_id, v_payroll_214_id, v_claim_214_id, v_share_reg_214_id, v_claim_plot_214_id,
    v_alok_owner_id::text, v_alok_pan_hash, v_alok_pan_last4, 'INDIVIDUAL', 'Alok Mukherjee',
    '214', v_plot_214_no, '214', v_mouza_lgd, 1.5000,
    4500000.00, 4500000.00, 0.00, 0.00, 0.00,
    4500000.00, 0,
    '{"calculator":"DirectPurchaseValuationService","version":"2.0","statutory_basis":"DIRECT_PURCHASE","inputs":{"agreed_rate_per_acre":"3000000.00","acres":1.5000},"breakdown":{"base":"4500000.00"},"output":"4500000.00"}',
    clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET total_award = 4500000.00, plot_no = v_plot_214_no, updt_ts = clock_timestamp();

  -- ---------------------------------------------------------------------------
  -- 9. PHYSICAL POSSESSION RECORD: M5 FIELD SURVEY FIXTURE (possession.record)
  -- ---------------------------------------------------------------------------
  -- Plot 203 possession fixture initialized in DISPATCHED state, ready for Surveyor inspection & Form-IV sign
  INSERT INTO possession.record (
    possession_id, proposal_id, schedule_ids, claim_id,
    gps_trace, geofence_valid, photo_file_ids, structure_check, freeze_diff,
    status, taken_by, taken_ts, client_ts, entry_by, entry_ts
  ) VALUES (
    v_poss_203_id, v_proposal_id, ARRAY[v_schedule_203_id], v_claim_203_id,
    '[{"lat": 23.6345, "lng": 87.2412, "accuracy": 3.2, "ts": 1730000000}]'::jsonb,
    true, ARRAY['PHOTO-POSS-203-01', 'PHOTO-POSS-203-02'],
    '[{"structure_id": "NONE", "vacated": true}]'::jsonb,
    '{"differential_detected": false}'::jsonb,
    'DISPATCHED', 'surveyor@coalrr.gov.in',
    EXTRACT(EPOCH FROM now())::bigint, EXTRACT(EPOCH FROM now())::bigint,
    'system', EXTRACT(EPOCH FROM now())::bigint
  ) ON CONFLICT (possession_id) DO UPDATE
    SET status = 'DISPATCHED', geofence_valid = true, taken_by = 'surveyor@coalrr.gov.in';

  -- Plot 210 possession fixture with anti-fraud satellite freeze discrepancy (BR-17 gate)
  INSERT INTO possession.record (
    possession_id, proposal_id, schedule_ids, claim_id,
    gps_trace, geofence_valid, photo_file_ids, structure_check, freeze_diff,
    status, taken_by, taken_ts, client_ts, entry_by, entry_ts
  ) VALUES (
    v_poss_210_id, v_proposal_id, ARRAY[v_schedule_210_id], v_claim_210_id,
    '[{"lat": 23.6358, "lng": 87.2435, "accuracy": 2.8, "ts": 1730000000}]'::jsonb,
    true, ARRAY['PHOTO-POSS-210-01', 'PHOTO-POSS-210-02'],
    '[{"structure_id": "COMMERCIAL_SHED", "vacated": false}]'::jsonb,
    '{"differential_detected": true, "violation_type": "UNAUTHORIZED_STRUCTURE_POST_FREEZE", "description": "Commercial tin shed erected after Section 9 cutoff date (area: 68 sqm)", "flagged_by": "drone_ai_surveyor", "resolution_required": "LA_OFFICER_FIELD_HEARING"}'::jsonb,
    'INCOMPLETE', 'surveyor@coalrr.gov.in',
    EXTRACT(EPOCH FROM now())::bigint, EXTRACT(EPOCH FROM now())::bigint,
    'system', EXTRACT(EPOCH FROM now())::bigint
  ) ON CONFLICT (possession_id) DO UPDATE
    SET status = 'INCOMPLETE', geofence_valid = true, freeze_diff = EXCLUDED.freeze_diff;

  -- ---------------------------------------------------------------------------
  -- 10. PAF CENSUS, ASSETS & CARDS: M6 & M7 RESETTLEMENT FIXTURES
  -- ---------------------------------------------------------------------------
  -- 10.1 Ramesh Kumar Sahoo PAF Family (Baseline)
  INSERT INTO paf.paf_family (
    paf_id, proposal_id, proj_cd, family_head_name, pan_hash, pan_last4,
    pan_verified, category, dependency_years, sc_st_obc, census_state, source, entry_by, entry_ts, owner_id
  ) VALUES (
    v_paf_id, v_proposal_id, v_proj_cd, 'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4,
    true, 'LANDOWNER', 5, 'GENERAL', 'LOCKED', 'FIELD_APP', 'system', (EXTRACT(EPOCH FROM now()))::bigint, v_owner_id
  ) ON CONFLICT (paf_id) DO UPDATE
    SET census_state = 'LOCKED', owner_id = v_owner_id, pan_hash = v_pan_hash;

  INSERT INTO paf.paf_family_member (
    member_id, paf_id, member_name, relation, age, gender,
    aadhaar_last4, pan_hash, pan_last4, is_dependent, entry_by, entry_ts, owner_id
  ) VALUES
    ('MEM/4101847293051640/01', v_paf_id, 'Savitri Sahoo', 'SPOUSE', 48, 'F', '5501', v_savitri_pan_hash, v_savitri_pan_last4, true, 'system', EXTRACT(EPOCH FROM now())::bigint, v_savitri_owner_id),
    ('MEM/4101847293051640/02', v_paf_id, 'Rajesh Sahoo', 'SON', 26, 'M', '5502', v_nominee_pan_hash, v_nominee_pan_last4, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL),
    ('MEM/4101847293051640/03', v_paf_id, 'Priya Sahoo', 'DAUGHTER', 22, 'F', '5503', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL)
  ON CONFLICT (paf_id, member_name, relation) DO UPDATE
    SET age = EXCLUDED.age, gender = EXCLUDED.gender, pan_hash = EXCLUDED.pan_hash, owner_id = EXCLUDED.owner_id;

  INSERT INTO paf.paf_asset (
    asset_id, paf_id, asset_class, asset_type, description,
    quantity, unit, schedule_id, mouza_lgd, plot_no, freeze_status, asset_state, entry_by, entry_ts
  ) VALUES (
    v_paf_asset_id, v_paf_id, 'STRUCTURE', 'HOMESTEAD', 'Residential Pucca Homestead Dwelling Structure',
    1.00, 'unit', v_schedule_101_id, v_mouza_lgd, v_plot_101_no, 'LOCKED', 'ACTIVE', 'system', (EXTRACT(EPOCH FROM now()))::bigint
  ) ON CONFLICT (asset_id) DO UPDATE
    SET schedule_id = v_schedule_101_id, plot_no = v_plot_101_no, asset_state = 'ACTIVE', freeze_status = 'LOCKED';

  -- 10.2 Nirmal Chandra Mondal PAF Family (STAGE 5: M7 R&R Ready)
  INSERT INTO paf.paf_family (
    paf_id, proposal_id, proj_cd, family_head_name, pan_hash, pan_last4,
    pan_verified, category, dependency_years, sc_st_obc, census_state, source, entry_by, entry_ts, owner_id
  ) VALUES (
    v_nirmal_paf_id, v_proposal_id, v_proj_cd, 'Nirmal Chandra Mondal', v_nirmal_pan_hash, v_nirmal_pan_last4,
    true, 'LANDOWNER', 6, 'OBC', 'LOCKED', 'FIELD_APP', 'system', (EXTRACT(EPOCH FROM now()))::bigint, v_nirmal_owner_id
  ) ON CONFLICT (paf_id) DO UPDATE
    SET census_state = 'LOCKED', owner_id = v_nirmal_owner_id, pan_hash = v_nirmal_pan_hash;

  INSERT INTO paf.paf_family_member (
    member_id, paf_id, member_name, relation, age, gender,
    aadhaar_last4, pan_hash, pan_last4, is_dependent, entry_by, entry_ts, owner_id
  ) VALUES
    ('MEM/4101847293051645/01', v_nirmal_paf_id, 'Bhabani Mondal', 'SPOUSE', 44, 'F', '6601', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL),
    ('MEM/4101847293051645/02', v_nirmal_paf_id, 'Subhash Mondal', 'SON', 21, 'M', '6602', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL)
  ON CONFLICT (paf_id, member_name, relation) DO UPDATE
    SET age = EXCLUDED.age, gender = EXCLUDED.gender;

  INSERT INTO paf.paf_card (
    card_id, paf_id, card_no, card_type, card_status, card_data, qr_code_data, issued_ts, entry_by
  ) VALUES (
    'c1010005-0000-4000-8000-000000000001'::uuid, v_nirmal_paf_id, 'PAF-CARD-4101-0005', 'ORIGINAL', 'ACTIVE',
    '{"family_head": "Nirmal Chandra Mondal", "pan_last4": "3344", "members_count": 3}'::jsonb,
    'QR-PAF-4101847293051645', EXTRACT(EPOCH FROM now())::bigint, 'system'
  ) ON CONFLICT (card_no) DO UPDATE SET card_status = 'ACTIVE';

  INSERT INTO paf.paf_asset (
    asset_id, paf_id, asset_class, asset_type, description,
    quantity, unit, schedule_id, mouza_lgd, plot_no, freeze_status, asset_state, entry_by, entry_ts
  ) VALUES (
    v_paf_asset_205_id, v_nirmal_paf_id, 'STRUCTURE', 'HOMESTEAD', 'Pucca Residential House Structure (120 sqm)',
    1.00, 'unit', v_schedule_205_id, v_mouza_lgd, v_plot_205_no, 'LOCKED', 'ACTIVE', 'system', (EXTRACT(EPOCH FROM now()))::bigint
  ) ON CONFLICT (asset_id) DO UPDATE
    SET schedule_id = v_schedule_205_id, plot_no = v_plot_205_no, asset_state = 'ACTIVE', freeze_status = 'LOCKED';

  -- 10.3 Biren Murmu PAF Family (STAGE 13: M7 Vulnerable ST Resettlement)
  INSERT INTO paf.paf_family (
    paf_id, proposal_id, proj_cd, family_head_name, pan_hash, pan_last4,
    pan_verified, category, dependency_years, sc_st_obc, census_state, source, entry_by, entry_ts, owner_id
  ) VALUES (
    v_biren_paf_id, v_proposal_id, v_proj_cd, 'Biren Murmu', v_biren_pan_hash, v_biren_pan_last4,
    true, 'TRIBAL_VULNERABLE', 8, 'ST', 'LOCKED', 'FIELD_APP', 'system', (EXTRACT(EPOCH FROM now()))::bigint, v_biren_owner_id
  ) ON CONFLICT (paf_id) DO UPDATE
    SET census_state = 'LOCKED', owner_id = v_biren_owner_id, pan_hash = v_biren_pan_hash, category = 'TRIBAL_VULNERABLE';

  INSERT INTO paf.paf_family_member (
    member_id, paf_id, member_name, relation, age, gender,
    aadhaar_last4, pan_hash, pan_last4, is_dependent, entry_by, entry_ts, owner_id
  ) VALUES
    ('MEM/4101847293051648/01', v_biren_paf_id, 'Basanti Murmu', 'SPOUSE', 38, 'F', '7701', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL),
    ('MEM/4101847293051648/02', v_biren_paf_id, 'Sanatan Murmu', 'SON', 16, 'M', '7702', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL)
  ON CONFLICT (paf_id, member_name, relation) DO UPDATE
    SET age = EXCLUDED.age, gender = EXCLUDED.gender;

  INSERT INTO paf.paf_card (
    card_id, paf_id, card_no, card_type, card_status, card_data, qr_code_data, issued_ts, entry_by
  ) VALUES (
    'c1010005-0000-4000-8000-000000000002'::uuid, v_biren_paf_id, 'PAF-CARD-4101-0008', 'ORIGINAL', 'ACTIVE',
    '{"family_head": "Biren Murmu", "pan_last4": "4408", "category": "ST", "members_count": 3}'::jsonb,
    'QR-PAF-4101847293051648', EXTRACT(EPOCH FROM now())::bigint, 'system'
  ) ON CONFLICT (card_no) DO UPDATE SET card_status = 'ACTIVE';

  INSERT INTO paf.paf_asset (
    asset_id, paf_id, asset_class, asset_type, description,
    quantity, unit, schedule_id, mouza_lgd, plot_no, freeze_status, asset_state, entry_by, entry_ts
  ) VALUES (
    v_paf_asset_211_id, v_biren_paf_id, 'STRUCTURE', 'HOMESTEAD', 'Kutcha Mud & Tile Tribal Homestead Dwelling (85 sqm)',
    1.00, 'unit', v_schedule_211_id, v_mouza_lgd, v_plot_211_no, 'LOCKED', 'ACTIVE', 'system', (EXTRACT(EPOCH FROM now()))::bigint
  ) ON CONFLICT (asset_id) DO UPDATE
    SET schedule_id = v_schedule_211_id, plot_no = v_plot_211_no, asset_state = 'ACTIVE', freeze_status = 'LOCKED';

  -- ---------------------------------------------------------------------------
  -- 11. M7 R&R ENTITLEMENT PAYROLL & RESETTLEMENT COLONY (BR-46 & CIL R&R Policy 2012)
  -- ---------------------------------------------------------------------------
  INSERT INTO rnr.payroll (
    id, payroll_code, proposal_id, acq_mode_id, state, family_count, total_award, is_rfctlarr_mode, rr_award_no, entry_by
  ) VALUES (
    v_rnr_payroll_id, 'RNR-2026-BANKOLA-001', v_proposal_id, v_acq_mode_id,
    'RnRAwardApproved', 1, 386000.00, false, 'RNR/ECL/4101/4103/0001/0001', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'RnRAwardApproved', total_award = 386000.00;

  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(), 'rnr_payroll', v_rnr_payroll_id, 'RNR_PAYROLL', 'RnRAwardApproved', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE SET state = 'RnRAwardApproved';

  -- 11.2 Vulnerable ST R&R Payroll for Biren Murmu (Stage 13: ₹3,50,000.00)
  INSERT INTO rnr.payroll (
    id, payroll_code, proposal_id, acq_mode_id, state, family_count, total_award, is_rfctlarr_mode, rr_award_no, entry_by
  ) VALUES (
    v_rnr_payroll_211_id, 'RNR-2026-BANKOLA-002', v_proposal_id, v_acq_mode_id,
    'RnRAwardApproved', 1, 350000.00, false, 'RNR/ECL/4101/4103/0001/0211', 'system'
  ) ON CONFLICT (id) DO UPDATE SET state = 'RnRAwardApproved', total_award = 350000.00;

  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(), 'rnr_payroll', v_rnr_payroll_211_id, 'RNR_PAYROLL', 'RnRAwardApproved', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE SET state = 'RnRAwardApproved';

  -- R&R Grant Lines for Biren Murmu
  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_class, asset_type_id, asset_description, plot_no,
    quantity, unit, sor_rate_code, rate_per_unit, amount,
    rate_snapshot, entry_by
  ) VALUES (
    v_rnr_line_211_house_id, v_rnr_payroll_211_id, 'ASSET', v_biren_paf_id, v_paf_asset_211_id, v_biren_owner_id::text,
    'Biren Murmu', v_biren_pan_hash, v_biren_pan_last4, 'INDIVIDUAL',
    'STRUCTURE', 'AT_DWL_K', 'Resettlement House Construction Grant in lieu of house (RFCTLARR Sched II Para 1)', v_plot_211_no,
    1.00, 'unit', 'SOR-HOMESTEAD-01', 300000.00, 300000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 1; CIL R&R Policy 2012","entitlement_code":"HOUSE_CASH_IN_LIEU","amount":"300000.00"}'::jsonb, 'system'
  ) ON CONFLICT (id) DO UPDATE SET amount = 300000.00, plot_no = v_plot_211_no;

  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_description, quantity, unit, rate_per_unit, amount,
    rate_snapshot, entry_by
  ) VALUES (
    v_rnr_line_211_tribal_id, v_rnr_payroll_211_id, 'VULNERABLE', v_biren_paf_id, NULL, v_biren_owner_id::text,
    'Biren Murmu', v_biren_pan_hash, v_biren_pan_last4, 'INDIVIDUAL',
    'Additional One-time Resettlement Grant to Scheduled Tribe Displaced Family (RFCTLARR Schedule II Para 7)',
    1.00, 'grant', 50000.00, 50000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 7","entitlement_code":"TRIBAL_SPECIAL_GRANT","amount":"50000.00"}'::jsonb, 'system'
  ) ON CONFLICT (id) DO UPDATE SET amount = 50000.00;

  -- R&R Grant Lines for Nirmal Chandra Mondal (Stage 5: ₹3,86,000.00)
  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_class, asset_type_id, asset_description, plot_no,
    quantity, unit, sor_rate_code, rate_per_unit, amount,
    rate_snapshot, entry_by
  ) VALUES (
    v_rnr_line_205_house_id, v_rnr_payroll_id, 'ASSET', v_nirmal_paf_id, v_paf_asset_205_id, v_nirmal_owner_id::text,
    'Nirmal Chandra Mondal', v_nirmal_pan_hash, v_nirmal_pan_last4, 'INDIVIDUAL',
    'STRUCTURE', 'AT_DWL_P', 'Resettlement Assistance / Homestead Structure Compensation (CIL R&R Policy 2012)', v_plot_205_no,
    1.00, 'unit', 'SOR-HOMESTEAD-01', 300000.00, 300000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 1; CIL R&R Policy 2012","entitlement_code":"HOUSE_CASH_IN_LIEU","amount":"300000.00"}'::jsonb, 'system'
  ) ON CONFLICT (id) DO UPDATE SET amount = 300000.00, plot_no = v_plot_205_no;

  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_description, quantity, unit, rate_per_unit, amount,
    rate_snapshot, entry_by
  ) VALUES
    (v_rnr_line_205_shifting_id, v_rnr_payroll_id, 'SHIFTING', v_nirmal_paf_id, NULL, v_nirmal_owner_id::text,
     'Nirmal Chandra Mondal', v_nirmal_pan_hash, v_nirmal_pan_last4, 'INDIVIDUAL',
     'Mandatory Transportation / Shifting Allowance for Displaced Family (RFCTLARR Schedule II Para 6)',
     1.00, 'grant', 50000.00, 50000.00,
     '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 6; CIL R&R Policy 2012","entitlement_code":"SHIFTING","amount":"50000.00"}'::jsonb, 'system'),
    (v_rnr_line_205_subsistence_id, v_rnr_payroll_id, 'SHIFTING', v_nirmal_paf_id, NULL, v_nirmal_owner_id::text,
     'Nirmal Chandra Mondal', v_nirmal_pan_hash, v_nirmal_pan_last4, 'INDIVIDUAL',
     'Mandatory Subsistence Grant for 12 months (₹3,000/month, RFCTLARR Schedule II Para 5)',
     12.00, 'months', 3000.00, 36000.00,
     '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 5; CIL R&R Policy 2012","entitlement_code":"SUBSISTENCE","amount":"36000.00"}'::jsonb, 'system')
  ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount;

  -- R&R Grant Lines for Ramesh Kumar Sahoo
  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_class, asset_type_id, asset_description, plot_no,
    quantity, unit, sor_rate_code, rate_per_unit, amount,
    rate_snapshot, entry_by
  ) VALUES (
    v_rnr_line_resettlement_id, v_rnr_payroll_id, 'ASSET', v_paf_id, v_paf_asset_id, v_owner_id::text,
    'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4, 'INDIVIDUAL',
    'STRUCTURE', 'AT_DWL_P', 'Resettlement Assistance / Homestead Structure Compensation (CIL R&R Policy 2012)', v_plot_101_no,
    1.00, 'unit', 'SOR-HOMESTEAD-01', 300000.00, 300000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 1; CIL R&R Policy 2012","entitlement_code":"HOUSE_CASH_IN_LIEU","amount":"300000.00"}'::jsonb, 'system'
  ) ON CONFLICT (id) DO UPDATE SET amount = 300000.00, plot_no = v_plot_101_no;

  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_description, quantity, unit, rate_per_unit, amount,
    rate_snapshot, entry_by
  ) VALUES
    (v_rnr_line_shifting_id, v_rnr_payroll_id, 'SHIFTING', v_paf_id, NULL, v_owner_id::text,
     'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4, 'INDIVIDUAL',
     'Mandatory Transportation / Shifting Allowance for Displaced Family (RFCTLARR Schedule II Para 6)',
     1.00, 'grant', 50000.00, 50000.00,
     '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 6; CIL R&R Policy 2012","entitlement_code":"SHIFTING","amount":"50000.00"}'::jsonb, 'system'),
    (v_rnr_line_subsistence_id, v_rnr_payroll_id, 'SHIFTING', v_paf_id, NULL, v_owner_id::text,
     'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4, 'INDIVIDUAL',
     'Mandatory Subsistence Grant for 12 months (₹3,000/month, RFCTLARR Schedule II Para 5)',
     12.00, 'months', 3000.00, 36000.00,
     '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 5; CIL R&R Policy 2012","entitlement_code":"SUBSISTENCE","amount":"36000.00"}'::jsonb, 'system')
  ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount;

  -- Resettlement Colony Registration
  INSERT INTO rnr.colony (
    colony_id, colony_code, colony_name, proj_cd, mouza_lgd, total_plots, is_urban, status, entry_by
  ) VALUES (
    v_colony_id, v_colony_code, 'Bankola Model Resettlement & Rehabilitation Colony', v_proj_cd, v_mouza_lgd, 50, false, 'ACTIVE', 'system'
  ) ON CONFLICT (colony_code) DO UPDATE SET colony_name = EXCLUDED.colony_name, status = 'ACTIVE';

  -- Colony Plots: RP-101 Allotted to Ramesh Sahoo; RP-102 Vacant for Nirmal Mondal; RP-103 Vacant
  INSERT INTO rnr.colony_plot (
    id, colony_code, plot_no, area_sqm, status,
    allotted_paf_id, allotment_ref, allotted_at, allotted_by,
    possession_status, possession_date, entry_by
  ) VALUES
    (v_colony_plot_id, v_colony_code, v_plot_no_col, 100.00, 'ALLOTTED',
     v_paf_id, v_allotment_ref, clock_timestamp(), 'gm.land@coalrr.gov.in', 'POSSESSION_GIVEN', clock_timestamp(), 'system'),
    ('PLOT-COL-BANKOLA-RP102', v_colony_code, 'RP-102', 100.00, 'VACANT',
     NULL, NULL, NULL, NULL, 'PENDING', NULL, 'system'),
    ('PLOT-COL-BANKOLA-RP103', v_colony_code, 'RP-103', 100.00, 'VACANT',
     NULL, NULL, NULL, NULL, 'PENDING', NULL, 'system')
  ON CONFLICT (colony_code, plot_no) DO UPDATE
    SET status = EXCLUDED.status, allotted_paf_id = EXCLUDED.allotted_paf_id,
        possession_status = EXCLUDED.possession_status, allotment_ref = EXCLUDED.allotment_ref;

  INSERT INTO rnr.plot_allotment (
    allotment_id, allotment_ref, paf_id, colony_code, plot_no,
    plot_area_sqm, allotted_at, allotted_by, status, possession_status, order_no, entry_by
  ) VALUES (
    v_allotment_id, v_allotment_ref, v_paf_id, v_colony_code, v_plot_no_col,
    100.00, clock_timestamp(), 'gm.land@coalrr.gov.in', 'ALLOTTED', 'POSSESSION_GIVEN', v_allot_order_no, 'system'
  ) ON CONFLICT (allotment_ref) DO UPDATE
    SET status = 'ALLOTTED', possession_status = 'POSSESSION_GIVEN';

  -- ---------------------------------------------------------------------------
  -- 12. M8 DISBURSEMENT ORDERS & FORM-D PERMANENT LEDGER
  -- ---------------------------------------------------------------------------
  -- 12.1 Executed Order for Ramesh Kumar Sahoo (Baseline: ₹82,86,000.00)
  INSERT INTO disbursement.order (
    order_id, order_no, proposal_id, order_type, payee_type, owner_id,
    payee_pan_hash, payee_pan_last4, total_amount, amount_land, amount_rnr,
    status, rtgs_urn, rtgs_status, entry_by
  ) VALUES (
    v_order_id, 'DO-2026-0001', v_proposal_id, 'COMBINED', 'INDIVIDUAL', v_owner_id,
    v_pan_hash, v_pan_last4, 8286000.00, 7900000.00, 386000.00,
    'EXECUTED', 'UTR202611040001', 'SETTLED', 'system'
  ) ON CONFLICT (order_id) DO UPDATE
    SET status = 'EXECUTED', total_amount = 8286000.00, amount_land = 7900000.00, amount_rnr = 386000.00;

  INSERT INTO disbursement.order_line (
    line_id, order_id, source_module, payroll_id, payroll_line_id,
    share_reg_id, claim_id, paf_id, covers_land, monetary_in_lieu, amount, plots
  ) VALUES
    (v_order_line_id, v_order_id, 'payroll.compensation', v_payroll_id, v_line_id,
     v_share_reg_101_id, v_claim_101_id, v_paf_id, true, false, 7900000.00,
     jsonb_build_array(jsonb_build_object('schedule_id', v_schedule_101_id, 'plot_no', v_plot_101_no, 'acres', 1.5000))),
    ('ORD-LINE-235D-RNR-01', v_order_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_resettlement_id,
     v_share_reg_101_id, v_claim_101_id, v_paf_id, false, false, 300000.00, '[]'::jsonb),
    ('ORD-LINE-235D-RNR-02', v_order_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_shifting_id,
     v_share_reg_101_id, v_claim_101_id, v_paf_id, false, false, 50000.00, '[]'::jsonb),
    ('ORD-LINE-235D-RNR-03', v_order_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_subsistence_id,
     v_share_reg_101_id, v_claim_101_id, v_paf_id, false, false, 36000.00, '[]'::jsonb)
  ON CONFLICT (payroll_line_id) DO UPDATE
    SET order_id = EXCLUDED.order_id, amount = EXCLUDED.amount, plots = EXCLUDED.plots;

  -- Form-D Immutable Ledger Row for Ramesh Sahoo
  IF NOT EXISTS (SELECT 1 FROM disbursement.form_d_ledger WHERE idempotency_key = 'IDEMP-DO-2026-0001-L1') THEN
    INSERT INTO disbursement.form_d_ledger (
      id, order_id, proposal_id, payee_type, payee_pan_hash,
      payee_name, amount_land, amount_rnr, rtgs_utr_reference, idempotency_key,
      paid_at, state, entry_by
    ) VALUES (
      v_formd_id, v_order_id, v_proposal_id, 'INDIVIDUAL', v_pan_hash,
      'Ramesh Kumar Sahoo', 7900000.00, 386000.00, 'UTR202611040001', 'IDEMP-DO-2026-0001-L1',
      clock_timestamp(), 'executed', 'system'
    );
  END IF;

  -- 12.2 FINANCE_APPROVED Order for Anjali Pradhan (STAGE 6: M8 Bank RTGS Execution Ready!)
  INSERT INTO disbursement.order (
    order_id, order_no, proposal_id, order_type, payee_type, owner_id,
    payee_pan_hash, payee_pan_last4, total_amount, amount_land, amount_rnr,
    status, entry_by
  ) VALUES (
    v_order_203_id, 'DO-2026-0002', v_proposal_id, 'LAND', 'INDIVIDUAL', v_anjali_owner_id,
    v_anjali_pan_hash, v_anjali_pan_last4, 5600000.00, 5600000.00, 0.00,
    'FINANCE_APPROVED', 'system'
  ) ON CONFLICT (order_id) DO UPDATE
    SET status = 'FINANCE_APPROVED', total_amount = 5600000.00;

  INSERT INTO disbursement.order_line (
    line_id, order_id, source_module, payroll_id, payroll_line_id,
    share_reg_id, claim_id, paf_id, covers_land, monetary_in_lieu, amount, plots
  ) VALUES (
    v_order_line_203_id, v_order_203_id, 'payroll.compensation', v_payroll_203_id, v_line_203_id,
    v_share_reg_203_id, v_claim_203_id, NULL, true, true, 5600000.00,
    jsonb_build_array(jsonb_build_object('schedule_id', v_schedule_203_id, 'plot_no', v_plot_203_no, 'acres', 1.2500))
  ) ON CONFLICT (payroll_line_id) DO UPDATE
    SET order_id = EXCLUDED.order_id, amount = EXCLUDED.amount, plots = EXCLUDED.plots;

  -- 12.3 R&R Statutory Award Payment Order for Nirmal Chandra Mondal (STAGE 5/M8: ₹3,86,000.00)
  INSERT INTO disbursement.order (
    order_id, order_no, proposal_id, order_type, payee_type, owner_id,
    payee_pan_hash, payee_pan_last4, total_amount, amount_land, amount_rnr,
    status, entry_by
  ) VALUES (
    v_order_rnr_205_id, 'RNR-DO-2026-0005', v_proposal_id, 'RNR', 'INDIVIDUAL', v_nirmal_owner_id,
    v_nirmal_pan_hash, v_nirmal_pan_last4, 386000.00, 0.00, 386000.00,
    'FINANCE_APPROVED', 'system'
  ) ON CONFLICT (order_id) DO UPDATE
    SET status = 'FINANCE_APPROVED', total_amount = 386000.00, amount_rnr = 386000.00;

  INSERT INTO disbursement.order_line (
    line_id, order_id, source_module, payroll_id, payroll_line_id,
    share_reg_id, claim_id, paf_id, covers_land, monetary_in_lieu, amount, plots
  ) VALUES (
    v_order_line_rnr_205_id, v_order_rnr_205_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_205_house_id,
    v_share_reg_205_id, v_claim_205_id, v_nirmal_paf_id, false, false, 386000.00, '[]'::jsonb
  ) ON CONFLICT (payroll_line_id) DO UPDATE
    SET order_id = EXCLUDED.order_id, amount = EXCLUDED.amount, plots = EXCLUDED.plots;

  -- 12.4 Sanctioned Direct Purchase Payment Order for Alok Mukherjee (STAGE 15: ₹45,00,000.00)
  INSERT INTO disbursement.order (
    order_id, order_no, proposal_id, order_type, payee_type, owner_id,
    payee_pan_hash, payee_pan_last4, total_amount, amount_land, amount_rnr,
    status, entry_by
  ) VALUES (
    v_order_214_id, 'DO-2026-0214', v_proposal_id, 'LAND', 'INDIVIDUAL', v_alok_owner_id,
    v_alok_pan_hash, v_alok_pan_last4, 4500000.00, 4500000.00, 0.00,
    'FINANCE_APPROVED', 'system'
  ) ON CONFLICT (order_id) DO UPDATE
    SET status = 'FINANCE_APPROVED', total_amount = 4500000.00;

  INSERT INTO disbursement.order_line (
    line_id, order_id, source_module, payroll_id, payroll_line_id,
    share_reg_id, claim_id, paf_id, covers_land, monetary_in_lieu, amount, plots
  ) VALUES (
    v_order_line_214_id, v_order_214_id, 'payroll.compensation', v_payroll_214_id, v_line_214_id,
    v_share_reg_214_id, v_claim_214_id, NULL, true, true, 4500000.00,
    jsonb_build_array(jsonb_build_object('schedule_id', v_schedule_214_id, 'plot_no', v_plot_214_no, 'acres', 1.5000))
  ) ON CONFLICT (payroll_line_id) DO UPDATE
    SET order_id = EXCLUDED.order_id, amount = EXCLUDED.amount, plots = EXCLUDED.plots;

  -- ---------------------------------------------------------------------------
  -- 13. CITIZEN PUBLIC PORTAL (DEC-3 Realm Isolation & KYC-Verified Identity)
  -- ---------------------------------------------------------------------------
  INSERT INTO citizen.account (
    id, owner_id, pan_hash, full_name, kyc_status, status,
    pan_number_enc, mobile_number_enc, date_of_birth, father_husband_name, gender,
    consent_file_id, entry_ts, updt_ts, updt_by
  ) VALUES (
    v_citizen_id, v_owner_id, v_pan_hash, 'Ramesh Kumar Sahoo',
    'VERIFIED', 'ACTIVE',
    'L04waXB5MzZEb1EvbTVCWmlIWDBZUT09OlVjMDJxd1N3UmMyOStiN0YybGprZXc9PTo5UHNIeEowT1Z5RzNOZz09',
    'TnZPYXpkQkhOemlTMWVJT0hIdk90dz09OmVpMTROaTNuU3VJMlFhV05WbUI2c0E9PTpqbU8ycFByVEpIaGN5Zz09',
    '1975-06-15', 'Late Dinabandhu Sahoo', 'MALE', 'DOC-CONSENT-001',
    EXTRACT(EPOCH FROM NOW())::bigint, EXTRACT(EPOCH FROM NOW())::bigint, 'seed_pipeline'
  ) ON CONFLICT (pan_hash) DO UPDATE
    SET owner_id = EXCLUDED.owner_id, full_name = EXCLUDED.full_name, kyc_status = 'VERIFIED', status = 'ACTIVE';

  INSERT INTO citizen.consent (
    id, citizen_id, purpose, consent_text, ip_address, granted_at
  ) VALUES (
    v_consent_id, v_citizen_id, 'DPDP_ACT_2023_v2023.1',
    'I confirm that the provided name, PAN, DOB and mobile details are accurate and belong to me as per official records (DPDP Act 2023 v2023.1).',
    '127.0.0.1', NOW()
  ) ON CONFLICT (id) DO UPDATE SET granted_at = EXCLUDED.granted_at;

  INSERT INTO citizen.session (
    id, citizen_id, token, expires_at, ip_address, entry_ts
  ) VALUES (
    v_session_id, v_citizen_id, 'demo-citizen-session-ramesh-sahoo-9876543210',
    NOW() + INTERVAL '30 days', '127.0.0.1', NOW()
  ) ON CONFLICT (id) DO UPDATE SET token = EXCLUDED.token, expires_at = EXCLUDED.expires_at;

  UPDATE claims.form_i_claim
  SET citizen_id = v_citizen_id
  WHERE id = v_claim_101_id;

  -- ---------------------------------------------------------------------------
  -- 14. M9 NOMINEE POOL & M10 EMPLOYMENT APPOINTMENT (BR-1, BR-2, BR-10)
  -- ---------------------------------------------------------------------------
  -- Pooled Acreage = 1.5000 (Plot 101) + 0.7500 (Plot 102) = 2.2500 ac (>= 2.0000 ac threshold)
  INSERT INTO employment.nominee_pool (
    pool_id, nominee_pan_hash, proj_cd, nominee_name,
    pooled_acreage, status, threshold_met, apply_button_unlocked,
    consumed_ts, entry_by, entry_ts, updt_ts, threshold_met_ts,
    nominee_pan_last4, relationship_with_landloser, owner_id
  ) VALUES (
    v_pool_id, v_nominee_pan_hash, v_proj_cd, 'Rajesh Sahoo',
    2.2500, 'CONSUMED', true, false,
    EXTRACT(EPOCH FROM now())::bigint, 'system', EXTRACT(EPOCH FROM now())::bigint, EXTRACT(EPOCH FROM now())::bigint, EXTRACT(EPOCH FROM now())::bigint,
    v_nominee_pan_last4, 'SON', v_owner_id
  ) ON CONFLICT (pool_id) DO UPDATE
    SET pooled_acreage = 2.2500, status = 'CONSUMED', threshold_met = true, apply_button_unlocked = false;

  INSERT INTO employment.nominee_pool_contribution (
    id, pool_id, share_acres, status, nomination_source,
    share_reg_id, owner_id, plot_id, form_i_claim_id,
    form_i_claim_plot_id, xor_checked, consumed_ts, entry_by
  ) VALUES
    (v_contrib_1_id, v_pool_id, 1.5000, 'CONSUMED', 'PORTAL',
     v_share_reg_101_id, v_owner_id::text, v_plot_101_id::text, v_claim_101_id,
     v_claim_plot_101_id, true, EXTRACT(EPOCH FROM now())::bigint, 'system'),
    (v_contrib_2_id, v_pool_id, 0.7500, 'CONSUMED', 'PORTAL',
     v_share_reg_102_id, v_savitri_owner_id::text, v_plot_102_id::text, v_claim_102_id,
     v_claim_plot_102_id, true, EXTRACT(EPOCH FROM now())::bigint, 'system')
  ON CONFLICT (pool_id, share_reg_id) DO UPDATE
    SET share_acres = EXCLUDED.share_acres, status = 'CONSUMED', xor_checked = true;

  -- 14.2 Active Forming Nominee Pool for Kamal Das & Sukumar Das (STAGE 14: Dynamic Threshold Unlock)
  -- Currently contributed: Plot 212 (1.1000 Ac) -> threshold_met = false
  -- Next step for user manual test: contribute Plot 213 (0.9500 Ac) in M9 to reach 2.0500 Ac and unlock Apply!
  INSERT INTO employment.nominee_pool (
    pool_id, nominee_pan_hash, proj_cd, nominee_name,
    pooled_acreage, status, threshold_met, apply_button_unlocked,
    consumed_ts, entry_by, entry_ts, updt_ts, threshold_met_ts,
    nominee_pan_last4, relationship_with_landloser, owner_id
  ) VALUES (
    v_pool_das_id, v_amit_nominee_pan_hash, v_proj_cd, 'Amit Das',
    1.1000, 'FORMING', false, false,
    NULL, 'system', EXTRACT(EPOCH FROM now())::bigint, EXTRACT(EPOCH FROM now())::bigint, NULL,
    v_amit_nominee_pan_last4, 'NEPHEW', v_kamal_owner_id
  ) ON CONFLICT (pool_id) DO UPDATE
    SET pooled_acreage = 1.1000, status = 'FORMING', threshold_met = false, apply_button_unlocked = false;

  INSERT INTO employment.nominee_pool_contribution (
    id, pool_id, share_acres, status, nomination_source,
    share_reg_id, owner_id, plot_id, form_i_claim_id,
    form_i_claim_plot_id, xor_checked, consumed_ts, entry_by
  ) VALUES (
    v_contrib_das_1_id, v_pool_das_id, 1.1000, 'ACTIVE', 'PORTAL',
    v_share_reg_212_id, v_kamal_owner_id::text, v_plot_212_id::text, v_claim_212_id,
    v_claim_plot_212_id, true, NULL, 'system'
  ) ON CONFLICT (pool_id, share_reg_id) DO UPDATE
    SET share_acres = EXCLUDED.share_acres, status = 'ACTIVE', xor_checked = true;

  -- M10 Employment Application (APPOINTED)
  INSERT INTO employment.application (
    application_id, application_code, proj_cd, pool_id,
    nominee_pan_hash, nominee_owner_id, nominee_name, nominee_gender,
    nominee_category, nominee_dob, nominee_education, nominee_address,
    nominee_phone, state, form_v_data, form_vi_data, form_c_data,
    screening_data, female_counselling_data, publication_data,
    publication_expires_ts, appointment_data, job_serial_no, job_serial_code,
    quota_total_at_appointment, entry_by
  ) VALUES (
    v_application_id, 'EMP/19410141030001/0001', v_proj_cd, v_pool_id,
    v_nominee_pan_hash, NULL, 'Rajesh Sahoo', 'M',
    'General', '2000-03-15'::date, 'Diploma in Mechanical Engineering',
    'Village Bankola, Post Ukhra, Dist Paschim Bardhaman, West Bengal 713363',
    '9876543210', 'APPOINTED',
    jsonb_build_object(
      'form_v_ref', 'FORM-V/2026/0001', 'nominee_name', 'Rajesh Sahoo', 'dob', '2000-03-15',
      'total_pooled_acres', 2.2500, 'contributing_plots', jsonb_build_array(v_plot_101_no, v_plot_102_no)
    ),
    jsonb_build_object('declaration_ref', 'FORM-VI/2026/0001', 'declared_by', 'Rajesh Sahoo', 'no_other_employment', true),
    jsonb_build_object('consensus_ref', 'FORM-C/2026/0001', 'designated_nominee', 'Rajesh Sahoo', 'family_head', 'Ramesh Kumar Sahoo'),
    jsonb_build_object('committee', 'HQ Screening Committee', 'recommendation', 'RECOMMENDED', 'post_recommended', 'Cat-I General Mazdoor'),
    NULL,
    jsonb_build_object('notice_ref', 'ECL/NOTICE/EMP/2026/4101-01', 'objection_count', 0, 'clearance_certified', true),
    1793663999,
    jsonb_build_object(
      'appointment_order_no', 'ECL/HQ/PERS/EE/2026/APPT-0001', 'appointed_by', 'gm.personnel@coalrr.gov.in',
      'post_title', 'Cat-I General Mazdoor (Colliery Trainee)', 'job_serial_code', 'JOB/19410141030001/0001'
    ),
    1, 'JOB/19410141030001/0001', 50, 'system'
  ) ON CONFLICT (application_id) DO UPDATE
    SET state = 'APPOINTED', job_serial_no = 1, job_serial_code = 'JOB/19410141030001/0001';

  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(), 'employment_application', v_application_id::text, 'EMPLOYMENT_APP', 'Appointed', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE SET state = 'Appointed';

  INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
  VALUES
    ('EMPLOYMENT_APPLICATION', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('EMPLOYMENT_JOB_SERIAL', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('employment_application', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('job_serial', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint)
  ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq);

  -- Entitlement Ledger Append-Only Records
  IF NOT EXISTS (SELECT 1 FROM disbursement.entitlement_ledger WHERE nominee_pool_id = v_pool_id::text AND delta_type = 'AREA_CONSUMED') THEN
    INSERT INTO disbursement.entitlement_ledger (
      entry_id, proj_cd, delta_type, owner_id, payee_pan_hash, nominee_pool_id,
      employment_app_id, area_delta_acres, job_serial_no, job_serial_code, reason, entry_by
    ) VALUES (
      'ENT-LEDGER-235D-AREA-01', v_proj_cd, 'AREA_CONSUMED', v_owner_id, v_nominee_pan_hash, v_pool_id::text,
      v_application_id::text, 2.2500, 1, 'JOB/19410141030001/0001',
      'Pool acreage consumed for employment appointment — serial JOB/19410141030001/0001', 'system'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM disbursement.entitlement_ledger WHERE nominee_pool_id = v_pool_id::text AND delta_type = 'JOB_CONSUMED') THEN
    INSERT INTO disbursement.entitlement_ledger (
      entry_id, proj_cd, delta_type, owner_id, payee_pan_hash, nominee_pool_id,
      employment_app_id, job_delta, job_serial_no, job_serial_code, reason, entry_by
    ) VALUES (
      'ENT-LEDGER-235D-JOB-01', v_proj_cd, 'JOB_CONSUMED', v_owner_id, v_nominee_pan_hash, v_pool_id::text,
      v_application_id::text, 1, 1, 'JOB/19410141030001/0001',
      'Job serial JOB/19410141030001/0001 consumed from project quota', 'system'
    );
  END IF;

  -- Gate 9: Statutory Offline Milestones (COMPLETED) for APPOINTED Application
  INSERT INTO public.manual_milestone (
    id, entity_type, entity_id, milestone_type,
    authority_name, reference_no, sent_at, received_at,
    outcome, remarks, entry_by, entry_ts, updt_ts, updt_by
  )
  SELECT
    gen_random_uuid(),
    'employment_application',
    v_application_id::text,
    v.milestone_type,
    v.authority_name,
    v.reference_no,
    v.sent_at,
    v.received_at,
    'COMPLETED',
    v.remarks,
    'system',
    clock_timestamp(),
    clock_timestamp(),
    'system'
  FROM (
    VALUES
      ('SCREENING_COMMITTEE_CLEARANCE', 'HQ 3-Member Screening Committee (L&RE)', 'ECL/HQ/LRE/SC/2026/0104', '2026-10-08T10:00:00Z'::timestamptz, '2026-10-10T16:30:00Z'::timestamptz, 'Recommended 2.2500 ac pool for Rajesh Sahoo (Cat-I General Mazdoor)'),
      ('GAZETTE_PUBLICATION', 'ECL HQ Public Notice Portal & Gazette Cell', 'ECL/NOTICE/EMP/2026/4101-01', '2026-10-12T00:00:00Z'::timestamptz, '2026-11-02T23:59:59Z'::timestamptz, '21-day statutory public objection window completed with 0 objections'),
      ('MEDICAL_FITNESS_CERTIFICATE', 'Colliery Medical Board (IME), Bankola Area', 'ECL/MED/IME/2026/4101-088', '2026-10-18T09:00:00Z'::timestamptz, '2026-10-20T14:00:00Z'::timestamptz, 'Form-XXII Initial Medical Examination (IME) declared FIT (Category A-1)'),
      ('POLICE_VERIFICATION_CLEARANCE', 'Office of Superintendent of Police, Paschim Bardhaman', 'WB/PB/VR/2026/1941-77', '2026-10-15T11:00:00Z'::timestamptz, '2026-10-28T15:45:00Z'::timestamptz, 'Character & antecedents verification cleared with zero adverse remarks'),
      ('DIRECTOR_PERSONNEL_SANCTION', 'Director (Personnel), Eastern Coalfields Limited', 'ECL/HQ/DP/EMP/2026/0412', '2026-11-03T10:30:00Z'::timestamptz, '2026-11-05T17:00:00Z'::timestamptz, 'Offline administrative consent recorded for land-loser employment'),
      ('CMD_SANCTION', 'Chairman-cum-Managing Director, ECL', 'ECL/HQ/CMD/SANCTION/2026/0198', '2026-11-06T10:00:00Z'::timestamptz, '2026-11-08T16:15:00Z'::timestamptz, 'Offline CMD executive sanction order for appointment & serial allocation'),
      ('BOARD_RESOLUTION', 'Corporate Board of Directors, ECL', 'ECL/BOARD/RES/2026/11-04', '2026-11-09T11:00:00Z'::timestamptz, '2026-11-10T18:00:00Z'::timestamptz, 'Corporate Board resolution ratifying land-loser employment appointment')
  ) AS v(milestone_type, authority_name, reference_no, sent_at, received_at, remarks)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.manual_milestone m
    WHERE m.entity_type = 'employment_application'
      AND m.entity_id = v_application_id::text
      AND m.milestone_type = v.milestone_type
      AND m.outcome = 'COMPLETED'
  );

  RAISE NOTICE 'Enterprise demo pipeline and stage fixtures successfully reconciled across M2, M3, M4, M5, M6, M7, M8, M9, M10, and Citizen Portal!';
END $$;

-- -----------------------------------------------------------------------------
-- 15. CITIZEN CAPABILITIES FUNCTION (Synchronized with M6 PAF Census & M9/M10 Employment)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION citizen.get_capabilities(p_pan_hash character)
RETURNS jsonb
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  v_result      JSONB;
  v_owner_id    UUID;
  v_citizen_id  UUID;
BEGIN
  SELECT id INTO v_citizen_id FROM citizen.account WHERE pan_hash = p_pan_hash;
  SELECT owner_id INTO v_owner_id FROM citizen.account WHERE pan_hash = p_pan_hash;

  SELECT jsonb_build_object(
    'land_owner_id', v_owner_id,
    'kyc_status', (
      SELECT kyc_status FROM citizen.account WHERE id = v_citizen_id
    ),
    'claims', (
      SELECT COALESCE(json_agg(json_build_object(
        'id', fic.id,
        'claim_code', fic.claim_code,
        'state', fic.state,
        'submitted_at', fic.submitted_at,
        'transparency_window_ends_at', fic.transparency_window_ends_at,
        'form_v_eligible', fic.form_v_eligible,
        'ecl_approval_status', fic.ecl_approval_status,
        'plots', (
          SELECT COALESCE(json_agg(json_build_object(
            'id', fcp.id,
            'plot_no', fcp.plot_no,
            'khatian_no', fcp.khatian_no,
            'own_share_acres', fcp.own_share_acres,
            'total_ror_area', fcp.total_ror_area,
            'opted_monetary', fcp.opted_monetary_in_lieu,
            'title_approval_status', fcp.title_approval_status
          )), '[]'::json)
          FROM claims.form_i_claim_plot fcp
          WHERE fcp.form_i_claim_id = fic.id
        )
      )), '[]'::json)
      FROM claims.form_i_claim fic
      WHERE fic.citizen_id = v_citizen_id
         OR (v_owner_id IS NOT NULL AND fic.owner_id = v_owner_id)
         OR fic.citizen_id_hash = p_pan_hash
    ),
    'share_register_entries', (
      SELECT COALESCE(json_agg(json_build_object(
        'share_reg_id', sr.share_reg_id,
        'schedule_id', sr.schedule_id,
        'plot_id', sr.plot_id,
        'share_status', sr.share_status,
        'acq_mode_id', sr.acq_mode_id
      )), '[]'::json)
      FROM claims.share_register sr
      WHERE (v_owner_id IS NOT NULL AND sr.owner_id = v_owner_id)
         OR (v_citizen_id IS NOT NULL AND sr.claim_id IN (
              SELECT id::text FROM claims.form_i_claim WHERE citizen_id = v_citizen_id))
    ),
    'paf_families', (
      SELECT COALESCE(json_agg(json_build_object(
        'paf_id', pf.paf_id,
        'family_head_name', pf.family_head_name,
        'category', pf.category,
        'census_state', pf.census_state,
        'proj_cd', pf.proj_cd,
        'proposal_id', pf.proposal_id,
        'members', (
          SELECT COALESCE(json_agg(json_build_object(
            'member_id', pfm.member_id,
            'member_name', pfm.member_name,
            'relation', pfm.relation,
            'age', pfm.age,
            'gender', pfm.gender,
            'aadhaar_last4', pfm.aadhaar_last4,
            'pan_last4', pfm.pan_last4,
            'is_dependent', pfm.is_dependent
          )), '[]'::json)
          FROM paf.paf_family_member pfm
          WHERE pfm.paf_id = pf.paf_id
        ),
        'card', (
          SELECT json_build_object(
            'card_id', pc.card_id,
            'card_no', pc.card_no,
            'card_type', pc.card_type,
            'card_status', pc.card_status,
            'card_data', pc.card_data,
            'qr_code_data', pc.qr_code_data,
            'issued_ts', pc.issued_ts
          )
          FROM paf.paf_card pc
          WHERE pc.paf_id = pf.paf_id AND pc.card_status = 'ACTIVE'
          ORDER BY pc.issued_ts DESC
          LIMIT 1
        ),
        'assets', (
          SELECT COALESCE(json_agg(json_build_object(
            'asset_id', pa.asset_id,
            'asset_class', pa.asset_class,
            'asset_type', pa.asset_type,
            'description', pa.description,
            'quantity', pa.quantity,
            'unit', pa.unit,
            'dimensions', pa.dimensions
          )), '[]'::json)
          FROM paf.paf_asset pa
          WHERE pa.paf_id = pf.paf_id AND pa.asset_state = 'ACTIVE'
        )
      )), '[]'::json)
      FROM paf.paf_family pf
      WHERE pf.pan_hash = p_pan_hash
         OR (v_owner_id IS NOT NULL AND pf.owner_id = v_owner_id)
    ),
    'nominee_pools', (
      SELECT COALESCE(json_agg(json_build_object(
        'pool_id', np.pool_id,
        'nominee_name', np.nominee_name,
        'nominee_pan_last4', np.nominee_pan_last4,
        'relationship_with_landloser', np.relationship_with_landloser,
        'pooled_acreage', np.pooled_acreage,
        'threshold_met', np.threshold_met,
        'status', np.status,
        'apply_button_unlocked', np.apply_button_unlocked,
        'contributions', (
          SELECT COALESCE(json_agg(json_build_object(
            'id', npc.id,
            'share_reg_id', npc.share_reg_id,
            'share_acres', npc.share_acres,
            'status', npc.status,
            'nomination_source', npc.nomination_source,
            'xor_checked', npc.xor_checked
          )), '[]'::json)
          FROM employment.nominee_pool_contribution npc
          WHERE npc.pool_id = np.pool_id
        ),
        'application', (
          SELECT json_build_object(
            'application_id', ea.application_id,
            'application_code', ea.application_code,
            'state', ea.state,
            'job_serial_code', ea.job_serial_code,
            'job_serial_no', ea.job_serial_no,
            'appointment_data', ea.appointment_data
          )
          FROM employment.application ea
          WHERE ea.pool_id = np.pool_id
          LIMIT 1
        )
      )), '[]'::json)
      FROM employment.nominee_pool np
      WHERE (v_owner_id IS NOT NULL AND np.owner_id = v_owner_id)
         OR np.nominee_pan_hash = p_pan_hash
         OR EXISTS (
           SELECT 1 FROM employment.nominee_pool_contribution npc2
           JOIN claims.share_register sr2 ON sr2.share_reg_id = npc2.share_reg_id
           WHERE npc2.pool_id = np.pool_id
             AND (sr2.pan_hash = p_pan_hash OR (v_owner_id IS NOT NULL AND sr2.owner_id = v_owner_id))
         )
    ),
    'already_employed', (
      (v_owner_id IS NOT NULL AND EXISTS(
        SELECT 1 FROM disbursement.entitlement_ledger el
        WHERE el.owner_id = v_owner_id AND el.delta_type = 'JOB_CONSUMED'
      ))
      OR EXISTS(
        SELECT 1 FROM disbursement.entitlement_ledger el
        WHERE el.payee_pan_hash = p_pan_hash AND el.delta_type = 'JOB_CONSUMED'
      )
      OR EXISTS(
        SELECT 1 FROM employment.application ea
        WHERE (ea.nominee_pan_hash = p_pan_hash OR ea.pool_id IN (
          SELECT pool_id FROM employment.nominee_pool WHERE owner_id = v_owner_id
        )) AND ea.state = 'APPOINTED'
      )
    )
  ) INTO v_result;

  RETURN v_result;
END; $$;

COMMIT;
