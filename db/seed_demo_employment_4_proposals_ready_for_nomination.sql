-- ==============================================================================
-- Pipeline Seed: Demo M9 Employment Module - 4 Test Proposals READY FOR NOMINATION
-- Target Project:  19410141030001 (Bankola CoalMine OCP Phase-I)
-- Master Mouza:    30501108 (KOTALSHOLE / Bankola Area, J.L. No. 108, State LGD 19, Dist LGD 305)
-- Business Rules:  BR-1 (One job per PAN), BR-2 (XOR burn), BR-10 (>= 2.0 ac threshold), BR-21 (Possession TAKEN)
-- Prerequisite:    M2 Land Acquisition + M3 Form-I Claims (title verified, opted_monetary=false) + M4 Share Register CONFIRMED
-- Status:          Nominee Pools NOT yet created - ready for manual Form-A nomination & Form-V/VI application
-- ==============================================================================

BEGIN;

DO $$
DECLARE
  -- ============================================================================
  -- CONSTANTS & ANCHORS
  -- ============================================================================
  v_proj_cd           CONSTANT VARCHAR(30) := '19410141030001';
  v_area_cd           CONSTANT VARCHAR(30) := '4101';
  v_mine_cd           CONSTANT VARCHAR(30) := '4103';
  v_acq_mode_id       CONSTANT BIGINT := 1;  -- CBA (A&D) Act 1957
  v_mouza_lgd         CONSTANT BIGINT := 30501108;
  v_jl_no             CONSTANT VARCHAR(10) := '108';
  v_state_lgd         CONSTANT BIGINT := 19;
  v_district_lgd      CONSTANT BIGINT := 305;
  v_block_lgd         CONSTANT BIGINT := 30501;
  v_now               CONSTANT BIGINT := (EXTRACT(EPOCH FROM now()))::bigint;
  v_actor             CONSTANT VARCHAR(20) := 'system';

  -- Proposal 1: Single Owner - Single Plot (2.5000 ac) - Exceeds 2.0 ac threshold
  v_prop1_id          CONSTANT UUID := 'a1000001-0000-4000-8000-000000000001'::uuid;
  v_prop1_no          CONSTANT VARCHAR(30) := 'ECL/4101/4103/0001/ACQ/0101';
  v_prop1_tot_area    CONSTANT NUMERIC(12,4) := 2.5000;

  -- Proposal 2: Multi-Owner Family - 3 Plots Pooled (1.2+0.8+1.5=3.5 ac) - Exceeds threshold
  v_prop2_id          CONSTANT UUID := 'a1000002-0000-4000-8000-000000000002'::uuid;
  v_prop2_no          CONSTANT VARCHAR(30) := 'ECL/4101/4103/0001/ACQ/0102';
  v_prop2_tot_area    CONSTANT NUMERIC(12,4) := 3.5000;

  -- Proposal 3: Multiple Nominees from Same Land Loser Family (2.0+1.0=3.0 ac)
  v_prop3_id          CONSTANT UUID := 'a1000003-0000-4000-8000-000000000003'::uuid;
  v_prop3_no          CONSTANT VARCHAR(30) := 'ECL/4101/4103/0001/ACQ/0103';
  v_prop3_tot_area    CONSTANT NUMERIC(12,4) := 3.0000;

  -- Proposal 4: Cross-Mouza Plots (Same Project, Different Mouzas) - 1.5+1.0=2.5 ac
  v_prop4_id          CONSTANT UUID := 'a1000004-0000-4000-8000-000000000004'::uuid;
  v_prop4_no          CONSTANT VARCHAR(30) := 'ECL/4101/4103/0001/ACQ/0104';
  v_prop4_tot_area    CONSTANT NUMERIC(12,4) := 2.5000;

  -- Common IDs for land owners (PAN hashes are deterministic for demo)
  v_owner1_id         CONSTANT UUID := 'b1000001-0000-4000-8000-000000000001'::uuid; -- Ramesh Kumar Sahoo
  v_owner1_pan_hash   CONSTANT CHAR(64) := 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef';
  v_owner1_pan_last4  CONSTANT VARCHAR(4) := '970K';

  v_owner2_id         CONSTANT UUID := 'b1000002-0000-4000-8000-000000000002'::uuid; -- Savitri Sahoo (Spouse)
  v_owner2_pan_hash   CONSTANT CHAR(64) := 'a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8821';
  v_owner2_pan_last4  CONSTANT VARCHAR(4) := '8821';

  v_owner3_id         CONSTANT UUID := 'b1000003-0000-4000-8000-000000000003'::uuid; -- Rajesh Sahoo (Son, Nominee 1)
  v_owner3_pan_hash   CONSTANT CHAR(64) := 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122';
  v_owner3_pan_last4  CONSTANT VARCHAR(4) := '1122';

  v_owner4_id         CONSTANT UUID := 'b1000004-0000-4000-8000-000000000004'::uuid; -- Priya Sahoo (Daughter, Nominee 2)
  v_owner4_pan_hash   CONSTANT CHAR(64) := 'd3c4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11133';
  v_owner4_pan_last4  CONSTANT VARCHAR(4) := '1133';

  v_owner5_id         CONSTANT UUID := 'b1000005-0000-4000-8000-000000000005'::uuid; -- Bikram Das (Uncle, Owner)
  v_owner5_pan_hash   CONSTANT CHAR(64) := 'e4d5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11144';
  v_owner5_pan_last4  CONSTANT VARCHAR(4) := '1144';

  v_owner6_id         CONSTANT UUID := 'b1000006-0000-4000-8000-000000000006'::uuid; -- Manoranjan Das (Cousin, Nominee 3)
  v_owner6_pan_hash   CONSTANT CHAR(64) := 'f5e60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11155';
  v_owner6_pan_last4  CONSTANT VARCHAR(4) := '1155';

  v_owner7_id         CONSTANT UUID := 'b1000007-0000-4000-8000-000000000007'::uuid; -- Nirmal Mondal (Owner)
  v_owner7_pan_hash   CONSTANT CHAR(64) := '06f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f11166';
  v_owner7_pan_last4  CONSTANT VARCHAR(4) := '1166';

  v_owner8_id         CONSTANT UUID := 'b1000008-0000-4000-8000-000000000008'::uuid; -- Goutam Roy (Owner)
  v_owner8_pan_hash   CONSTANT CHAR(64) := '1708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f11177';
  v_owner8_pan_last4  CONSTANT VARCHAR(4) := '1177';

  v_owner9_id         CONSTANT UUID := 'b1000009-0000-4000-8000-000000000009'::uuid; -- Tapas Sen (Owner)
  v_owner9_pan_hash   CONSTANT CHAR(64) := '28192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f11188';
  v_owner9_pan_last4  CONSTANT VARCHAR(4) := '1188';

  -- Second Mouza for Proposal 4 (Cross-Mouza)
  v_mouza2_lgd        CONSTANT BIGINT := 30501109;
  v_mouza2_jl_no      CONSTANT VARCHAR(10) := '109';
  v_mouza2_name       CONSTANT VARCHAR(255) := 'KOTALSHOLE_ADJ';

  -- Working variables
  v_schedule_id       BIGINT;
  v_plot_id           BIGINT;
  v_khatian_id        VARCHAR(64);
  v_kp_id             UUID;
  v_share_id          UUID;
  v_share_reg_id      VARCHAR(64);
  v_claim_id          VARCHAR(36);
  v_claim_plot_id     VARCHAR(36);
  v_paf_id            VARCHAR(64);
