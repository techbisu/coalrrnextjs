-- ============================================================================
-- Seed Script: M2 Land Acquisition -> M3 Citizen Form-I -> M4 Share-Register Payroll
-- Target Project: Bankola CoalMine OCP Phase-I (proj_cd = '19410141030001',
--                 ecl_proj_cd = 'ECL/4101/4103/0001', area_cd = '4101', mine_cd = '4103')
-- Mapped Master Mouzas (verified from master.proj_aprv_location & master.mouza):
--   1) 2819052  - ANDAL   (JL 052, state_lgd = 19, district_lgd = 704, block_lgd = 2819)  -> 15 plots (501-515)
--   2) 70401035 - ASANSOL (JL 035, state_lgd = 19, district_lgd = 704, block_lgd = 70401) ->  5 plots (516-520)
--
-- Composite Plot & Khatian ID Format (BR-32 / src/shared/utils/plot.utils.ts):
--   plot_id / plot_no = state_lgd || mouza_lgd || plot_ty_code || plot_number || bata_no
--     e.g. 19 || 2819052 || 1 || 501 || '' -> 1928190521501 (13 digits, LR 501)
--          19 || 70401035 || 2 || 520 || '' -> 19704010352520 (14 digits, RS 520)
--   khatian_id        = mouza_lgd || khatian_type_code || clean_khatian_no
--     e.g. 2819052 || 1 || 501 -> '28190521501'
--
-- Idempotent & Read-Safe: Wrapped in BEGIN; ... COMMIT; using deterministic IDs.
-- Review manually before executing against PostgreSQL.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_proposal_id CONSTANT UUID        := 'c2026001-4101-4103-8000-000000000001'::uuid;
  v_proposal_no CONSTANT VARCHAR(30) := 'ECL/4101/4103/0001/ACQ/0003';
  v_proj_cd     CONSTANT VARCHAR(30) := '19410141030001';
  v_area_cd     CONSTANT VARCHAR(30) := '4101';
  v_mine_cd     CONSTANT VARCHAR(30) := '4103';
  v_acq_mode_id CONSTANT BIGINT      := 1; -- CBA (A&D) Act 1957
  v_actor       CONSTANT VARCHAR(20) := '47'; -- GM LRE (existing user_id 47)
  v_now         CONSTANT BIGINT      := (EXTRACT(EPOCH FROM now()))::bigint;

  v_schedule_id BIGINT;
  v_kp_id       UUID;
  r             pg_catalog.record; -- Explicit pg_catalog.record avoids shadowing by possession.record in database search_path
