-- ==============================================================================
-- Pipeline Seed: Demo Cross-Module Integration (M2 -> M3 -> M4 <-> M6 PAF -> M7 R&R)
-- Target Proposal: 235d4791-928f-4cc7-a3f7-9100096013dc
-- Target Project:  ECL/4101/4103/0001
-- Identity:        Ramesh Kumar Sahoo (PAN ending 970K)
-- PAF Family ID:   4101847293051640
-- Invariants:      BR-1, BR-2, BR-3, BR-6, BR-9, BR-19, BR-46, DEC-36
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
-- 0. CONSTANTS & ANCHORS
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_proposal_id CONSTANT UUID := '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid;
  v_proj_cd     CONSTANT VARCHAR(30) := '19410141030001';
  v_owner_id    CONSTANT UUID := 'b1010001-0000-4000-8000-000000000001'::uuid;
  v_pan_hash    CONSTANT CHAR(64) := 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef';
  v_pan_last4   CONSTANT VARCHAR(4) := '970K';
  v_paf_id      CONSTANT VARCHAR(64) := '4101847293051640';
  v_khatian_id  VARCHAR(64);
  v_kp_id       CONSTANT UUID := 'b1010002-0000-4000-8000-000000000001'::uuid;
  v_share_id    CONSTANT UUID := 'b1010003-0000-4000-8000-000000000001'::uuid;
  v_share_reg_id CONSTANT VARCHAR(64) := 'SR-235D-4101-101';
  v_claim_id    CONSTANT VARCHAR(36) := 'CLM-2026-4101-0001';
  v_claim_plot_id CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0001';
  v_payroll_id  CONSTANT VARCHAR(64) := 'PR-PAYROLL-235D-0001';
  v_line_id     CONSTANT VARCHAR(64) := 'PR-LINE-235D-0001';
  v_order_id    CONSTANT UUID := 'b1010004-0000-4000-8000-000000000001'::uuid;
  v_order_line_id CONSTANT VARCHAR(64) := 'ORD-LINE-235D-0001';
  v_formd_id    CONSTANT VARCHAR(64) := 'FORMD-235D-0001';

  -- Savitri Sahoo (Spouse, Co-contributor for Plot 102)
  v_savitri_owner_id CONSTANT UUID := 'b1010001-0000-4000-8000-000000000002'::uuid;
  v_savitri_pan_hash CONSTANT CHAR(64) := 'a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8821';
  v_savitri_pan_last4 CONSTANT VARCHAR(4) := '8821';

  -- Rajesh Sahoo (Son, Designated Nominee)
  v_nominee_pan_hash CONSTANT CHAR(64) := 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122';
  v_nominee_pan_last4 CONSTANT VARCHAR(4) := '1122';

  -- Plot 102 IDs
  v_khatian_102_id  VARCHAR(64);
  v_plot_102_id     BIGINT;
  v_schedule_102_id BIGINT;
  v_kp_102_id       CONSTANT UUID := 'b1010002-0000-4000-8000-000000000002'::uuid;
  v_share_102_id    CONSTANT UUID := 'b1010003-0000-4000-8000-000000000002'::uuid;
  v_share_reg_102_id CONSTANT VARCHAR(64) := 'SR-235D-4101-102';
  v_claim_102_id    CONSTANT VARCHAR(36) := 'CLM-2026-4101-0002';
  v_claim_plot_102_id CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0002';

  -- M9/M10 Employment IDs
  v_pool_id         CONSTANT UUID := 'e1010001-0000-4000-8000-000000000001'::uuid;
  v_contrib_1_id    CONSTANT UUID := 'e1010002-0000-4000-8000-000000000001'::uuid;
  v_contrib_2_id    CONSTANT UUID := 'e1010002-0000-4000-8000-000000000002'::uuid;
  v_application_id  CONSTANT UUID := 'e1010003-0000-4000-8000-000000000001'::uuid;

  -- M7 R&R Constants
  v_paf_asset_id CONSTANT VARCHAR(64) := 'AST-4101-HOMESTEAD-001';
  v_rnr_payroll_id CONSTANT VARCHAR(64) := 'RNR-PR-235D-0001';
  v_rnr_line_resettlement_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0001';
  v_rnr_line_shifting_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0002';
  v_rnr_line_subsistence_id CONSTANT VARCHAR(64) := 'RNR-LINE-235D-0003';
  v_colony_id   CONSTANT UUID := 'c1010001-0000-4000-8000-000000000001'::uuid;
  v_colony_code CONSTANT VARCHAR(50) := 'COL-BANKOLA-01';
  v_colony_plot_id CONSTANT VARCHAR(64) := 'PLOT-COL-BANKOLA-RP101';
  v_plot_no     CONSTANT VARCHAR(30) := 'RP-101';
  v_allotment_id CONSTANT UUID := 'a1010001-0000-4000-8000-000000000001'::uuid;
  v_allotment_ref CONSTANT VARCHAR(100) := 'ALLOT/COL-BANKOLA-01/2026/0001';
  v_allot_order_no CONSTANT VARCHAR(100) := 'RNR-ORD-2026-RP101';
  
  -- Citizen Portal Constants
  v_citizen_id   CONSTANT UUID := 'b1010005-0000-4000-8000-000000000001'::uuid;
  v_consent_id   CONSTANT UUID := 'b1010006-0000-4000-8000-000000000001'::uuid;
  v_session_id   CONSTANT UUID := 'b1010007-0000-4000-8000-000000000001'::uuid;

  v_mouza_lgd   BIGINT;
  v_jl_no       VARCHAR(10);
  v_acq_mode_id BIGINT;
  v_schedule_id BIGINT;
  v_plot_id     BIGINT;
