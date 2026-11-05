-- ============================================================================
-- COALRR DEMO SEED: CITIZEN PUBLIC PORTAL & M6 PAF FAMILY ROSTER / CARD
-- Identity: Ramesh Kumar Sahoo (PAF Family ID: 4101847293051640)
-- Proposal: 235d4791-928f-4cc7-a3f7-9100096013dc (Bankola Colliery, Plot 101)
-- Mobile: 9876543210 | PAN Ending: 970K
-- ============================================================================

BEGIN;

-- 1. Remove stale/unlinked placeholder citizen account for 9876543210 if present
DELETE FROM citizen.account
WHERE mobile_number_enc IS NOT NULL
  AND pan_hash != 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef'
  AND id = 'a182021c-b7be-4e05-942f-d2bcb8661112';

-- 2. Upsert citizen.account for Ramesh Kumar Sahoo
-- Ciphertexts generated using AES-256-GCM via IdentityCryptoService
INSERT INTO citizen.account (
  id,
  owner_id,
  pan_hash,
  full_name,
  kyc_status,
  status,
  pan_number_enc,
  mobile_number_enc,
  date_of_birth,
  father_husband_name,
  gender,
  consent_file_id,
  entry_ts,
  updt_ts,
  updt_by
) VALUES (
  'b1010005-0000-4000-8000-000000000001'::uuid,
  'b1010001-0000-4000-8000-000000000001'::uuid,
  'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef',
  'Ramesh Kumar Sahoo',
  'VERIFIED',
  'ACTIVE',
  'L04waXB5MzZEb1EvbTVCWmlIWDBZUT09OlVjMDJxd1N3UmMyOStiN0YybGprZXc9PTo5UHNIeEowT1Z5RzNOZz09',
  'TnZPYXpkQkhOemlTMWVJT0hIdk90dz09OmVpMTROaTNuU3VJMlFhV05WbUI2c0E9PTpqbU8ycFByVEpIaGN5Zz09',
  '1975-06-15',
  'Late Dinabandhu Sahoo',
  'MALE',
  'DOC-CONSENT-001',
  EXTRACT(EPOCH FROM NOW())::bigint,
  EXTRACT(EPOCH FROM NOW())::bigint,
  'seed_citizen_portal'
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

-- 3. Upsert citizen.consent (DPDP Act 2023 compliance record)
INSERT INTO citizen.consent (
  id,
  citizen_id,
  purpose,
  consent_text,
  ip_address,
  granted_at
) VALUES (
  'b1010006-0000-4000-8000-000000000001'::uuid,
  'b1010005-0000-4000-8000-000000000001'::uuid,
  'DPDP_ACT_2023_v2023.1',
  'I confirm that the provided name, PAN, DOB and mobile details are accurate and belong to me as per official records (DPDP Act 2023 v2023.1).',
  '127.0.0.1',
  NOW()
) ON CONFLICT (id) DO UPDATE
  SET consent_text = EXCLUDED.consent_text,
      granted_at = EXCLUDED.granted_at;

-- 4. Upsert citizen.session (pre-authenticated token for instant login testing)
INSERT INTO citizen.session (
  id,
  citizen_id,
  token,
  expires_at,
  ip_address,
  entry_ts
) VALUES (
  'b1010007-0000-4000-8000-000000000001'::uuid,
  'b1010005-0000-4000-8000-000000000001'::uuid,
  'demo-citizen-session-ramesh-sahoo-9876543210',
  NOW() + INTERVAL '30 days',
  '127.0.0.1',
  NOW()
) ON CONFLICT (id) DO UPDATE
  SET token = EXCLUDED.token,
      expires_at = EXCLUDED.expires_at,
      entry_ts = EXCLUDED.entry_ts;

-- 5. Link claims.form_i_claim to this citizen account
UPDATE claims.form_i_claim
SET citizen_id = 'b1010005-0000-4000-8000-000000000001'::uuid
WHERE id = 'CLM-2026-4101-0001'
   OR owner_id = 'b1010001-0000-4000-8000-000000000001'::uuid
   OR citizen_id_hash = 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef';

-- 6. Update citizen.get_capabilities SQL function to load M6 PAF Family Roster, Assets & Digital Card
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
    'nominee_pools', '[]'::json,
    'already_employed', (
      v_owner_id IS NOT NULL AND EXISTS(
        SELECT 1 FROM disbursement.entitlement_ledger el
        WHERE el.owner_id = v_owner_id AND el.delta_type = 'JOB_CONSUMED'
      )
    )
  ) INTO v_result;

  RETURN v_result;
END; $$;

COMMIT;