BEGIN
  -- Guard: fail fast if target baseline-locked project or mapped mouzas are missing
  IF NOT EXISTS (
    SELECT 1 FROM master.project
    WHERE proj_cd = v_proj_cd AND del_ts IS NULL AND locked_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Target baseline-locked project % not found in master.project', v_proj_cd;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM master.mouza WHERE mouza_lgd = 2819052)
     OR NOT EXISTS (SELECT 1 FROM master.mouza WHERE mouza_lgd = 70401035) THEN
    RAISE EXCEPTION 'Required mapped mouzas (2819052 ANDAL, 70401035 ASANSOL) not found in master.mouza';
  END IF;

  -- 1. CBA Proposal in GAZETTE_S9_PUBLISHED (M3 Citizen Claim Gate 2 & M4 Escalation Anchor)
  INSERT INTO acquisition.acq_proposal (
    proposal_id, proposal_no, proposal_dt, mine_cd, area_cd, proj_cd, acq_mode_id,
    purpose_justification, is_within_pr_limit, overall_status, tot_acq_area,
    gazette_s9_ref, gazette_s9_dt, notification_dt,
    entry_by, updt_by, entry_ts, updt_ts
  ) VALUES (
    v_proposal_id,
    v_proposal_no,
    DATE '2026-03-01',
    v_mine_cd,
    v_area_cd,
    v_proj_cd,
    v_acq_mode_id,
    'Coal Bearing Areas (A&D) Act 1957 Section-9 Notified Schedule — 20 LGD-Formatted Plots (Andal & Asansol) ready for M3 Form-I Claims and M4 Share-Register Compensation Payroll',
    TRUE,
    'GAZETTE_S9_PUBLISHED',
    24.5000,
    'S.O. 2026/ECL/4101/S9-003',
    DATE '2026-06-15',
    DATE '2026-06-15',
    v_actor, v_actor, v_now, v_now
  )
  ON CONFLICT (proposal_id) DO UPDATE SET
    overall_status  = EXCLUDED.overall_status,
    tot_acq_area    = EXCLUDED.tot_acq_area,
    gazette_s9_ref  = EXCLUDED.gazette_s9_ref,
    gazette_s9_dt   = EXCLUDED.gazette_s9_dt,
    notification_dt = EXCLUDED.notification_dt,
    updt_by         = EXCLUDED.updt_by,
    updt_ts         = EXCLUDED.updt_ts;

  -- 2. Workflow Process Row (UPPER_SNAKE_CASE state matching LAND_SCHEDULE_CBA)
  INSERT INTO public.process (
    id, entity_type, entity_id, flow_code, state, state_entered_at, created_at
  ) VALUES (
    gen_random_uuid(),
    'acq_land_schedule',
    v_proposal_id::text,
    'LAND_SCHEDULE_CBA',
    'GAZETTE_S9_PUBLISHED',
    now(),
    now()
  )
  ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE SET
    state            = EXCLUDED.state,
    state_entered_at = EXCLUDED.state_entered_at;

  -- 3. Insert 20 Plots across ANDAL (2819052, 15 plots) & ASANSOL (70401035, 5 plots)
  --    with Master Land Owners, Khatians, Khatian Plots, Khatian Shares,
  --    Acquisition Plot Schedules, Land Type Breakups, and Locked M3 Share Register Slices
  FOR r IN
    SELECT *
    FROM (VALUES
      -- (idx, mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_ty, plot_number, bata_no, ror_area, prev_area, acq_area, khatian_no, owner_name, pan_last4, pan_hash)
      -- Test PANs for auto-MATCH M3 claims: ABCPD0501E .. ABCPD0520E (hashed via IdentityCryptoService.hashPAN)
      ( 1, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '501', '', 1.2500::numeric(12,4), 0.0000::numeric(12,4), 1.2500::numeric(12,4), '501', 'Subhasis Banerjee',      '0501', 'b0db9fa993a9e8fc20382abd34788201eb06b52648b09d18797ebd5fe0589ccb'),
      ( 2, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '502', '', 1.5000::numeric(12,4), 0.0000::numeric(12,4), 1.5000::numeric(12,4), '502', 'Anirban Chatterjee',     '0502', '9efc460536259e8c6bb99ca133d80e8fe6de9f7a7b342602faaf9c93706c26da'),
      ( 3, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '503', '', 0.8500::numeric(12,4), 0.0000::numeric(12,4), 0.8500::numeric(12,4), '503', 'Mousumi Mukherjee',      '0503', 'ff393e64163b29f581e427c7ea7535cf5aec345067b22b865f88a74fdd4a9735'),
      ( 4, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '504', '', 2.0000::numeric(12,4), 0.5000::numeric(12,4), 1.5000::numeric(12,4), '504', 'Debashis Mondal',        '0504', '3e3531ab4f344758cb00d4f9e27e171ab296087594b2abce89d83400fb1a9436'),
      ( 5, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '505', '', 1.1000::numeric(12,4), 0.0000::numeric(12,4), 1.1000::numeric(12,4), '505', 'Kalyan Kumar Bauri',     '0505', '34c96f4c7a17392d3d80d0fc7b1f12b9a9dd3db1d1c133d69f78899e1911a875'),
      ( 6, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '506', '', 0.7500::numeric(12,4), 0.0000::numeric(12,4), 0.7500::numeric(12,4), '506', 'Rina Devi Majhi',        '0506', 'ee45297585fce6c7e3d38e80d2db52642c556a2902cd5da33679ba2c64f563d2'),
      ( 7, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '507', '', 1.4000::numeric(12,4), 0.0000::numeric(12,4), 1.4000::numeric(12,4), '507', 'Tapan Kumar Ghosh',      '0507', '4f9bb31f0d029ca4786a726a031c3640196b85cb6f3ee7cdf49dac0e6b58ed13'),
      ( 8, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '508', '', 1.8000::numeric(12,4), 0.3000::numeric(12,4), 1.5000::numeric(12,4), '508', 'Bimal Chandra Das',      '0508', '151ff07eb1dd311593913cf91c6c80e28a1541ec44a89b5fa0b41871ab6484ab'),
      ( 9, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '509', '', 0.9500::numeric(12,4), 0.0000::numeric(12,4), 0.9500::numeric(12,4), '509', 'Purnima Chakraborty',    '0509', '92655d8313690fe6e68d0e1538dd5a3335ca293d759af1116b8af0ebbe1d635b'),
      (10, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '510', '', 1.3000::numeric(12,4), 0.0000::numeric(12,4), 1.3000::numeric(12,4), '510', 'Satyajit Roy',           '0510', 'a314119fdb8c8f0ac6e86f7b904aa89f731c28681dc22f87b4980edf47c90193'),
      (11, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '511', '', 1.1500::numeric(12,4), 0.0000::numeric(12,4), 1.1500::numeric(12,4), '511', 'Nandita Sen',            '0511', 'dd22d2abed574ba791e82d96d5162fbaf1851d3c687a73fbdb1c71136c4b209d'),
      (12, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '1', '512', '', 1.6000::numeric(12,4), 0.0000::numeric(12,4), 1.6000::numeric(12,4), '512', 'Haradhan Murmu',         '0512', 'd79178d5565a103d1da3029fc4c1d4cdbb0db051a7357ae02277712220dd0d99'),
      (13, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '2', '513', '', 1.0000::numeric(12,4), 0.0000::numeric(12,4), 1.0000::numeric(12,4), '513', 'Sandip Kumar Karmakar',  '0513', '3d75924c2b77bf89ca28cd263297a832df69cc4b808badc368917a09d5ceba06'),
      (14, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '2', '514', '', 0.9000::numeric(12,4), 0.0000::numeric(12,4), 0.9000::numeric(12,4), '514', 'Sharmila Pal',           '0514', '58e296cd05e516ca50456faffc9c65973f18b9729b22d844cd24ff5a10b77fe2'),
      (15, 2819052::bigint, '052', 19::bigint, 704::bigint,  2819::bigint, '2', '515', '', 1.2000::numeric(12,4), 0.0000::numeric(12,4), 1.2000::numeric(12,4), '515', 'Dipak Kumar Saha',       '0515', '9236e5d44cc07b5d9b9544ac040337cb735f6a8378d4212820094e8a6d50f6d1'),
      (16, 70401035::bigint,'035', 19::bigint, 704::bigint, 70401::bigint,'1', '516', '', 1.7500::numeric(12,4), 0.2500::numeric(12,4), 1.5000::numeric(12,4), '516', 'Arindam Bhattacharjee',  '0516', 'fdad695d89f838f01a9ac70b99975ddee597687ed9d96305b304966759030cfd'),
      (17, 70401035::bigint,'035', 19::bigint, 704::bigint, 70401::bigint,'1', '517', '', 1.0500::numeric(12,4), 0.0000::numeric(12,4), 1.0500::numeric(12,4), '517', 'Soma Rani Gorai',        '0517', '338edbe8777a44fb2cca0cb08e20eabefaaf2c44d7fabcd0dcafc3f7e83ac66d'),
      (18, 70401035::bigint,'035', 19::bigint, 704::bigint, 70401::bigint,'1', '518', '', 1.3500::numeric(12,4), 0.0000::numeric(12,4), 1.3500::numeric(12,4), '518', 'Prasanta Kumar Mahato',  '0518', '87a025e739eac3403697474bfb6b6b2f02246762dca6bdcab47a8f4d1d3a9608'),
      (19, 70401035::bigint,'035', 19::bigint, 704::bigint, 70401::bigint,'2', '519', '', 1.1500::numeric(12,4), 0.0000::numeric(12,4), 1.1500::numeric(12,4), '519', 'Lakshmi Kanta Bagdi',    '0519', '48a68e931d2ab1f8540476f7d51b9b4a833a56db0351e8489bb6171c1dc6207c'),
      (20, 70401035::bigint,'035', 19::bigint, 704::bigint, 70401::bigint,'2', '520', '', 1.0000::numeric(12,4), 0.0000::numeric(12,4), 1.0000::numeric(12,4), '520', 'Biswajit Layek',         '0520', 'ca947891b4685f450598aabc5b7c3dd9c34746effea3f2ffc291a10e1d89b40d')
    ) AS t(idx, mouza_lgd, jl_no, state_lgd, district_lgd, block_lgd, plot_ty, plot_number, bata_no, ror_area, prev_area, acq_area, khatian_no, owner_name, pan_last4, pan_hash)
  LOOP
    DECLARE
      v_plot_no      VARCHAR(30) := r.state_lgd::text || r.mouza_lgd::text || r.plot_ty || r.plot_number || r.bata_no;
      v_plot_id      BIGINT      := (r.state_lgd::text || r.mouza_lgd::text || r.plot_ty || r.plot_number || r.bata_no)::bigint;
      v_khatian_id   VARCHAR(64) := r.mouza_lgd::text || '1' || r.khatian_no;
      v_owner_id     UUID        := ('b2026001-0000-4000-8000-' || lpad(r.idx::text, 12, '0'))::uuid;
      v_owner_code   VARCHAR(30) := 'OWN-4101-' || lpad((500 + r.idx)::text, 4, '0');
      v_pan_hash     CHAR(64)    := r.pan_hash::char(64);
      v_kp_seed_id   UUID        := ('b2026002-0000-4000-8000-' || lpad(r.idx::text, 12, '0'))::uuid;
      v_share_id     UUID        := ('b2026003-0000-4000-8000-' || lpad(r.idx::text, 12, '0'))::uuid;
      v_share_reg_id TEXT        := 'SR-C2026-4101-' || lpad((500 + r.idx)::text, 4, '0');
    BEGIN
      -- 3a. master.land_plot (explicit composite LGD BIGINT plot_id)
      INSERT INTO master.land_plot (
        plot_id, mouza_lgd, plot_ty, plot_number, bata_no, jl_no,
        state_lgd, district_lgd, block_lgd, total_ror_area,
        is_active, entry_by, entry_ts
      ) OVERRIDING SYSTEM VALUE VALUES (
        v_plot_id, r.mouza_lgd, r.plot_ty, r.plot_number, r.bata_no, r.jl_no,
        r.state_lgd, r.district_lgd, r.block_lgd, r.ror_area,
        TRUE, v_actor, v_now
      )
      ON CONFLICT (plot_id) DO UPDATE SET
        total_ror_area = EXCLUDED.total_ror_area,
        is_active      = TRUE,
        updt_by        = v_actor,
        updt_ts        = v_now;

      -- 3b. acquisition.plot_schedule (available_area & annexure_state are GENERATED ALWAYS)
      INSERT INTO acquisition.plot_schedule (
        proposal_id, plot_no, mouza_lgd, jl_no, plot_id,
        plot_ty, plot_number, bata_no,
        state_lgd, district_lgd, block_lgd,
        total_ror_area, previously_purchased_area, to_be_acquired_area,
        acq_status, poss_status, remarks,
        entry_by, updt_by, entry_ts, updt_ts
      ) VALUES (
        v_proposal_id, v_plot_no, r.mouza_lgd, r.jl_no, v_plot_id,
        r.plot_ty, r.plot_number, r.bata_no,
        r.state_lgd, r.district_lgd, r.block_lgd,
        r.ror_area, r.prev_area, r.acq_area,
        'NOTIFIED', 'PENDING',
        'S9 Notified CBA Plot (' || CASE WHEN r.plot_ty = '1' THEN 'LR ' ELSE 'RS ' END || r.plot_number || ') — Ready for M3 Form-I Claim & M4 Share-Register Payroll',
        v_actor, v_actor, v_now, v_now
      )
      ON CONFLICT (proposal_id, plot_no) DO UPDATE SET
        plot_id                   = EXCLUDED.plot_id,
        total_ror_area            = EXCLUDED.total_ror_area,
        previously_purchased_area = EXCLUDED.previously_purchased_area,
        to_be_acquired_area       = EXCLUDED.to_be_acquired_area,
        acq_status                = EXCLUDED.acq_status,
        poss_status               = EXCLUDED.poss_status,
        updt_by                   = v_actor,
        updt_ts                   = v_now
      RETURNING schedule_id INTO v_schedule_id;

      -- 3c. acquisition.plot_schedule_land_type (Tenancy -> Rayati Land)
      INSERT INTO acquisition.plot_schedule_land_type (
        schedule_id, landt_id, sub_landt_id,
        area, area_to_acquire, area_acquired,
        entry_by, entry_ts
      ) VALUES (
        v_schedule_id, 2, 7,
        r.ror_area, r.acq_area, 0.0000,
        v_actor, now()
      )
      ON CONFLICT (schedule_id, landt_id, sub_landt_id) DO UPDATE SET
        area            = EXCLUDED.area,
        area_to_acquire = EXCLUDED.area_to_acquire,
        updt_by         = v_actor,
        updt_ts         = now();

      -- 3d. master.land_owner (PERSON requires 64-char hex pan_hash + numeric pan_last4)
      INSERT INTO master.land_owner (
        owner_id, owner_code, full_name, owner_type,
        pan_hash, pan_last4, entry_by, entry_ts
      ) VALUES (
        v_owner_id, v_owner_code, r.owner_name, 'PERSON',
        v_pan_hash, r.pan_last4, v_actor, v_now
      )
      ON CONFLICT (owner_id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        pan_hash  = EXCLUDED.pan_hash,
        pan_last4 = EXCLUDED.pan_last4,
        updt_by   = v_actor,
        updt_ts   = v_now;

      -- 3e. master.khatian (BR-32 composite khatian_id)
      INSERT INTO master.khatian (
        khatian_id, khatian_no, mouza_lgd, khatian_type, total_area,
        entry_by, entry_ts
      ) VALUES (
        v_khatian_id, r.khatian_no, r.mouza_lgd, '1', r.ror_area,
        v_actor, v_now
      )
      ON CONFLICT (khatian_id) DO UPDATE SET
        total_area = EXCLUDED.total_area,
        updt_by    = v_actor,
        updt_ts    = v_now;

      -- 3f. master.khatian_plot (plot_share_acres = acq_area <= ror_area)
      INSERT INTO master.khatian_plot (
        khatian_plot_id, khatian_id, plot_id, plot_share_acres,
        entry_by, entry_ts
      ) VALUES (
        v_kp_seed_id, v_khatian_id, v_plot_id, r.acq_area,
        v_actor, v_now
      )
      ON CONFLICT (khatian_id, plot_id) DO UPDATE SET
        plot_share_acres = EXCLUDED.plot_share_acres,
        updt_by          = v_actor,
        updt_ts          = v_now
      RETURNING khatian_plot_id INTO v_kp_id;

      -- 3g. master.khatian_share
      INSERT INTO master.khatian_share (
        share_id, khatian_id, khatian_plot_id, owner_id,
        share_acres, status, entry_by, entry_ts
      ) VALUES (
        v_share_id, v_khatian_id, v_kp_id, v_owner_id,
        r.acq_area, 'ACTIVE', v_actor, v_now
      )
      ON CONFLICT (share_id) DO UPDATE SET
        khatian_plot_id = EXCLUDED.khatian_plot_id,
        owner_id        = EXCLUDED.owner_id,
        share_acres     = EXCLUDED.share_acres,
        status          = 'ACTIVE',
        updt_by         = v_actor,
        updt_ts         = v_now;

      -- 3h. claims.share_register (Locked for M3 Citizen Form-I Claims & Listed by M4 payroll.get_eligible_shares)
      INSERT INTO claims.share_register (
        share_reg_id, proposal_id, schedule_id, acq_mode_id, plot_id,
        khatian_id, owner_id, owner_type, share_id,
        pan_hash, share_status, claim_id, register_locked_ts,
        entry_by, entry_ts, updt_by, updt_ts
      ) VALUES (
        v_share_reg_id, v_proposal_id, v_schedule_id, v_acq_mode_id, v_plot_id,
        v_khatian_id, v_owner_id, 'CITIZEN', v_share_id,
        NULL, 'UNCLAIMED', NULL, v_now,
        v_actor, v_now, v_actor, v_now
      )
      ON CONFLICT (proposal_id, share_id) DO UPDATE SET
        schedule_id        = EXCLUDED.schedule_id,
        plot_id            = EXCLUDED.plot_id,
        khatian_id         = EXCLUDED.khatian_id,
        owner_id           = EXCLUDED.owner_id,
        register_locked_ts = COALESCE(claims.share_register.register_locked_ts, EXCLUDED.register_locked_ts),
        updt_by            = v_actor,
        updt_ts            = v_now;
    END;
  END LOOP;
END $$;

COMMIT;

-- ============================================================================
-- POST-EXECUTION READ-ONLY VERIFICATION QUERIES
-- ============================================================================

-- 1) Verify Proposal & Workflow Process State
SELECT
  ap.proposal_id,
  ap.proposal_no,
  ap.proj_cd,
  ap.acq_mode_id,
  ap.overall_status,
  ap.tot_acq_area,
  ap.gazette_s9_ref,
  ap.gazette_s9_dt,
  p.flow_code,
  p.state AS process_state
FROM acquisition.acq_proposal ap
LEFT JOIN public.process p
  ON p.entity_id = ap.proposal_id::text
 AND p.entity_type = 'acq_land_schedule'
WHERE ap.proposal_id = 'c2026001-4101-4103-8000-000000000001'::uuid;

-- 2) Verify All 20 Plots (Composite LGD Plot ID, Mouza, Annexure A/C, M3 Lock)
SELECT
  ps.schedule_id,
  ps.plot_id,
  ps.plot_no,
  m.mouza_en,
  ps.mouza_lgd,
  ps.jl_no,
  ps.plot_ty,
  ps.plot_number,
  ps.total_ror_area,
  ps.previously_purchased_area,
  ps.to_be_acquired_area,
  ps.available_area,
  ps.annexure_state,
  ps.acq_status,
  ps.poss_status,
  sr.share_reg_id,
  sr.khatian_id,
  sr.share_status,
  (sr.register_locked_ts IS NOT NULL) AS is_register_locked
FROM acquisition.plot_schedule ps
JOIN master.mouza m ON m.mouza_lgd = ps.mouza_lgd
JOIN claims.share_register sr ON sr.schedule_id = ps.schedule_id
WHERE ps.proposal_id = 'c2026001-4101-4103-8000-000000000001'::uuid
ORDER BY ps.plot_no;

-- 3) Verify M4 Share-Register Payroll Readiness via Live Function
SELECT *
FROM payroll.get_eligible_shares('c2026001-4101-4103-8000-000000000001'::uuid)
ORDER BY plot_no;
