-- ==============================================================================
-- Pipeline Seed: Demo M9 & M10 Employment Module Integration
-- Target Proposal: 235d4791-928f-4cc7-a3f7-9100096013dc
-- Target Project:  19410141030001 (Bankola CoalMine OCP Phase-I)
-- Primary Identity: Ramesh Kumar Sahoo (PAN ending 970K)
-- Designated Nominee: Rajesh Sahoo (Son, age 26, PAN ending 1122)
-- Invariants:      BR-1 (One job per PAN), BR-2 (XOR burn), BR-10 (>= 2.0 ac), BR-21 (Possession TAKEN)
-- ==============================================================================

BEGIN;

DO $$
DECLARE
  v_proposal_id CONSTANT UUID := '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid;
  v_proj_cd     CONSTANT VARCHAR(30) := '19410141030001';
  v_owner_id    CONSTANT UUID := 'b1010001-0000-4000-8000-000000000001'::uuid;
  v_pan_hash    CONSTANT CHAR(64) := 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef';
  v_pan_last4   CONSTANT VARCHAR(4) := '970K';
  v_paf_id      CONSTANT VARCHAR(64) := '4101847293051640';

  -- Savitri Sahoo (Spouse, Co-contributor for Plot 102)
  v_savitri_owner_id CONSTANT UUID := 'b1010001-0000-4000-8000-000000000002'::uuid;
  v_savitri_pan_hash CONSTANT CHAR(64) := 'a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8821';
  v_savitri_pan_last4 CONSTANT VARCHAR(4) := '8821';

  -- Rajesh Sahoo (Son, Designated Nominee)
  v_nominee_pan_hash CONSTANT CHAR(64) := 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122';
  v_nominee_pan_last4 CONSTANT VARCHAR(4) := '1122';

  -- M2/M3 IDs for Plot 101
  v_khatian_id  VARCHAR(64);
  v_kp_id       CONSTANT UUID := 'b1010002-0000-4000-8000-000000000001'::uuid;
  v_share_id    CONSTANT UUID := 'b1010003-0000-4000-8000-000000000001'::uuid;
  v_share_reg_id CONSTANT VARCHAR(64) := 'SR-235D-4101-101';
  v_claim_id    CONSTANT VARCHAR(36) := 'CLM-2026-4101-0001';
  v_claim_plot_id CONSTANT VARCHAR(36) := 'CLM-PLOT-4101-0001';

  -- M2/M3 IDs for Plot 102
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

  v_mouza_lgd   BIGINT;
  v_jl_no       VARCHAR(10);
  v_acq_mode_id BIGINT;
  v_schedule_id BIGINT;
  v_plot_id     BIGINT;