BEGIN
  -- Resolve Mouza Bankola (or active fallback)
  SELECT mouza_lgd, COALESCE(jl_no, '10') INTO v_mouza_lgd, v_jl_no
  FROM master.mouza
  WHERE mouza_en ILIKE '%Bankola%' OR is_active = true
  ORDER BY (mouza_en ILIKE '%Bankola%') DESC
  LIMIT 1;

  -- BR-32 SSoT Formula: khatian_id = mouza_lgd + khatian_type (1 = LR) + khatian_no (101)
  v_khatian_id := v_mouza_lgd::text || '1101';
  v_khatian_102_id := v_mouza_lgd::text || '1102';

  -- Ensure Target Proposal Exists
  SELECT acq_mode_id INTO v_acq_mode_id
  FROM acquisition.acq_proposal
  WHERE proposal_id = v_proposal_id;

  IF v_acq_mode_id IS NULL THEN
    v_acq_mode_id := 1; -- Default CBA Mode
    INSERT INTO acquisition.acq_proposal (
      proposal_id, proposal_no, proj_cd, area_cd, mine_cd, acq_mode_id,
      overall_status, purpose_justification, tot_acq_area, is_within_pr_limit, entry_by
    ) VALUES (
      v_proposal_id, 'PROP-2026-BANKOLA-001', v_proj_cd, '4101', '4103', v_acq_mode_id,
      'AdministrativeApproval', 'Demo Cross-Module Integration Proposal', 2.2500, true, 'system'
    ) ON CONFLICT (proposal_id) DO UPDATE SET overall_status = 'AdministrativeApproval', tot_acq_area = 2.2500;
  END IF;

  -- ---------------------------------------------------------------------------
  -- 1. MASTER LANDOWNER (Canonical Identity Anchor)
  -- ---------------------------------------------------------------------------
  INSERT INTO master.land_owner (
    owner_id, pan_hash, pan_last4, full_name, owner_type, owner_code, entry_by
  ) VALUES (
    v_owner_id, v_pan_hash, v_pan_last4, 'Ramesh Kumar Sahoo', 'PERSON', 'OWN-4101-0001', 'system'
  ) ON CONFLICT (owner_id) DO UPDATE 
    SET pan_hash = EXCLUDED.pan_hash, pan_last4 = EXCLUDED.pan_last4, full_name = EXCLUDED.full_name;

  INSERT INTO master.land_owner (
    owner_id, pan_hash, pan_last4, full_name, owner_type, owner_code, entry_by
  ) VALUES (
    v_savitri_owner_id, v_savitri_pan_hash, v_savitri_pan_last4, 'Savitri Sahoo', 'PERSON', 'OWN-4101-0002', 'system'
  ) ON CONFLICT (owner_id) DO UPDATE 
    SET pan_hash = EXCLUDED.pan_hash, pan_last4 = EXCLUDED.pan_last4, full_name = EXCLUDED.full_name;

  -- ---------------------------------------------------------------------------
  -- 2. M6 PAF CENSUS FAMILY LINKAGE & HOMESTEAD STRUCTURE ASSET
  -- ---------------------------------------------------------------------------
  INSERT INTO paf.paf_family (
    paf_id, proposal_id, proj_cd, family_head_name, pan_hash, pan_last4,
    pan_verified, category, dependency_years, sc_st_obc, census_state, source, entry_by, entry_ts, owner_id
  ) VALUES (
    v_paf_id, v_proposal_id, v_proj_cd, 'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4,
    true, 'LANDOWNER', 5, 'GENERAL', 'LOCKED', 'FIELD_APP', 'system', (EXTRACT(EPOCH FROM now()))::bigint, v_owner_id
  ) ON CONFLICT (paf_id) DO UPDATE
    SET proposal_id = EXCLUDED.proposal_id,
        proj_cd = EXCLUDED.proj_cd,
        owner_id = EXCLUDED.owner_id,
        category = 'LANDOWNER',
        dependency_years = 5,
        census_state = 'LOCKED',
        family_head_name = EXCLUDED.family_head_name,
        pan_hash = EXCLUDED.pan_hash,
        pan_last4 = EXCLUDED.pan_last4;

  -- M6 Family Member Roster: Savitri Sahoo (Spouse), Rajesh Sahoo (Son, age 26, PAN 1122), Priya Sahoo (Daughter)
  INSERT INTO paf.paf_family_member (
    member_id, paf_id, member_name, relation, age, gender,
    aadhaar_last4, pan_hash, pan_last4, is_dependent, entry_by, entry_ts, owner_id
  ) VALUES
    ('MEM/4101847293051640/01', v_paf_id, 'Savitri Sahoo', 'SPOUSE', 48, 'F', '5501', v_savitri_pan_hash, v_savitri_pan_last4, true, 'system', EXTRACT(EPOCH FROM now())::bigint, v_savitri_owner_id),
    ('MEM/4101847293051640/02', v_paf_id, 'Rajesh Sahoo', 'SON', 26, 'M', '5502', v_nominee_pan_hash, v_nominee_pan_last4, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL),
    ('MEM/4101847293051640/03', v_paf_id, 'Priya Sahoo', 'DAUGHTER', 22, 'F', '5503', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM now())::bigint, NULL)
  ON CONFLICT (paf_id, member_name, relation) DO UPDATE
    SET age = EXCLUDED.age,
        gender = EXCLUDED.gender,
        aadhaar_last4 = EXCLUDED.aadhaar_last4,
        pan_hash = EXCLUDED.pan_hash,
        pan_last4 = EXCLUDED.pan_last4,
        is_dependent = EXCLUDED.is_dependent,
        owner_id = EXCLUDED.owner_id;

  -- ---------------------------------------------------------------------------
  -- 3. M2 PLOT CATALOG & PROPOSAL SCHEDULE
  -- ---------------------------------------------------------------------------
  -- Plot 101 (1.5000 ac) - Marked TAKEN for Gate 8 compliance
  INSERT INTO master.land_plot (
    mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by
  ) VALUES (
    v_mouza_lgd, 'LR', '101', '', v_jl_no, 1.5000, true, 'system'
  ) ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE
    SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  IF v_plot_id IS NULL THEN
    SELECT plot_id INTO v_plot_id
    FROM master.land_plot
    WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '101' AND bata_no = '';
  END IF;

  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, mouza_lgd, jl_no, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area,
    acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, '101', v_mouza_lgd, v_jl_no, v_plot_id,
    1.5000, 1.5000, 0.0000,
    'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id,
        to_be_acquired_area = EXCLUDED.to_be_acquired_area,
        total_ror_area = EXCLUDED.total_ror_area,
        previously_purchased_area = EXCLUDED.previously_purchased_area,
        acq_status = 'VERIFIED',
        poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  IF v_schedule_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_id
    FROM acquisition.plot_schedule
    WHERE proposal_id = v_proposal_id AND plot_no = '101';
  END IF;

  -- Plot 102 (0.7500 ac for Savitri Sahoo - Contiguous Share for >= 2.0000 ac threshold)
  INSERT INTO master.land_plot (
    mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by
  ) VALUES (
    v_mouza_lgd, 'LR', '102', '', v_jl_no, 0.7500, true, 'system'
  ) ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE
    SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_102_id;

  IF v_plot_102_id IS NULL THEN
    SELECT plot_id INTO v_plot_102_id
    FROM master.land_plot
    WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '102' AND bata_no = '';
  END IF;

  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, mouza_lgd, jl_no, plot_id,
    to_be_acquired_area, total_ror_area, previously_purchased_area,
    acq_status, poss_status, entry_by
  ) VALUES (
    v_proposal_id, '102', v_mouza_lgd, v_jl_no, v_plot_102_id,
    0.7500, 0.7500, 0.0000,
    'VERIFIED', 'TAKEN', 'system'
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE
    SET plot_id = EXCLUDED.plot_id,
        to_be_acquired_area = EXCLUDED.to_be_acquired_area,
        total_ror_area = EXCLUDED.total_ror_area,
        previously_purchased_area = EXCLUDED.previously_purchased_area,
        acq_status = 'VERIFIED',
        poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_102_id;

  IF v_schedule_102_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_102_id
    FROM acquisition.plot_schedule
    WHERE proposal_id = v_proposal_id AND plot_no = '102';
  END IF;

  INSERT INTO acquisition.plot_schedule_land_type (
    schedule_id, landt_id, sub_landt_id, area, area_to_acquire, entry_by
  ) VALUES (
    v_schedule_102_id, 2, 7, 0.7500, 0.7500, 'system'
  ) ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE
    SET area = EXCLUDED.area,
        area_to_acquire = EXCLUDED.area_to_acquire;

  IF v_schedule_id IS NULL THEN
    SELECT schedule_id INTO v_schedule_id
    FROM acquisition.plot_schedule
    WHERE proposal_id = v_proposal_id AND plot_no = '101';
  END IF;

  -- Master Land Classification (master.landtype: 2 = Tenancy Land, 7 = Rayati Land)
  INSERT INTO acquisition.plot_schedule_land_type (
    schedule_id, landt_id, sub_landt_id, area, area_to_acquire, entry_by
  ) VALUES (
    v_schedule_id, 2, 7, 1.5000, 1.5000, 'system'
  ) ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE
    SET area = EXCLUDED.area,
        area_to_acquire = EXCLUDED.area_to_acquire;

  -- Link residential structure to plot schedule (BR-46 Displaced eligibility requirement)
  INSERT INTO paf.paf_asset (
    asset_id, paf_id, asset_class, asset_type, description,
    quantity, unit, schedule_id, mouza_lgd, plot_no,
    freeze_status, asset_state, entry_by, entry_ts
  ) VALUES (
    v_paf_asset_id, v_paf_id, 'STRUCTURE', 'HOMESTEAD', 'Residential Pucca Homestead Dwelling Structure',
    1.00, 'unit', v_schedule_id, v_mouza_lgd, '101',
    'LOCKED', 'ACTIVE', 'system', (EXTRACT(EPOCH FROM now()))::bigint
  ) ON CONFLICT (asset_id) DO UPDATE
    SET asset_state = 'ACTIVE',
        freeze_status = 'LOCKED',
        description = EXCLUDED.description;

  -- ---------------------------------------------------------------------------
  -- 4. M3 KHATIAN, SHARES & SHARE REGISTER
  -- ---------------------------------------------------------------------------
  INSERT INTO master.khatian (
    khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by
  ) VALUES (
    v_khatian_id, '101/1', v_mouza_lgd, '1', 1.5000, 'system'
  ) ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  -- Remove any conflicting khatian_plot row holding this (khatian_id, plot_id) under a different UUID
  DELETE FROM master.khatian_plot
  WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;

  INSERT INTO master.khatian_plot (
    khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by
  ) VALUES (
    v_kp_id, v_khatian_id, v_plot_id, 1.5000, 'system'
  ) ON CONFLICT (khatian_plot_id) DO UPDATE
    SET khatian_id = EXCLUDED.khatian_id,
        plot_id = EXCLUDED.plot_id,
        plot_share_acres = EXCLUDED.plot_share_acres;

  -- Remove any conflicting active share holding this plot & owner under a different UUID
  DELETE FROM master.khatian_share
  WHERE khatian_plot_id = v_kp_id
    AND owner_id = v_owner_id
    AND status = 'ACTIVE'
    AND share_id != v_share_id;

  INSERT INTO master.khatian_share (
    share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by
  ) VALUES (
    v_share_id, v_khatian_id, v_kp_id, v_owner_id, 1.5000, 'ACTIVE', 'system'
  ) ON CONFLICT (share_id) DO UPDATE
    SET khatian_id = EXCLUDED.khatian_id,
        khatian_plot_id = EXCLUDED.khatian_plot_id,
        owner_id = EXCLUDED.owner_id,
        share_acres = EXCLUDED.share_acres,
        status = 'ACTIVE';

  -- Clean up any conflicting share register entry for this proposal and share with a different register ID
  DELETE FROM claims.share_register
  WHERE proposal_id = v_proposal_id
    AND share_id = v_share_id
    AND share_reg_id != v_share_reg_id;

  INSERT INTO claims.share_register (
    share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id,
    khatian_id, owner_id, owner_type, share_id, pan_hash,
    share_status, claim_id, entry_by
  ) VALUES (
    v_share_reg_id, v_proposal_id, v_schedule_id, v_acq_mode_id, v_plot_id,
    v_khatian_id, v_owner_id, 'CITIZEN', v_share_id, v_pan_hash,
    'CONFIRMED', v_claim_id, 'system'
  ) ON CONFLICT (share_reg_id) DO UPDATE
    SET proposal_id = EXCLUDED.proposal_id,
        schedule_id = EXCLUDED.schedule_id,
        acq_mode_id = EXCLUDED.acq_mode_id,
        plot_id = EXCLUDED.plot_id,
        khatian_id = EXCLUDED.khatian_id,
        owner_id = EXCLUDED.owner_id,
        share_id = EXCLUDED.share_id,
        pan_hash = EXCLUDED.pan_hash,
        share_status = 'CONFIRMED',
        claim_id = EXCLUDED.claim_id;

  -- Plot 102 Khatian, Shares & Share Register (0.7500 ac for Savitri Sahoo)
  INSERT INTO master.khatian (
    khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by
  ) VALUES (
    v_khatian_102_id, '102/1', v_mouza_lgd, '1', 0.7500, 'system'
  ) ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  DELETE FROM master.khatian_plot
  WHERE khatian_id = v_khatian_102_id AND plot_id = v_plot_102_id AND khatian_plot_id != v_kp_102_id;

  INSERT INTO master.khatian_plot (
    khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by
  ) VALUES (
    v_kp_102_id, v_khatian_102_id, v_plot_102_id, 0.7500, 'system'
  ) ON CONFLICT (khatian_plot_id) DO UPDATE
    SET khatian_id = EXCLUDED.khatian_id,
        plot_id = EXCLUDED.plot_id,
        plot_share_acres = EXCLUDED.plot_share_acres;

  DELETE FROM master.khatian_share
  WHERE khatian_plot_id = v_kp_102_id
    AND owner_id = v_savitri_owner_id
    AND status = 'ACTIVE'
    AND share_id != v_share_102_id;

  INSERT INTO master.khatian_share (
    share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by
  ) VALUES (
    v_share_102_id, v_khatian_102_id, v_kp_102_id, v_savitri_owner_id, 0.7500, 'ACTIVE', 'system'
  ) ON CONFLICT (share_id) DO UPDATE
    SET khatian_id = EXCLUDED.khatian_id,
        khatian_plot_id = EXCLUDED.khatian_plot_id,
        owner_id = EXCLUDED.owner_id,
        share_acres = EXCLUDED.share_acres,
        status = 'ACTIVE';

  DELETE FROM claims.share_register
  WHERE proposal_id = v_proposal_id
    AND share_id = v_share_102_id
    AND share_reg_id != v_share_reg_102_id;

  INSERT INTO claims.share_register (
    share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id,
    khatian_id, owner_id, owner_type, share_id, pan_hash,
    share_status, claim_id, entry_by
  ) VALUES (
    v_share_reg_102_id, v_proposal_id, v_schedule_102_id, v_acq_mode_id, v_plot_102_id,
    v_khatian_102_id, v_savitri_owner_id, 'CITIZEN', v_share_102_id, v_savitri_pan_hash,
    'CONFIRMED', v_claim_102_id, 'system'
  ) ON CONFLICT (share_reg_id) DO UPDATE
    SET proposal_id = EXCLUDED.proposal_id,
        schedule_id = EXCLUDED.schedule_id,
        acq_mode_id = EXCLUDED.acq_mode_id,
        plot_id = EXCLUDED.plot_id,
        khatian_id = EXCLUDED.khatian_id,
        owner_id = EXCLUDED.owner_id,
        share_id = EXCLUDED.share_id,
        pan_hash = EXCLUDED.pan_hash,
        share_status = 'CONFIRMED',
        claim_id = EXCLUDED.claim_id;

  -- ---------------------------------------------------------------------------
  -- 5. M3 FORM-I CLAIM (Verified Title & Uploaded Docs)
  -- ---------------------------------------------------------------------------
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc,
    match_status, entry_by
  ) VALUES (
    v_claim_id, 'FORM1-2026-0001', v_proposal_id, v_share_reg_id, v_owner_id,
    'Ramesh Kumar Sahoo', v_pan_hash, 1.5000,
    false, 'Published',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-001', 'DOC-PASSBOOK-001', 'DOC-AFFIDAVIT-001', 'DOC-TITLE-001', 'DOC-FORM1-001',
    'State Bank of India', 'Bankola Branch', '10928374651', 'SBIN0001234',
    'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'Published',
        ecl_approval_status = 'APPROVED',
        ecl_approved_at = clock_timestamp();

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks,
    opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id,
    v_schedule_id::text, '101', '101/1', 'LR',
    1.5000, 1.5000, 'APPROVED',
    'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title scrutiny completed and field-verified against RoR volume.',
    false
  ) ON CONFLICT (id) DO UPDATE
    SET title_approval_status = 'APPROVED',
        title_verified_ts = clock_timestamp();

  -- Form-I Claim for Savitri Sahoo (Plot 102 - opted_monetary_in_lieu = false for XOR employment compliance)
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc,
    match_status, entry_by
  ) VALUES (
    v_claim_102_id, 'FORM1-2026-0002', v_proposal_id, v_share_reg_102_id, v_savitri_owner_id,
    'Savitri Sahoo', v_savitri_pan_hash, 0.7500,
    false, 'Published',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-002', 'DOC-PASSBOOK-002', 'DOC-AFFIDAVIT-002', 'DOC-TITLE-002', 'DOC-FORM1-002',
    'State Bank of India', 'Bankola Branch', '10928374652', 'SBIN0001234',
    'MATCHED', 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'Published',
        ecl_approval_status = 'APPROVED',
        ecl_approved_at = clock_timestamp();

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks,
    opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_102_id, v_claim_102_id, v_share_reg_102_id, v_khatian_102_id, v_plot_102_id,
    v_schedule_102_id::text, '102', '102/1', 'LR',
    0.7500, 0.7500, 'APPROVED',
    'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title scrutiny completed and field-verified against RoR volume.',
    false
  ) ON CONFLICT (id) DO UPDATE
    SET title_approval_status = 'APPROVED',
        title_verified_ts = clock_timestamp();

  -- ---------------------------------------------------------------------------
  -- 6. M4 LAND COMPENSATION PAYROLL & STATUTORY SECTION 30 AWARD
  -- ---------------------------------------------------------------------------
  INSERT INTO payroll.compensation_payroll (
    id, project_id, proposal_id, acq_mode_id, payroll_code,
    multiplication_factor, state, landowner_count, total_award,
    award_no, updt_ts, entry_by
  ) VALUES (
    v_payroll_id, v_proj_cd, v_proposal_id, v_acq_mode_id, 'PR-2026-0412',
    1.0000, 'HqVetting', 1, 7900000.00,
    'LA-AWD-2026-0001', clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'HqVetting', total_award = 7900000.00, updt_ts = clock_timestamp();

  INSERT INTO payroll.compensation_payroll_line (
    id, payroll_id, claim_id, share_reg_id, form_i_claim_plot_id,
    owner_id, payee_pan_hash, payee_pan_last4, payee_type, landowner_name,
    plot_reference, plot_no, khatian_no, mouza_lgd, own_share_acres,
    base_market_value, land_value, asset_value, solatium_amount, escalation_amount,
    total_award, years_since_notification, formula_snapshot, updt_ts, entry_by
  ) VALUES (
    v_line_id, v_payroll_id, v_claim_id, v_share_reg_id, v_claim_plot_id,
    v_owner_id::text, v_pan_hash, v_pan_last4, 'INDIVIDUAL', 'Ramesh Kumar Sahoo',
    '101', '101', '101/1', v_mouza_lgd, 1.5000,
    3125000.00, 3125000.00, 450000.00, 3575000.00, 750000.00,
    7900000.00, 2,
    '{"calculator":"CompensationCalculationService","version":"2.0","statutory_basis":"RFCTLARR_SEC_30","inputs":{"land_value":"3125000.00","asset_value":"450000.00","solatiumRate":"1.00","escalationRate":"0.12","years":2},"breakdown":{"base":"3575000.00","solatium":"3575000.00","escalation":"750000.00"},"output":"7900000.00"}',
    clock_timestamp(), 'system'
  ) ON CONFLICT (id) DO UPDATE
    SET total_award = 7900000.00, updt_ts = clock_timestamp();

  -- ---------------------------------------------------------------------------
  -- 7. M7 R&R ENTITLEMENT PAYROLL & STATUTORY GRANTS (BR-46 & CIL R&R Policy 2012)
  -- ---------------------------------------------------------------------------
  -- Total R&R Cash Entitlement: ₹3,86,000.00
  -- Breakdown:
  --   1. Resettlement Homestead Grant / Pucca Structure: ₹3,00,000.00
  --   2. Mandatory Shifting / Relocation Allowance:        ₹50,000.00
  --   3. Statutory Subsistence Grant (12 x ₹3,000):        ₹36,000.00
  INSERT INTO rnr.payroll (
    id, payroll_code, proposal_id, acq_mode_id,
    state, family_count, total_award, is_rfctlarr_mode,
    rr_award_no, entry_by, entry_ts, updt_ts
  ) VALUES (
    v_rnr_payroll_id, 'RNR-2026-BANKOLA-001', v_proposal_id, v_acq_mode_id,
    'RnRAwardApproved', 1, 386000.00, false,
    'RNR/ECL/4101/4103/0001/0001', 'system', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (id) DO UPDATE
    SET state = 'RnRAwardApproved',
        total_award = 386000.00,
        family_count = 1,
        rr_award_no = EXCLUDED.rr_award_no,
        updt_ts = clock_timestamp();

  -- Spine Process for R&R Payroll (DEC-40)
  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(), 'rnr_payroll', v_rnr_payroll_id, 'RNR_PAYROLL', 'RnRAwardApproved', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE
    SET state = EXCLUDED.state, state_entered_at = EXCLUDED.state_entered_at;

  -- Remove any conflicting payroll_line holding this asset with a different line ID
  DELETE FROM rnr.payroll_line
  WHERE paf_asset_id = v_paf_asset_id AND id != v_rnr_line_resettlement_id;

  -- Line 1: Resettlement Homestead Grant / Structure Valuation (₹3,00,000.00)
  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_class, asset_type_id, asset_description, plot_no,
    quantity, unit, sor_rate_code, rate_per_unit, amount,
    rate_snapshot, entry_by, entry_ts, updt_ts
  ) VALUES (
    v_rnr_line_resettlement_id, v_rnr_payroll_id, 'ASSET', v_paf_id, v_paf_asset_id, v_owner_id::text,
    'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4, 'INDIVIDUAL',
    'STRUCTURE', 'AT_DWL_P', 'Resettlement Assistance / Homestead Structure Compensation (CIL R&R Policy 2012)', '101',
    1.00, 'unit', 'SOR-HOMESTEAD-01', 300000.00, 300000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 1; CIL R&R Policy 2012","entitlement_code":"HOUSE_CASH_IN_LIEU","amount":"300000.00"}'::jsonb,
    'system', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (id) DO UPDATE
    SET payroll_id = EXCLUDED.payroll_id,
        paf_id = EXCLUDED.paf_id,
        paf_asset_id = EXCLUDED.paf_asset_id,
        amount = 300000.00,
        updt_ts = clock_timestamp();

  -- Line 2: Mandatory Shifting / Transportation Allowance (₹50,000.00)
  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_description, quantity, unit, rate_per_unit, amount,
    rate_snapshot, entry_by, entry_ts, updt_ts
  ) VALUES (
    v_rnr_line_shifting_id, v_rnr_payroll_id, 'SHIFTING', v_paf_id, NULL, v_owner_id::text,
    'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4, 'INDIVIDUAL',
    'Mandatory Transportation / Shifting Allowance for Displaced Family (RFCTLARR Schedule II Para 6)',
    1.00, 'grant', 50000.00, 50000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 6; CIL R&R Policy 2012","entitlement_code":"SHIFTING","amount":"50000.00"}'::jsonb,
    'system', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (id) DO UPDATE
    SET amount = 50000.00, updt_ts = clock_timestamp();

  -- Line 3: Statutory Subsistence Allowance for 12 months (₹36,000.00)
  INSERT INTO rnr.payroll_line (
    id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
    payee_name, payee_pan_hash, payee_pan_last4, payee_type,
    asset_description, quantity, unit, rate_per_unit, amount,
    rate_snapshot, entry_by, entry_ts, updt_ts
  ) VALUES (
    v_rnr_line_subsistence_id, v_rnr_payroll_id, 'SHIFTING', v_paf_id, NULL, v_owner_id::text,
    'Ramesh Kumar Sahoo', v_pan_hash, v_pan_last4, 'INDIVIDUAL',
    'Mandatory Subsistence Grant for 12 months (₹3,000/month, RFCTLARR Schedule II Para 5)',
    12.00, 'months', 3000.00, 36000.00,
    '{"statutory_ref":"RFCTLARR Act 2013 Schedule II, Para 5; CIL R&R Policy 2012","entitlement_code":"SUBSISTENCE","amount":"36000.00"}'::jsonb,
    'system', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (id) DO UPDATE
    SET amount = 36000.00, updt_ts = clock_timestamp();

  -- ---------------------------------------------------------------------------
  -- 8. M7 RESETTLEMENT COLONY & PLOT ALLOTMENT (BR-46 & DEC-36 1-Plot-per-PAF)
  -- ---------------------------------------------------------------------------
  -- Colony Master Registration
  DELETE FROM rnr.colony
  WHERE colony_id = v_colony_id AND colony_code != v_colony_code;

  INSERT INTO rnr.colony (
    colony_id, colony_code, colony_name, proj_cd, mouza_lgd,
    total_plots, is_urban, status, entry_by, entry_ts
  ) VALUES (
    v_colony_id, v_colony_code, 'Bankola Model Resettlement & Rehabilitation Colony', v_proj_cd, v_mouza_lgd,
    50, false, 'ACTIVE', 'system', clock_timestamp()
  ) ON CONFLICT (colony_code) DO UPDATE
    SET colony_name = EXCLUDED.colony_name,
        total_plots = EXCLUDED.total_plots,
        status = 'ACTIVE';

  -- Standard 100 sq. meter rehabilitation plot RP-101 allotment
  DELETE FROM rnr.colony_plot
  WHERE id = v_colony_plot_id AND (colony_code != v_colony_code OR plot_no != v_plot_no);

  UPDATE rnr.colony_plot
  SET allotted_paf_id = NULL, status = 'VACANT'
  WHERE allotted_paf_id = v_paf_id AND (colony_code != v_colony_code OR plot_no != v_plot_no);

  INSERT INTO rnr.colony_plot (
    id, colony_code, plot_no, area_sqm, status,
    allotted_paf_id, allotment_ref, allotted_at, allotted_by,
    possession_status, possession_date, entry_by, entry_ts, updt_ts
  ) VALUES (
    v_colony_plot_id, v_colony_code, v_plot_no, 100.00, 'ALLOTTED',
    v_paf_id, v_allotment_ref, clock_timestamp(), 'gm.land@coalrr.gov.in',
    'POSSESSION_GIVEN', clock_timestamp(), 'system', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (colony_code, plot_no) DO UPDATE
    SET status = 'ALLOTTED',
        allotted_paf_id = EXCLUDED.allotted_paf_id,
        allotment_ref = EXCLUDED.allotment_ref,
        allotted_at = EXCLUDED.allotted_at,
        possession_status = 'POSSESSION_GIVEN',
        possession_date = clock_timestamp(),
        updt_ts = clock_timestamp();

  -- Formal Allotment Order Record
  DELETE FROM rnr.plot_allotment
  WHERE allotment_id = v_allotment_id AND allotment_ref != v_allotment_ref;

  DELETE FROM rnr.plot_allotment
  WHERE paf_id = v_paf_id AND allotment_ref != v_allotment_ref;

  INSERT INTO rnr.plot_allotment (
    allotment_id, allotment_ref, paf_id, colony_code, plot_no,
    plot_area_sqm, allotted_at, allotted_by, status,
    possession_status, order_no, entry_by, entry_ts
  ) VALUES (
    v_allotment_id, v_allotment_ref, v_paf_id, v_colony_code, v_plot_no,
    100.00, clock_timestamp(), 'gm.land@coalrr.gov.in', 'ALLOTTED',
    'POSSESSION_GIVEN', v_allot_order_no, 'system', clock_timestamp()
  ) ON CONFLICT (allotment_ref) DO UPDATE
    SET status = 'ALLOTTED',
        possession_status = 'POSSESSION_GIVEN',
        order_no = EXCLUDED.order_no;

  -- ---------------------------------------------------------------------------
  -- 9. COMBINED DISBURSEMENT ORDER & LINES (M4 Land + M7 R&R Entitlements)
  -- ---------------------------------------------------------------------------
  -- Total Amount = 7,900,000.00 (Land Compensation) + 386,000.00 (R&R Entitlements) = 8,286,000.00
  DELETE FROM disbursement.order
  WHERE order_no = 'DO-2026-0001' AND order_id != v_order_id;

  INSERT INTO disbursement.order (
    order_id, order_no, proposal_id, order_type, payee_type, owner_id,
    payee_pan_hash, payee_pan_last4, total_amount, amount_land, amount_rnr,
    status, rtgs_urn, rtgs_status, entry_by
  ) VALUES (
    v_order_id, 'DO-2026-0001', v_proposal_id, 'COMBINED', 'INDIVIDUAL', v_owner_id,
    v_pan_hash, v_pan_last4, 8286000.00, 7900000.00, 386000.00,
    'EXECUTED', 'UTR202611040001', 'SETTLED', 'system'
  ) ON CONFLICT (order_id) DO UPDATE
    SET status = 'EXECUTED',
        order_type = 'COMBINED',
        total_amount = 8286000.00,
        amount_land = 7900000.00,
        amount_rnr = 386000.00;

  -- M4 Land Compensation Order Line
  DELETE FROM disbursement.order_line
  WHERE line_id = v_order_line_id AND payroll_line_id != v_line_id;
  DELETE FROM disbursement.order_line
  WHERE payroll_line_id = v_line_id AND line_id != v_order_line_id;

  INSERT INTO disbursement.order_line (
    line_id, order_id, source_module, payroll_id, payroll_line_id,
    share_reg_id, claim_id, paf_id, covers_land, monetary_in_lieu,
    amount, plots
  ) VALUES (
    v_order_line_id, v_order_id, 'payroll.compensation', v_payroll_id, v_line_id,
    v_share_reg_id, v_claim_id, v_paf_id, true, false,
    7900000.00, jsonb_build_array(jsonb_build_object('schedule_id', v_schedule_id, 'plot_no', '101', 'acres', 1.5000))
  ) ON CONFLICT (payroll_line_id) DO UPDATE
    SET order_id = EXCLUDED.order_id,
        share_reg_id = EXCLUDED.share_reg_id,
        claim_id = EXCLUDED.claim_id,
        paf_id = EXCLUDED.paf_id,
        amount = EXCLUDED.amount,
        plots = EXCLUDED.plots;

  -- M7 R&R Entitlement Order Lines
  DELETE FROM disbursement.order_line
  WHERE line_id IN ('ORD-LINE-235D-RNR-01', 'ORD-LINE-235D-RNR-02', 'ORD-LINE-235D-RNR-03')
    AND payroll_line_id NOT IN (v_rnr_line_resettlement_id, v_rnr_line_shifting_id, v_rnr_line_subsistence_id);
  DELETE FROM disbursement.order_line
  WHERE payroll_line_id IN (v_rnr_line_resettlement_id, v_rnr_line_shifting_id, v_rnr_line_subsistence_id)
    AND line_id NOT IN ('ORD-LINE-235D-RNR-01', 'ORD-LINE-235D-RNR-02', 'ORD-LINE-235D-RNR-03');

  INSERT INTO disbursement.order_line (
    line_id, order_id, source_module, payroll_id, payroll_line_id,
    share_reg_id, claim_id, paf_id, covers_land, monetary_in_lieu,
    amount, plots
  ) VALUES
    ('ORD-LINE-235D-RNR-01', v_order_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_resettlement_id,
     v_share_reg_id, v_claim_id, v_paf_id, false, false, 300000.00, '[]'::jsonb),
    ('ORD-LINE-235D-RNR-02', v_order_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_shifting_id,
     v_share_reg_id, v_claim_id, v_paf_id, false, false, 50000.00, '[]'::jsonb),
    ('ORD-LINE-235D-RNR-03', v_order_id, 'rnr.payroll', v_rnr_payroll_id, v_rnr_line_subsistence_id,
     v_share_reg_id, v_claim_id, v_paf_id, false, false, 36000.00, '[]'::jsonb)
  ON CONFLICT (payroll_line_id) DO UPDATE
    SET order_id = EXCLUDED.order_id,
        share_reg_id = EXCLUDED.share_reg_id,
        claim_id = EXCLUDED.claim_id,
        paf_id = EXCLUDED.paf_id,
        amount = EXCLUDED.amount,
        plots = EXCLUDED.plots;

  -- ---------------------------------------------------------------------------
  -- 10. IMMUTABLE FORM-D LEDGER (Append-Only / Idempotent per BR-6)
  -- ---------------------------------------------------------------------------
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
  ELSE
    UPDATE disbursement.form_d_ledger
    SET amount_rnr = 386000.00
    WHERE idempotency_key = 'IDEMP-DO-2026-0001-L1';
  END IF;

  -- ---------------------------------------------------------------------------
  -- 11. CITIZEN PUBLIC PORTAL (DEC-3 Realm Isolation & KYC-Verified Identity)
  -- ---------------------------------------------------------------------------
  DELETE FROM citizen.account
  WHERE mobile_number_enc IS NOT NULL
    AND pan_hash != v_pan_hash
    AND id = 'a182021c-b7be-4e05-942f-d2bcb8661112';

  DELETE FROM citizen.account
  WHERE id = v_citizen_id AND pan_hash != v_pan_hash;

  INSERT INTO citizen.account (
    id, owner_id, pan_hash, full_name, kyc_status, status,
    pan_number_enc, mobile_number_enc, date_of_birth, father_husband_name, gender,
    consent_file_id, entry_ts, updt_ts, updt_by
  ) VALUES (
    v_citizen_id, v_owner_id, v_pan_hash, 'Ramesh Kumar Sahoo',
    'VERIFIED', 'ACTIVE',
    'L04waXB5MzZEb1EvbTVCWmlIWDBZUT09OlVjMDJxd1N3UmMyOStiN0YybGprZXc9PTo5UHNIeEowT1Z5RzNOZz09',
    'TnZPYXpkQkhOemlTMWVJT0hIdk90dz09OmVpMTROaTNuU3VJMlFhV05WbUI2c0E9PTpqbU8ycFByVEpIaGN5Zz09',
    '1975-06-15', 'Late Dinabandhu Sahoo', 'MALE',
    'DOC-CONSENT-001',
    EXTRACT(EPOCH FROM NOW())::bigint, EXTRACT(EPOCH FROM NOW())::bigint, 'seed_pipeline'
  ) ON CONFLICT (pan_hash) DO UPDATE
    SET owner_id = EXCLUDED.owner_id,
        full_name = EXCLUDED.full_name,
        kyc_status = EXCLUDED.kyc_status,
        status = EXCLUDED.status,
        pan_number_enc = EXCLUDED.pan_number_enc,
        mobile_number_enc = EXCLUDED.mobile_number_enc,
        date_of_birth = EXCLUDED.date_of_birth,
        father_husband_name = EXCLUDED.father_husband_name,
        gender = EXCLUDED.gender,
        updt_ts = EXCLUDED.updt_ts,
        updt_by = EXCLUDED.updt_by;

  INSERT INTO citizen.consent (
    id, citizen_id, purpose, consent_text, ip_address, granted_at
  ) VALUES (
    v_consent_id, v_citizen_id, 'DPDP_ACT_2023_v2023.1',
    'I confirm that the provided name, PAN, DOB and mobile details are accurate and belong to me as per official records (DPDP Act 2023 v2023.1).',
    '127.0.0.1', NOW()
  ) ON CONFLICT (id) DO UPDATE
    SET consent_text = EXCLUDED.consent_text,
        granted_at = EXCLUDED.granted_at;

  INSERT INTO citizen.session (
    id, citizen_id, token, expires_at, ip_address, entry_ts
  ) VALUES (
    v_session_id, v_citizen_id, 'demo-citizen-session-ramesh-sahoo-9876543210',
    NOW() + INTERVAL '30 days', '127.0.0.1', NOW()
  ) ON CONFLICT (id) DO UPDATE
    SET token = EXCLUDED.token,
        expires_at = EXCLUDED.expires_at,
        entry_ts = EXCLUDED.entry_ts;

  UPDATE claims.form_i_claim
  SET citizen_id = v_citizen_id
  WHERE id = v_claim_id OR owner_id = v_owner_id OR citizen_id_hash = v_pan_hash;

  -- ---------------------------------------------------------------------------
  -- 12. M9 NOMINEE POOL & CONTRIBUTIONS (BR-10 & BR-2 XOR)
  -- ---------------------------------------------------------------------------
  -- Total Pooled Acreage = 1.5000 (Plot 101) + 0.7500 (Plot 102) = 2.2500 ac (>= 2.0000 ac statutory threshold)
  UPDATE master.project
  SET total_emp_sanctioned = 50
  WHERE proj_cd IN (v_proj_cd, 'ECL/4101/4103/0001');

  DELETE FROM employment.nominee_pool
  WHERE pool_id = v_pool_id AND (nominee_pan_hash != v_nominee_pan_hash OR proj_cd != v_proj_cd);

  DELETE FROM employment.nominee_pool
  WHERE nominee_pan_hash = v_nominee_pan_hash AND proj_cd = v_proj_cd AND pool_id != v_pool_id;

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
    SET nominee_pan_hash = EXCLUDED.nominee_pan_hash,
        proj_cd = EXCLUDED.proj_cd,
        nominee_name = EXCLUDED.nominee_name,
        pooled_acreage = 2.2500,
        status = 'CONSUMED',
        threshold_met = true,
        apply_button_unlocked = false,
        consumed_ts = EXCLUDED.consumed_ts,
        nominee_pan_last4 = EXCLUDED.nominee_pan_last4,
        relationship_with_landloser = EXCLUDED.relationship_with_landloser,
        owner_id = EXCLUDED.owner_id;

  -- Pool Contributions for both shares
  DELETE FROM employment.nominee_pool_contribution
  WHERE pool_id = v_pool_id AND share_reg_id NOT IN (v_share_reg_id, v_share_reg_102_id);

  INSERT INTO employment.nominee_pool_contribution (
    id, pool_id, share_acres, status, nomination_source,
    share_reg_id, owner_id, plot_id, form_i_claim_id,
    form_i_claim_plot_id, xor_checked, consumed_ts, entry_by
  ) VALUES
    (v_contrib_1_id, v_pool_id, 1.5000, 'CONSUMED', 'PORTAL',
     v_share_reg_id, v_owner_id::text, v_plot_id::text, v_claim_id,
     v_claim_plot_id, true, EXTRACT(EPOCH FROM now())::bigint, 'system'),
    (v_contrib_2_id, v_pool_id, 0.7500, 'CONSUMED', 'PORTAL',
     v_share_reg_102_id, v_savitri_owner_id::text, v_plot_102_id::text, v_claim_102_id,
     v_claim_plot_102_id, true, EXTRACT(EPOCH FROM now())::bigint, 'system')
  ON CONFLICT (pool_id, share_reg_id) DO UPDATE
    SET share_acres = EXCLUDED.share_acres,
        status = 'CONSUMED',
        xor_checked = true,
        consumed_ts = EXCLUDED.consumed_ts,
        form_i_claim_id = EXCLUDED.form_i_claim_id,
        form_i_claim_plot_id = EXCLUDED.form_i_claim_plot_id;

  -- Ensure pool reflects 2.2500 acres and CONSUMED even after trigger
  UPDATE employment.nominee_pool
  SET pooled_acreage = 2.2500,
      threshold_met = true,
      status = 'CONSUMED',
      apply_button_unlocked = false
  WHERE pool_id = v_pool_id;

  -- ---------------------------------------------------------------------------
  -- 13. M10 EMPLOYMENT APPLICATION & 8-GATE APPOINTMENT
  -- ---------------------------------------------------------------------------
  DELETE FROM employment.application
  WHERE application_id = v_application_id AND application_code != 'EMP/19410141030001/0001';

  DELETE FROM employment.application
  WHERE nominee_pan_hash = v_nominee_pan_hash AND proj_cd = v_proj_cd AND application_id != v_application_id;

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
      'form_v_ref', 'FORM-V/2026/0001',
      'nominee_name', 'Rajesh Sahoo',
      'father_name', 'Ramesh Kumar Sahoo',
      'mother_name', 'Savitri Sahoo',
      'dob', '2000-03-15',
      'age', 26,
      'gender', 'M',
      'education', 'Diploma in Mechanical Engineering',
      'address', 'Village Bankola, Post Ukhra, Dist Paschim Bardhaman, West Bengal 713363',
      'mobile', '9876543210',
      'pan_last4', '1122',
      'aadhaar_last4', '5502',
      'total_pooled_acres', 2.2500,
      'contributing_plots', jsonb_build_array('101', '102')
    ),
    jsonb_build_object(
      'declaration_ref', 'FORM-VI/2026/0001',
      'declared_by', 'Rajesh Sahoo',
      'no_other_employment', true,
      'family_land_loss_confirmed', true,
      'sole_nominee_undertaking', true
    ),
    jsonb_build_object(
      'consensus_ref', 'FORM-C/2026/0001',
      'family_head', 'Ramesh Kumar Sahoo',
      'designated_nominee', 'Rajesh Sahoo',
      'signatories', jsonb_build_array(
        jsonb_build_object('name', 'Ramesh Kumar Sahoo', 'relation', 'Father', 'consent', true),
        jsonb_build_object('name', 'Savitri Sahoo', 'relation', 'Mother', 'consent', true),
        jsonb_build_object('name', 'Priya Sahoo', 'relation', 'Sister', 'consent', true)
      ),
      'attested_by', 'Pradhan, Ukhra GP'
    ),
    jsonb_build_object(
      'committee', 'HQ Screening Committee (Personnel / Land & Revenue)',
      'recommendation', 'RECOMMENDED',
      'meeting_date', '2026-10-10',
      'minutes_ref', 'ECL/HQ/PERS/SC/2026/104',
      'verified_pooled_acreage', 2.2500,
      'post_recommended', 'Cat-I General Mazdoor (Colliery Trainee)',
      'unit_allocated', v_proj_cd
    ),
    NULL,
    jsonb_build_object(
      'notice_ref', 'ECL/NOTICE/EMP/2026/4101-01',
      'published_at', '2026-10-12T00:00:00Z',
      'expires_at', '2026-11-02T23:59:59Z',
      'objection_count', 0,
      'clearance_certified', true
    ),
    1793663999,
    jsonb_build_object(
      'appointment_order_no', 'ECL/HQ/PERS/EE/2026/APPT-0001',
      'appointed_ts', EXTRACT(EPOCH FROM now())::bigint,
      'appointed_by', 'gm.personnel@coalrr.gov.in',
      'post_title', 'Cat-I General Mazdoor (Colliery Trainee)',
      'unit_cd', v_proj_cd,
      'joining_date', '2026-11-15',
      'job_serial_no', 1,
      'job_serial_code', 'JOB/19410141030001/0001',
      'quota_total', 50,
      'quota_remaining_at_appointment', 49,
      'quota_position', '1 of 50'
    ),
    1, 'JOB/19410141030001/0001', 50, 'system'
  ) ON CONFLICT (application_id) DO UPDATE
    SET state = 'APPOINTED',
        job_serial_no = 1,
        job_serial_code = 'JOB/19410141030001/0001',
        quota_total_at_appointment = 50,
        appointment_data = EXCLUDED.appointment_data,
        screening_data = EXCLUDED.screening_data,
        form_v_data = EXCLUDED.form_v_data,
        form_vi_data = EXCLUDED.form_vi_data,
        form_c_data = EXCLUDED.form_c_data,
        publication_data = EXCLUDED.publication_data;

  -- ---------------------------------------------------------------------------
  -- 14. PROCESS SPINE, MASTER SEQUENCES & ENTITLEMENT LEDGER RECORDS
  -- ---------------------------------------------------------------------------
  -- Process Spine for Employment Application (DEC-40)
  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(), 'employment_application', v_application_id::text, 'EMPLOYMENT_APP', 'Appointed', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE
    SET state = 'Appointed', state_entered_at = clock_timestamp();

  -- Master Sequences
  INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
  VALUES
    ('EMPLOYMENT_APPLICATION', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('EMPLOYMENT_JOB_SERIAL', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('employment_application', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('job_serial', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint)
  ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq),
        updt_ts = EXCLUDED.updt_ts;

  -- Entitlement Ledger Append-Only Records
  IF NOT EXISTS (
    SELECT 1 FROM disbursement.entitlement_ledger
    WHERE nominee_pool_id = v_pool_id::text AND delta_type = 'AREA_CONSUMED'
  ) THEN
    INSERT INTO disbursement.entitlement_ledger (
      entry_id, proj_cd, delta_type, owner_id, payee_pan_hash, nominee_pool_id,
      employment_app_id, area_delta_acres, job_serial_no, job_serial_code,
      reason, entry_by
    ) VALUES (
      'ENT-LEDGER-235D-AREA-01', v_proj_cd, 'AREA_CONSUMED', v_owner_id, v_nominee_pan_hash, v_pool_id::text,
      v_application_id::text, 2.2500, 1, 'JOB/19410141030001/0001',
      'Pool acreage consumed for employment appointment — serial JOB/19410141030001/0001', 'system'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM disbursement.entitlement_ledger
    WHERE nominee_pool_id = v_pool_id::text AND delta_type = 'JOB_CONSUMED'
  ) THEN
    INSERT INTO disbursement.entitlement_ledger (
      entry_id, proj_cd, delta_type, owner_id, payee_pan_hash, nominee_pool_id,
      employment_app_id, job_delta, job_serial_no, job_serial_code,
      reason, entry_by
    ) VALUES (
      'ENT-LEDGER-235D-JOB-01', v_proj_cd, 'JOB_CONSUMED', v_owner_id, v_nominee_pan_hash, v_pool_id::text,
      v_application_id::text, 1, 1, 'JOB/19410141030001/0001',
      'Job serial JOB/19410141030001/0001 consumed from project quota', 'system'
    );
  END IF;

  RAISE NOTICE 'Demo pipeline records successfully inserted and reconciled across M2, M3, M4, M6, M7, M9, M10, and Citizen Portal!';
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