BEGIN
  -- ============================================================================
  -- 0. ENSURE MASTER MOUZA & PROJECT EXIST
  -- ============================================================================
  INSERT INTO master.mouza (
    mouza_lgd, mouza_en, mouza_loc_vern, block_lgd, is_active, jl_no, entry_by, state_lgd, district_lgd
  ) VALUES (
    v_mouza_lgd, 'KOTALSHOLE', 'কোটালশোল', v_block_lgd, true, v_jl_no, v_actor, v_state_lgd, v_district_lgd
  ) ON CONFLICT (mouza_lgd) DO UPDATE
    SET is_active = true, jl_no = v_jl_no, state_lgd = v_state_lgd, district_lgd = v_district_lgd, block_lgd = v_block_lgd;

  INSERT INTO master.mouza (
    mouza_lgd, mouza_en, mouza_loc_vern, block_lgd, is_active, jl_no, entry_by, state_lgd, district_lgd
  ) VALUES (
    v_mouza2_lgd, v_mouza2_name, 'কোটালশোল_সন্নিকট', v_block_lgd, true, v_mouza2_jl_no, v_actor, v_state_lgd, v_district_lgd
  ) ON CONFLICT (mouza_lgd) DO UPDATE
    SET is_active = true, jl_no = v_mouza2_jl_no, state_lgd = v_state_lgd, district_lgd = v_district_lgd, block_lgd = v_block_lgd;

  INSERT INTO master.project (
    proj_cd, proj_nm, tenant_id, status, is_active, total_emp_sanctioned, entry_by
  ) VALUES (
    v_proj_cd, 'Bankola CoalMine OCP Phase-I', 'ecl', 1, true, 50, v_actor
  ) ON CONFLICT (proj_cd) DO UPDATE
    SET is_active = true, total_emp_sanctioned = 50;

  -- ============================================================================
  -- 1. CREATE 4 ACQUISITION PROPOSALS
  -- ============================================================================
  INSERT INTO acquisition.acq_proposal (
    proposal_id, proposal_no, proposal_dt, mine_cd, area_cd, proj_cd, acq_mode_id,
    purpose_justification, is_within_pr_limit, overall_status, tot_acq_area,
    gazette_s9_ref, gazette_s9_dt, notification_dt,
    entry_by, updt_by, entry_ts, updt_ts
  ) VALUES
    (v_prop1_id, v_prop1_no, DATE '2026-01-15', v_mine_cd, v_area_cd, v_proj_cd, v_acq_mode_id,
     'Demo Proposal 1: Single Owner - Plot 301 (2.5000 ac) - Ready for Nomination', true,
     'GAZETTE_S9_PUBLISHED', v_prop1_tot_area,
     'S.O. 2026/ECL/4101/S9-001', DATE '2026-06-15', DATE '2026-06-15',
     v_actor, v_actor, v_now, v_now),
    (v_prop2_id, v_prop2_no, DATE '2026-01-20', v_mine_cd, v_area_cd, v_proj_cd, v_acq_mode_id,
     'Demo Proposal 2: Multi-Owner Family - 3 Plots Pooled (3.5000 ac) - Ready for Nomination', true,
     'GAZETTE_S9_PUBLISHED', v_prop2_tot_area,
     'S.O. 2026/ECL/4101/S9-002', DATE '2026-06-20', DATE '2026-06-20',
     v_actor, v_actor, v_now, v_now),
    (v_prop3_id, v_prop3_no, DATE '2026-02-01', v_mine_cd, v_area_cd, v_proj_cd, v_acq_mode_id,
     'Demo Proposal 3: Multiple Nominees from Same Family (3.0000 ac) - Ready for Nomination', true,
     'GAZETTE_S9_PUBLISHED', v_prop3_tot_area,
     'S.O. 2026/ECL/4101/S9-003', DATE '2026-07-01', DATE '2026-07-01',
     v_actor, v_actor, v_now, v_now),
    (v_prop4_id, v_prop4_no, DATE '2026-02-10', v_mine_cd, v_area_cd, v_proj_cd, v_acq_mode_id,
     'Demo Proposal 4: Cross-Mouza Plots (2.5000 ac) - Ready for Nomination', true,
     'GAZETTE_S9_PUBLISHED', v_prop4_tot_area,
     'S.O. 2026/ECL/4101/S9-004', DATE '2026-07-10', DATE '2026-07-10',
     v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id) DO UPDATE SET
    overall_status = EXCLUDED.overall_status,
    tot_acq_area = EXCLUDED.tot_acq_area,
    gazette_s9_ref = EXCLUDED.gazette_s9_ref,
    gazette_s9_dt = EXCLUDED.gazette_s9_dt,
    notification_dt = EXCLUDED.notification_dt,
    updt_by = EXCLUDED.updt_by,
    updt_ts = EXCLUDED.updt_ts;

  -- Process spine for each proposal
  INSERT INTO public.process (id, entity_type, entity_id, flow_code, state, state_entered_at, created_at)
  SELECT gen_random_uuid(), 'acq_land_schedule', p.proposal_id::text, 'LAND_SCHEDULE_CBA', 'GAZETTE_S9_PUBLISHED', now(), now()
  FROM (VALUES (v_prop1_id), (v_prop2_id), (v_prop3_id), (v_prop4_id)) AS p(proposal_id)
  ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE SET
    state = EXCLUDED.state, state_entered_at = EXCLUDED.state_entered_at;

  -- ============================================================================
  -- 2. CREATE MASTER LAND OWNERS (Canonical Identity Anchors)
  -- ============================================================================
  INSERT INTO master.land_owner (owner_id, pan_hash, pan_last4, full_name, owner_type, owner_code, entry_by, entry_ts) VALUES
    (v_owner1_id, v_owner1_pan_hash, v_owner1_pan_last4, 'Ramesh Kumar Sahoo', 'PERSON', 'OWN-4101-0001', v_actor, v_now),
    (v_owner2_id, v_owner2_pan_hash, v_owner2_pan_last4, 'Savitri Sahoo', 'PERSON', 'OWN-4101-0002', v_actor, v_now),
    (v_owner3_id, v_owner3_pan_hash, v_owner3_pan_last4, 'Rajesh Sahoo', 'PERSON', 'OWN-4101-0003', v_actor, v_now),
    (v_owner4_id, v_owner4_pan_hash, v_owner4_pan_last4, 'Priya Sahoo', 'PERSON', 'OWN-4101-0004', v_actor, v_now),
    (v_owner5_id, v_owner5_pan_hash, v_owner5_pan_last4, 'Bikram Das', 'PERSON', 'OWN-4101-0005', v_actor, v_now),
    (v_owner6_id, v_owner6_pan_hash, v_owner6_pan_last4, 'Manoranjan Das', 'PERSON', 'OWN-4101-0006', v_actor, v_now),
    (v_owner7_id, v_owner7_pan_hash, v_owner7_pan_last4, 'Nirmal Chandra Mondal', 'PERSON', 'OWN-4101-0007', v_actor, v_now),
    (v_owner8_id, v_owner8_pan_hash, v_owner8_pan_last4, 'Goutam Roy', 'PERSON', 'OWN-4101-0008', v_actor, v_now),
    (v_owner9_id, v_owner9_pan_hash, v_owner9_pan_last4, 'Tapas Sen', 'PERSON', 'OWN-4101-0009', v_actor, v_now)
  ON CONFLICT (owner_id) DO UPDATE SET
    pan_hash = EXCLUDED.pan_hash, pan_last4 = EXCLUDED.pan_last4, full_name = EXCLUDED.full_name;

  -- ============================================================================
  -- 3. PROPOSAL 1: Single Owner - Single Plot (Plot 301, 2.5000 ac, KOTALSHOLE)
  -- ============================================================================
  -- 3a. Master Land Plot
  INSERT INTO master.land_plot (
    mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts,
    state_lgd, district_lgd, block_lgd
  ) VALUES (
    v_mouza_lgd, 'LR', '301', '', v_jl_no, 2.5000, true, v_actor, v_now,
    v_state_lgd, v_district_lgd, v_block_lgd
  ) ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE
    SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  -- 3b. Acquisition Plot Schedule (Possession = TAKEN for Gate 8 compliance)
  INSERT INTO acquisition.plot_schedule (
    proposal_id, plot_no, mouza_lgd, jl_no, plot_id,
    plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd,
    total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks,
    entry_by, updt_by, entry_ts, updt_ts
  ) VALUES (
    v_prop1_id, '19305011081301', v_mouza_lgd, v_jl_no, v_plot_id,
    'LR', '301', '',
    v_state_lgd, v_district_lgd, v_block_lgd,
    2.5000, 0.0000, 2.5000,
    'VERIFIED', 'TAKEN', 'Single owner plot - ready for nomination (2.5000 ac >= 2.0 threshold)',
    v_actor, v_actor, v_now, v_now
  ) ON CONFLICT (proposal_id, plot_no) DO UPDATE SET
    plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN',
    updt_by = v_actor, updt_ts = v_now
  RETURNING schedule_id INTO v_schedule_id;

  -- 3c. Plot Schedule Land Type (Tenancy -> Rayati Land)
  INSERT INTO acquisition.plot_schedule_land_type (
    schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts
  ) VALUES (
    v_schedule_id, 2, 7, 2.5000, 2.5000, 0.0000, v_actor, v_now
  ) ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET
    area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  -- 3d. Khatian (khatian_id = mouza_lgd || khatian_type(1=LR) || khatian_no)
  v_khatian_id := v_mouza_lgd::text || '1' || '301';  -- '305011081301'
  INSERT INTO master.khatian (
    khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts
  ) VALUES (
    v_khatian_id, '301', v_mouza_lgd, '1', 2.5000, v_actor, v_now
  ) ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  -- 3e. Khatian Plot Link
  v_kp_id := ('kp100001-0000-4000-8000-000000000001')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (
    khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts
  ) VALUES (
    v_kp_id, v_khatian_id, v_plot_id, 2.5000, v_actor, v_now
  ) ON CONFLICT (khatian_plot_id) DO UPDATE SET
    khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  -- 3f. Khatian Share (Owner: Ramesh Kumar Sahoo)
  v_share_id := ('sh100001-0000-4000-8000-000000000001')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner1_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (
    share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts
  ) VALUES (
    v_share_id, v_khatian_id, v_kp_id, v_owner1_id, 2.5000, 'ACTIVE', v_actor, v_now
  ) ON CONFLICT (share_id) DO UPDATE SET
    khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id,
    owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  -- 3g. Share Register (CONFIRMED - ready for nomination)
  v_share_reg_id := 'SR-PROP1-301';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop1_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (
    share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id,
    khatian_id, owner_id, owner_type, share_id, pan_hash,
    share_status, entry_by, entry_ts
  ) VALUES (
    v_share_reg_id, v_prop1_id, v_schedule_id, v_acq_mode_id, v_plot_id,
    v_khatian_id, v_owner1_id, 'CITIZEN', v_share_id, v_owner1_pan_hash,
    'CONFIRMED', v_actor, v_now
  ) ON CONFLICT (share_reg_id) DO UPDATE SET
    proposal_id = EXCLUDED.proposal_id, schedule_id = EXCLUDED.schedule_id,
    acq_mode_id = EXCLUDED.acq_mode_id, plot_id = EXCLUDED.plot_id,
    khatian_id = EXCLUDED.khatian_id, owner_id = EXCLUDED.owner_id,
    share_id = EXCLUDED.share_id, pan_hash = EXCLUDED.pan_hash,
    share_status = 'CONFIRMED';

  -- 3h. Form-I Claim (opted_monetary_in_lieu_of_employment = false for employment eligibility)
  v_claim_id := 'CLM-PROP1-301-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP1-301-0001';
  INSERT INTO claims.form_i_claim (
    id, claim_code, proposal_id, share_reg_id, owner_id,
    claimant_name, citizen_id_hash, own_share_acres,
    opted_monetary_in_lieu_of_employment, state,
    ecl_approval_status, ecl_approved_at, ecl_approved_by,
    photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id,
    bank_name, bank_branch, bank_account_number, bank_ifsc,
    match_status, entry_by, entry_ts
  ) VALUES (
    v_claim_id, 'FORM1-2026-PROP1-001', v_prop1_id, v_share_reg_id, v_owner1_id,
    'Ramesh Kumar Sahoo', v_owner1_pan_hash, 2.5000,
    false, 'Published',
    'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in',
    'DOC-PHOTO-P1-001', 'DOC-PASS-P1-001', 'DOC-AFF-P1-001', 'DOC-TITLE-P1-001', 'DOC-FORM1-P1-001',
    'State Bank of India', 'Bankola Branch', '10928374651', 'SBIN0001234',
    'MATCHED', v_actor, v_now
  ) ON CONFLICT (id) DO UPDATE SET
    state = 'Published', ecl_approval_status = 'APPROVED', ecl_approved_at = clock_timestamp();

  INSERT INTO claims.form_i_claim_plot (
    id, form_i_claim_id, share_reg_id, khatian_id, plot_id,
    plot_schedule_id, plot_no, khatian_no, khatian_type,
    own_share_acres, total_ror_area, title_approval_status,
    title_verified_by, title_verified_ts, scrutiny_remarks,
    opted_monetary_in_lieu
  ) VALUES (
    v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id,
    v_schedule_id::text, '19305011081301', '301', 'LR',
    2.5000, 2.5000, 'APPROVED',
    'amin.surveyor@coalrr.gov.in', clock_timestamp(),
    'Title scrutiny completed and field-verified against RoR volume. Ready for Form-A nomination.',
    false
  ) ON CONFLICT (id) DO UPDATE SET
    title_approval_status = 'APPROVED', title_verified_ts = clock_timestamp();

  -- ============================================================================
  -- 4. PROPOSAL 2: Multi-Owner Family - 3 Plots Pooled (Plots 302, 303, 304)
  --    Owner1 (Ramesh): Plot 302 (1.2000 ac) + Plot 303 (0.8000 ac) = 2.0000 ac
  --    Owner2 (Savitri): Plot 304 (1.5000 ac) = 1.5000 ac
  --    Total pooled = 3.5000 ac (exceeds 2.0 threshold)
  -- ============================================================================
  -- Plot 302 (Owner1 - Ramesh)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza_lgd, 'LR', '302', '', v_jl_no, 1.2000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop2_id, '19305011081302', v_mouza_lgd, v_jl_no, v_plot_id, 'LR', '302', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 1.2000, 0.0000, 1.2000,
    'VERIFIED', 'TAKEN', 'Multi-owner family plot 1 (Owner1: Ramesh Kumar Sahoo)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 1.2000, 1.2000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza_lgd::text || '1' || '302';  -- '305011081302'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '302', v_mouza_lgd, '1', 1.2000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100002-0000-4000-8000-000000000002')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 1.2000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100002-0000-4000-8000-000000000002')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner1_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner1_id, 1.2000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP2-302';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop2_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop2_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner1_id, 'CITIZEN', v_share_id, v_owner1_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP2-302-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP2-302-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP2-001', v_prop2_id, v_share_reg_id, v_owner1_id, 'Ramesh Kumar Sahoo', v_owner1_pan_hash, 1.2000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P2-001', 'DOC-PASS-P2-001', 'DOC-AFF-P2-001', 'DOC-TITLE-P2-001', 'DOC-FORM1-P2-001', 'State Bank of India', 'Bankola Branch', '10928374652', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011081302', '302', 'LR', 1.2000, 1.2000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified for multi-owner family pool.', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- Plot 303 (Owner1 - Ramesh)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza_lgd, 'LR', '303', '', v_jl_no, 0.8000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop2_id, '19305011081303', v_mouza_lgd, v_jl_no, v_plot_id, 'LR', '303', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 0.8000, 0.0000, 0.8000,
    'VERIFIED', 'TAKEN', 'Multi-owner family plot 2 (Owner1: Ramesh Kumar Sahoo)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 0.8000, 0.8000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza_lgd::text || '1' || '303';  -- '305011081303'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '303', v_mouza_lgd, '1', 0.8000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100003-0000-4000-8000-000000000003')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 0.8000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100003-0000-4000-8000-000000000003')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner1_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner1_id, 0.8000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP2-303';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop2_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop2_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner1_id, 'CITIZEN', v_share_id, v_owner1_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP2-303-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP2-303-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP2-002', v_prop2_id, v_share_reg_id, v_owner1_id, 'Ramesh Kumar Sahoo', v_owner1_pan_hash, 0.8000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P2-002', 'DOC-PASS-P2-002', 'DOC-AFF-P2-002', 'DOC-TITLE-P2-002', 'DOC-FORM1-P2-002', 'State Bank of India', 'Bankola Branch', '10928374653', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011081303', '303', 'LR', 0.8000, 0.8000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified for multi-owner family pool.', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- Plot 304 (Owner2 - Savitri Sahoo, Spouse)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza_lgd, 'LR', '304', '', v_jl_no, 1.5000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop2_id, '19305011081304', v_mouza_lgd, v_jl_no, v_plot_id, 'LR', '304', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 1.5000, 0.0000, 1.5000,
    'VERIFIED', 'TAKEN', 'Multi-owner family plot 3 (Owner2: Savitri Sahoo - Spouse)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 1.5000, 1.5000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza_lgd::text || '1' || '304';  -- '305011081304'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '304', v_mouza_lgd, '1', 1.5000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100004-0000-4000-8000-000000000004')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 1.5000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100004-0000-4000-8000-000000000004')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner2_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner2_id, 1.5000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP2-304';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop2_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop2_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner2_id, 'CITIZEN', v_share_id, v_owner2_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP2-304-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP2-304-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP2-003', v_prop2_id, v_share_reg_id, v_owner2_id, 'Savitri Sahoo', v_owner2_pan_hash, 1.5000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P2-003', 'DOC-PASS-P2-003', 'DOC-AFF-P2-003', 'DOC-TITLE-P2-003', 'DOC-FORM1-P2-003', 'State Bank of India', 'Bankola Branch', '10928374654', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011081304', '304', 'LR', 1.5000, 1.5000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified for multi-owner family pool (Spouse).', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- ============================================================================
  -- 5. PROPOSAL 3: Multiple Nominees from Same Land Loser Family
  --    Owner5 (Bikram Das): Plot 305 (2.0000 ac) -> Nominee: Manoranjan Das (Nephew, Owner6)
  --    Owner5 (Bikram Das): Plot 306 (1.0000 ac) -> Nominee: Manoranjan Das (Nephew, Owner6) - SAME NOMINEE
  --    Total pooled = 3.0000 ac for single nominee Manoranjan Das (multiple nomination pattern)
  -- ============================================================================
  -- Plot 305 (Owner5 - Bikram Das)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza_lgd, 'LR', '305', '', v_jl_no, 2.0000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop3_id, '19305011081305', v_mouza_lgd, v_jl_no, v_plot_id, 'LR', '305', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 2.0000, 0.0000, 2.0000,
    'VERIFIED', 'TAKEN', 'Multi-nominee family plot 1 (Owner: Bikram Das -> Nominee: Manoranjan Das)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 2.0000, 2.0000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza_lgd::text || '1' || '305';  -- '305011081305'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '305', v_mouza_lgd, '1', 2.0000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100005-0000-4000-8000-000000000005')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 2.0000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100005-0000-4000-8000-000000000005')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner5_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner5_id, 2.0000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP3-305';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop3_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop3_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner5_id, 'CITIZEN', v_share_id, v_owner5_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP3-305-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP3-305-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP3-001', v_prop3_id, v_share_reg_id, v_owner5_id, 'Bikram Das', v_owner5_pan_hash, 2.0000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P3-001', 'DOC-PASS-P3-001', 'DOC-AFF-P3-001', 'DOC-TITLE-P3-001', 'DOC-FORM1-P3-001', 'State Bank of India', 'Bankola Branch', '10928374655', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011081305', '305', 'LR', 2.0000, 2.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified. Multiple nominations to same nominee (Manoranjan Das).', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- Plot 306 (Owner5 - Bikram Das) - SAME OWNER, SAME NOMINEE
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza_lgd, 'LR', '306', '', v_jl_no, 1.0000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop3_id, '19305011081306', v_mouza_lgd, v_jl_no, v_plot_id, 'LR', '306', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 1.0000, 0.0000, 1.0000,
    'VERIFIED', 'TAKEN', 'Multi-nominee family plot 2 (Owner: Bikram Das -> SAME Nominee: Manoranjan Das)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 1.0000, 1.0000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza_lgd::text || '1' || '306';  -- '305011081306'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '306', v_mouza_lgd, '1', 1.0000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100006-0000-4000-8000-000000000006')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 1.0000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100006-0000-4000-8000-000000000006')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner5_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner5_id, 1.0000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP3-306';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop3_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop3_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner5_id, 'CITIZEN', v_share_id, v_owner5_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP3-306-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP3-306-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP3-002', v_prop3_id, v_share_reg_id, v_owner5_id, 'Bikram Das', v_owner5_pan_hash, 1.0000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P3-002', 'DOC-PASS-P3-002', 'DOC-AFF-P3-002', 'DOC-TITLE-P3-002', 'DOC-FORM1-P3-002', 'State Bank of India', 'Bankola Branch', '10928374656', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011081306', '306', 'LR', 1.0000, 1.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified. Second plot contributing to SAME nominee (Manoranjan Das). Total pooled = 3.0 ac.', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- ============================================================================
  -- 6. PROPOSAL 4: Cross-Mouza Plots (Same Project, Different Mouzas)
  --    Mouza 1 (KOTALSHOLE - 30501108): Plot 307 (1.5000 ac) Owner7 (Nirmal Mondal)
  --    Mouza 2 (KOTALSHOLE_ADJ - 30501109): Plot 308 (1.0000 ac) Owner8 (Goutam Roy)
  --    Total pooled = 2.5000 ac for nominee Tapas Sen (Owner9)
  -- ============================================================================
  -- Plot 307 (Mouza 1 - KOTALSHOLE, Owner7 - Nirmal Mondal)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza_lgd, 'LR', '307', '', v_jl_no, 1.5000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop4_id, '19305011081307', v_mouza_lgd, v_jl_no, v_plot_id, 'LR', '307', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 1.5000, 0.0000, 1.5000,
    'VERIFIED', 'TAKEN', 'Cross-mouza plot 1 (Mouza: KOTALSHOLE, Owner: Nirmal Mondal)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 1.5000, 1.5000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza_lgd::text || '1' || '307';  -- '305011081307'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '307', v_mouza_lgd, '1', 1.5000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100007-0000-4000-8000-000000000007')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 1.5000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100007-0000-4000-8000-000000000007')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner7_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner7_id, 1.5000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP4-307';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop4_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop4_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner7_id, 'CITIZEN', v_share_id, v_owner7_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP4-307-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP4-307-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP4-001', v_prop4_id, v_share_reg_id, v_owner7_id, 'Nirmal Chandra Mondal', v_owner7_pan_hash, 1.5000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P4-001', 'DOC-PASS-P4-001', 'DOC-AFF-P4-001', 'DOC-TITLE-P4-001', 'DOC-FORM1-P4-001', 'State Bank of India', 'Bankola Branch', '10928374657', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011081307', '307', 'LR', 1.5000, 1.5000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified. Cross-mouza plot (KOTALSHOLE). Nominee: Tapas Sen.', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- Plot 308 (Mouza 2 - KOTALSHOLE_ADJ, Owner8 - Goutam Roy)
  INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, jl_no, total_ror_area, is_active, entry_by, entry_ts, state_lgd, district_lgd, block_lgd)
  VALUES (v_mouza2_lgd, 'LR', '308', '', v_mouza2_jl_no, 1.0000, true, v_actor, v_now, v_state_lgd, v_district_lgd, v_block_lgd)
  ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no) DO UPDATE SET total_ror_area = EXCLUDED.total_ror_area
  RETURNING plot_id INTO v_plot_id;

  INSERT INTO acquisition.plot_schedule (proposal_id, plot_no, mouza_lgd, jl_no, plot_id, plot_ty, plot_number, bata_no,
    state_lgd, district_lgd, block_lgd, total_ror_area, previously_purchased_area, to_be_acquired_area,
    acq_status, poss_status, remarks, entry_by, updt_by, entry_ts, updt_ts)
  VALUES (v_prop4_id, '19305011091308', v_mouza2_lgd, v_mouza2_jl_no, v_plot_id, 'LR', '308', '',
    v_state_lgd, v_district_lgd, v_block_lgd, 1.0000, 0.0000, 1.0000,
    'VERIFIED', 'TAKEN', 'Cross-mouza plot 2 (Mouza: KOTALSHOLE_ADJ, Owner: Goutam Roy)', v_actor, v_actor, v_now, v_now)
  ON CONFLICT (proposal_id, plot_no) DO UPDATE SET plot_id = EXCLUDED.plot_id, acq_status = 'VERIFIED', poss_status = 'TAKEN'
  RETURNING schedule_id INTO v_schedule_id;

  INSERT INTO acquisition.plot_schedule_land_type (schedule_id, landt_id, sub_landt_id, area, area_to_acquire, area_acquired, entry_by, entry_ts)
  VALUES (v_schedule_id, 2, 7, 1.0000, 1.0000, 0.0000, v_actor, v_now)
  ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET area = EXCLUDED.area, area_to_acquire = EXCLUDED.area_to_acquire;

  v_khatian_id := v_mouza2_lgd::text || '1' || '308';  -- '305011091308'
  INSERT INTO master.khatian (khatian_id, khatian_no, mouza_lgd, khatian_type, total_area, entry_by, entry_ts)
  VALUES (v_khatian_id, '308', v_mouza2_lgd, '1', 1.0000, v_actor, v_now)
  ON CONFLICT (khatian_id) DO UPDATE SET total_area = EXCLUDED.total_area;

  v_kp_id := ('kp100008-0000-4000-8000-000000000008')::uuid;
  DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;
  INSERT INTO master.khatian_plot (khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by, entry_ts)
  VALUES (v_kp_id, v_khatian_id, v_plot_id, 1.0000, v_actor, v_now)
  ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;

  v_share_id := ('sh100008-0000-4000-8000-000000000008')::uuid;
  DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner8_id AND status = 'ACTIVE' AND share_id != v_share_id;
  INSERT INTO master.khatian_share (share_id, khatian_id, khatian_plot_id, owner_id, share_acres, status, entry_by, entry_ts)
  VALUES (v_share_id, v_khatian_id, v_kp_id, v_owner8_id, 1.0000, 'ACTIVE', v_actor, v_now)
  ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';

  v_share_reg_id := 'SR-PROP4-308';
  DELETE FROM claims.share_register WHERE proposal_id = v_prop4_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;
  INSERT INTO claims.share_register (share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id, khatian_id, owner_id, owner_type, share_id, pan_hash, share_status, entry_by, entry_ts)
  VALUES (v_share_reg_id, v_prop4_id, v_schedule_id, v_acq_mode_id, v_plot_id, v_khatian_id, v_owner8_id, 'CITIZEN', v_share_id, v_owner8_pan_hash, 'CONFIRMED', v_actor, v_now)
  ON CONFLICT (share_reg_id) DO UPDATE SET share_status = 'CONFIRMED';

  v_claim_id := 'CLM-PROP4-308-0001';
  v_claim_plot_id := 'CLM-PLOT-PROP4-308-0001';
  INSERT INTO claims.form_i_claim (id, claim_code, proposal_id, share_reg_id, owner_id, claimant_name, citizen_id_hash, own_share_acres, opted_monetary_in_lieu_of_employment, state, ecl_approval_status, ecl_approved_at, ecl_approved_by, photo_doc_id, passbook_doc_id, magistrate_affidavit_doc_id, title_deed_doc_id, signed_form_i_doc_id, bank_name, bank_branch, bank_account_number, bank_ifsc, match_status, entry_by, entry_ts)
  VALUES (v_claim_id, 'FORM1-2026-PROP4-002', v_prop4_id, v_share_reg_id, v_owner8_id, 'Goutam Roy', v_owner8_pan_hash, 1.0000, false, 'Published', 'APPROVED', clock_timestamp(), 'surveyor@coalrr.gov.in', 'DOC-PHOTO-P4-002', 'DOC-PASS-P4-002', 'DOC-AFF-P4-002', 'DOC-TITLE-P4-002', 'DOC-FORM1-P4-002', 'State Bank of India', 'Bankola Branch', '10928374658', 'SBIN0001234', 'MATCHED', v_actor, v_now)
  ON CONFLICT (id) DO UPDATE SET state = 'Published', ecl_approval_status = 'APPROVED';

  INSERT INTO claims.form_i_claim_plot (id, form_i_claim_id, share_reg_id, khatian_id, plot_id, plot_schedule_id, plot_no, khatian_no, khatian_type, own_share_acres, total_ror_area, title_approval_status, title_verified_by, title_verified_ts, scrutiny_remarks, opted_monetary_in_lieu)
  VALUES (v_claim_plot_id, v_claim_id, v_share_reg_id, v_khatian_id, v_plot_id, v_schedule_id::text, '19305011091308', '308', 'LR', 1.0000, 1.0000, 'APPROVED', 'amin.surveyor@coalrr.gov.in', clock_timestamp(), 'Title verified. Cross-mouza plot (KOTALSHOLE_ADJ). Nominee: Tapas Sen. Total pooled = 2.5 ac.', false)
  ON CONFLICT (id) DO UPDATE SET title_approval_status = 'APPROVED';

  -- ============================================================================
  -- 7. ENTITLEMENT LEDGER PRE-RECORDS (for BR-1 enforcement checks)
  -- ============================================================================
  -- Ensure no prior JOB_CONSUMED for any of the nominee PANs
  DELETE FROM disbursement.entitlement_ledger
  WHERE payee_pan_hash IN (
    v_owner1_pan_hash, v_owner2_pan_hash, v_owner3_pan_hash, v_owner4_pan_hash,
    v_owner5_pan_hash, v_owner6_pan_hash, v_owner7_pan_hash, v_owner8_pan_hash, v_owner9_pan_hash
  ) AND delta_type = 'JOB_CONSUMED';

  RAISE NOTICE '============================================================';
  RAISE NOTICE '4 EMPLOYMENT PROPOSALS READY FOR NOMINATION TESTING';
  RAISE NOTICE '============================================================';
  RAISE NOTICE '';
  RAISE NOTICE 'PROPOSAL 1 (v_prop1_id): Single Owner - Single Plot';
  RAISE NOTICE '  Project: % | Proposal: %', v_proj_cd, v_prop1_no;
  RAISE NOTICE '  Owner: Ramesh Kumar Sahoo (PAN: 970K)';
  RAISE NOTICE '  Plot: 301 (KOTALSHOLE) | Area: 2.5000 ac | Khatian: 305011081301';
  RAISE NOTICE '  Form-I: CLM-PROP1-301-0001 | opted_monetary=false | Title: APPROVED';
  RAISE NOTICE '  Share Register: SR-PROP1-301 | Status: CONFIRMED';
  RAISE NOTICE '  Possession: TAKEN | Ready for Form-A nomination (single nominee)';
  RAISE NOTICE '';
  RAISE NOTICE 'PROPOSAL 2 (v_prop2_id): Multi-Owner Family - 3 Plots Pooled';
  RAISE NOTICE '  Project: % | Proposal: %', v_proj_cd, v_prop2_no;
  RAISE NOTICE '  Owner1: Ramesh (PAN: 970K) -> Plots 302 (1.20) + 303 (0.80) = 2.00 ac';
  RAISE NOTICE '  Owner2: Savitri (PAN: 8821, Spouse) -> Plot 304 (1.50 ac)';
  RAISE NOTICE '  Total Pooled: 3.5000 ac (exceeds 2.0 threshold)';
  RAISE NOTICE '  Khatians: 305011081302, 305011081303, 305011081304';
  RAISE NOTICE '  All Form-I: opted_monetary=false, Title: APPROVED, Share Reg: CONFIRMED';
  RAISE NOTICE '  Ready for Form-A nomination (pooled family nomination)';
  RAISE NOTICE '';
  RAISE NOTICE 'PROPOSAL 3 (v_prop3_id): Multiple Nominations to SAME Nominee';
  RAISE NOTICE '  Project: % | Proposal: %', v_proj_cd, v_prop3_no;
  RAISE NOTICE '  Owner: Bikram Das (PAN: 1144) -> Plots 305 (2.00) + 306 (1.00) = 3.00 ac';
  RAISE NOTICE '  Nominee: Manoranjan Das (PAN: 1155, Nephew) - SAME nominee for both plots';
  RAISE NOTICE '  Khatians: 305011081305, 305011081306';
  RAISE NOTICE '  All Form-I: opted_monetary=false, Title: APPROVED, Share Reg: CONFIRMED';
  RAISE NOTICE '  Ready for Form-A nomination (multiple plots -> single nominee)';
  RAISE NOTICE '';
  RAISE NOTICE 'PROPOSAL 4 (v_prop4_id): Cross-Mouza Plots';
  RAISE NOTICE '  Project: % | Proposal: %', v_proj_cd, v_prop4_no;
  RAISE NOTICE '  Mouza 1 (KOTALSHOLE, 30501108): Plot 307 (1.50 ac) Owner: Nirmal (PAN: 1166)';
  RAISE NOTICE '  Mouza 2 (KOTALSHOLE_ADJ, 30501109): Plot 308 (1.00 ac) Owner: Goutam (PAN: 1177)';
  RAISE NOTICE '  Nominee: Tapas Sen (PAN: 1188) | Total Pooled: 2.5000 ac';
  RAISE NOTICE '  Khatians: 305011081307, 305011091308';
  RAISE NOTICE '  All Form-I: opted_monetary=false, Title: APPROVED, Share Reg: CONFIRMED';
  RAISE NOTICE '  Ready for Form-A nomination (cross-mouza pooled nomination)';
  RAISE NOTICE '';
  RAISE NOTICE 'NEXT STEPS (Manual/Test):';
  RAISE NOTICE '  1. Form-A Nomination: Create nominee_pool for each proposal';
  RAISE NOTICE '  2. Form-V Application: Nominee submits employment application';
  RAISE NOTICE '  3. Form-VI Declaration: Self-declaration by nominee';
  RAISE NOTICE '  4. Form-C Consensus: Family consent (if multiple owners)';
  RAISE NOTICE '  5. 8-Gate Verification: Unit -> Area -> HQ -> Publication -> Appointment';
  RAISE NOTICE '============================================================';
END $$;

COMMIT;