BEGIN
  -- Resolve Mouza Bankola
  SELECT mouza_lgd, COALESCE(jl_no, '10') INTO v_mouza_lgd, v_jl_no
  FROM master.mouza
  WHERE mouza_en ILIKE '%Bankola%' OR is_active = true
  ORDER BY (mouza_en ILIKE '%Bankola%') DESC
  LIMIT 1;

  v_khatian_id := v_mouza_lgd::text || '1101';
  v_khatian_102_id := v_mouza_lgd::text || '1102';

  SELECT acq_mode_id INTO v_acq_mode_id
  FROM acquisition.acq_proposal
  WHERE proposal_id = v_proposal_id;

  IF v_acq_mode_id IS NULL THEN
    v_acq_mode_id := 1;
  END IF;

  -- Ensure Project Quota is set
  UPDATE master.project
  SET total_emp_sanctioned = 50
  WHERE proj_cd IN (v_proj_cd, 'ECL/4101/4103/0001');

  -- ---------------------------------------------------------------------------
  -- 1. M6 FAMILY MEMBER ROSTER
  -- ---------------------------------------------------------------------------
  -- Savitri Sahoo (Spouse), Rajesh Sahoo (Son, age 26, PAN 1122), Priya Sahoo (Daughter)
  INSERT INTO master.land_owner (
    owner_id, pan_hash, pan_last4, full_name, owner_type, owner_code, entry_by
  ) VALUES (
    v_savitri_owner_id, v_savitri_pan_hash, v_savitri_pan_last4, 'Savitri Sahoo', 'PERSON', 'OWN-4101-0002', 'system'
  ) ON CONFLICT (owner_id) DO UPDATE 
    SET pan_hash = EXCLUDED.pan_hash, pan_last4 = EXCLUDED.pan_last4, full_name = EXCLUDED.full_name;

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
  -- 2. PLOT SCHEDULE: MARK PLOT 101 POSSESSION = 'TAKEN' (Gate 8 Compliance)
  -- ---------------------------------------------------------------------------
  UPDATE acquisition.plot_schedule
  SET poss_status = 'TAKEN'
  WHERE proposal_id = v_proposal_id AND plot_no = '101';

  SELECT schedule_id, plot_id INTO v_schedule_id, v_plot_id
  FROM acquisition.plot_schedule
  WHERE proposal_id = v_proposal_id AND plot_no = '101';

  -- ---------------------------------------------------------------------------
  -- 3. M9 CONTIGUOUS SHARE: PLOT 102 (0.7500 ac) FOR SAVITRI SAHOO
  -- Total Pooled Acreage = 1.5000 + 0.7500 = 2.2500 ac (>= 2.0000 ac BR-10 threshold)
  -- ---------------------------------------------------------------------------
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

  -- Form-I Claim for Plot 102 (opted_monetary_in_lieu = false for XOR employment compliance)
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
  -- 4. M9 NOMINEE POOL & CONTRIBUTIONS
  -- ---------------------------------------------------------------------------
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

  -- Ensure pool preserves 2.2500 acres and CONSUMED terminal state
  UPDATE employment.nominee_pool
  SET pooled_acreage = 2.2500,
      threshold_met = true,
      status = 'CONSUMED',
      apply_button_unlocked = false
  WHERE pool_id = v_pool_id;

  -- ---------------------------------------------------------------------------
  -- 5. M10 EMPLOYMENT APPLICATION & 8-GATE APPOINTMENT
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
  -- 6. PROCESS SPINE (DEC-40)
  -- ---------------------------------------------------------------------------
  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(), 'employment_application', v_application_id::text, 'EMPLOYMENT_APP', 'Appointed', clock_timestamp(), clock_timestamp()
  ) ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE
    SET state = 'Appointed', state_entered_at = clock_timestamp();

  -- ---------------------------------------------------------------------------
  -- 7. MASTER SEQUENCES FOR EMPLOYMENT APPLICATION & JOB SERIAL
  -- ---------------------------------------------------------------------------
  INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
  VALUES
    ('EMPLOYMENT_APPLICATION', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('EMPLOYMENT_JOB_SERIAL', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('employment_application', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint),
    ('job_serial', v_proj_cd, 1, EXTRACT(EPOCH FROM now())::bigint)
  ON CONFLICT (entity_type, scope_id) DO UPDATE
    SET last_seq = GREATEST(master.entity_sequence.last_seq, EXCLUDED.last_seq),
        updt_ts = EXCLUDED.updt_ts;

  -- ---------------------------------------------------------------------------
  -- 8. ENTITLEMENT LEDGER: AREA_CONSUMED & JOB_CONSUMED RECORDS
  -- ---------------------------------------------------------------------------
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

  -- ---------------------------------------------------------------------------
  -- 9. GATE 9: STATUTORY OFFLINE MILESTONES (COMPLETED)
  -- ---------------------------------------------------------------------------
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

  RAISE NOTICE 'M9 & M10 Demo Data successfully seeded and verified!';
END $$;

-- -----------------------------------------------------------------------------
-- 9. CITIZEN CAPABILITIES FUNCTION (With Nominee Pool & Colliery Appointment)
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

