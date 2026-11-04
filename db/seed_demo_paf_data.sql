-- ============================================================================
-- SEED: Demo PAF (Project Affected Family) Census Data
-- ============================================================================
-- Target Project : ECL/4101/4103/0001 (Bankola CoalMine OCP Phase-I)
-- Target Proposal: 235d4791-928f-4cc7-a3f7-9100096013dc
-- Area Code      : 4101 (Bankola Area)
-- Colliery Code  : 4103
--
-- Features:
-- 1. Strictly reuses existing project and proposal rows (zero duplicates).
-- 2. Seeds 5 realistic, statutory-compliant demo PAF families:
--    - Family 1: Ramesh Kumar Sahoo (LANDOWNER)
--    - Family 2: Sita Devi Mohanty (SHARECROPPER, BPL, Female-Headed)
--    - Family 3: Bhagirathi Behera (TENANT, SC, Disabled Member)
--    - Family 4: Anjali Pradhan (AGRILABOUR, ST, Female-Headed)
--    - Family 5: Manoj Kumar Hansda (ARTISAN, ST)
-- 3. Canonical 16-digit Verhoeff-validated PAF IDs (DEC-11, BR-36) with area prefix 4101.
-- 4. PII-compliant HMAC-SHA256 hashed PAN/Aadhaar matching application auth pepper.
-- 5. Complete census roll: family members, socio-economic assets, and CR-80 digital cards.
-- 6. Canonical workflow spine registration in public.process (flow PAF_FAMILY_CENSUS).
-- 7. 100% idempotent: safely re-runnable with atomic cleanup of demo IDs.
--
-- RUN:
--   psql -U postgres -d <database> -f db/seed_demo_paf_data.sql
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- Step 1: Pre-flight Verification & Master Alignment
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_proposal_exists BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM acquisition.acq_proposal
        WHERE proposal_id = '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid
    ) INTO v_proposal_exists;

    IF NOT v_proposal_exists THEN
        RAISE EXCEPTION 'Target proposal 235d4791-928f-4cc7-a3f7-9100096013dc does not exist in acquisition.acq_proposal. Please ensure the proposal is present before seeding.';
    END IF;

    RAISE NOTICE 'Pre-flight OK: Found target proposal 235d4791-928f-4cc7-a3f7-9100096013dc.';
END
$$;

-- Ensure master.project supports both numeric PK ('19410141030001') and statutory code ('ECL/4101/4103/0001')
-- Satisfies any potential foreign key constraint on master.project(proj_cd) without altering existing rows.
INSERT INTO master.project (
    proj_cd,
    ecl_proj_cd,
    proj_nm,
    tenant_id,
    is_active,
    status,
    entry_by,
    entry_ts
) VALUES (
    'ECL/4101/4103/0001',
    'ECL/4101/4103/0001',
    'Bankola CoalMine OCP Phase-I',
    'ecl',
    true,
    1,
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
) ON CONFLICT (proj_cd) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Step 2: Idempotent Cleanup of Demo Records (Children before Parents)
-- ----------------------------------------------------------------------------
DELETE FROM paf.paf_card
WHERE paf_id IN (
    '4101847293051640',
    '4101928374152635',
    '4101562918374028',
    '4101738291045622',
    '4101649281735047'
);

DELETE FROM paf.paf_asset
WHERE paf_id IN (
    '4101847293051640',
    '4101928374152635',
    '4101562918374028',
    '4101738291045622',
    '4101649281735047'
);

DELETE FROM paf.paf_family_member
WHERE paf_id IN (
    '4101847293051640',
    '4101928374152635',
    '4101562918374028',
    '4101738291045622',
    '4101649281735047'
);

DELETE FROM public.process
WHERE entity_type = 'paf_family'
  AND entity_id IN (
    '4101847293051640',
    '4101928374152635',
    '4101562918374028',
    '4101738291045622',
    '4101649281735047'
);

DELETE FROM paf.paf_family
WHERE paf_id IN (
    '4101847293051640',
    '4101928374152635',
    '4101562918374028',
    '4101738291045622',
    '4101649281735047'
);

-- ----------------------------------------------------------------------------
-- Step 3: Insert 5 Demo PAF Families
-- ----------------------------------------------------------------------------
INSERT INTO paf.paf_family (
    paf_id,
    proposal_id,
    proj_cd,
    family_head_name,
    pan_hash,
    pan_last4,
    pan_verified,
    pan_verified_by,
    pan_verified_ts,
    aadhaar_hash,
    aadhaar_last4,
    category,
    category_description,
    dependency_years,
    sc_st_obc,
    is_bpl,
    is_female_headed,
    has_disabled_member,
    income_source,
    occupation,
    socioeconomic,
    census_state,
    source,
    entry_by,
    entry_ts
) VALUES
-- 1. Ramesh Kumar Sahoo (Landowner)
(
    '4101847293051640',
    '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid,
    'ECL/4101/4103/0001',
    'Ramesh Kumar Sahoo',
    'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef',
    '970K',
    true,
    'officer_land_4101',
    EXTRACT(EPOCH FROM NOW())::bigint,
    '03b38feafd9b3848da921412fb1b721696a03fb24034b6b76f9713b0678dccc6',
    '5544',
    'LANDOWNER',
    NULL,
    NULL,
    'GENERAL',
    false,
    false,
    false,
    'Agriculture & Commerce',
    'Cultivator & Shop Owner',
    '{"annual_income": 240000, "house_type": "PACCA", "land_holding_acres": 2.45, "ration_card_type": "APL"}'::jsonb,
    'LOCKED',
    'FIELD_SURVEY',
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- 2. Sita Devi Mohanty (Sharecropper, BPL, Female-Headed)
(
    '4101928374152635',
    '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid,
    'ECL/4101/4103/0001',
    'Sita Devi Mohanty',
    '1a3e021c65a4e1f30457c5354b3f71aabfaf2d6cef39273bf72e9bc903621276',
    '234F',
    true,
    'officer_land_4101',
    EXTRACT(EPOCH FROM NOW())::bigint,
    '7f4e6fe331bb209d3aeb12ab59b5586236b9e5c703acc588f63ff6abc2ba1cff',
    '4433',
    'SHARECROPPER',
    NULL,
    6,
    'OBC',
    true,
    true,
    false,
    'Sharecropping & Poultry',
    'Sharecropper',
    '{"annual_income": 72000, "house_type": "KUTCHA", "land_holding_acres": 0, "ration_card_type": "BPL"}'::jsonb,
    'VERIFICATION',
    'FIELD_SURVEY',
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- 3. Bhagirathi Behera (Tenant, SC, Disabled Member)
(
    '4101562918374028',
    '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid,
    'ECL/4101/4103/0001',
    'Bhagirathi Behera',
    'ddf269726ab8ce744cd74e1a2c482dabdc76d42d2d0d2414a486d76decc63360',
    '678G',
    true,
    'officer_land_4101',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'b7abee43e31d2ebc175153f86dfcd99b579691dc51801f2776dd5516a9da09a2',
    '3322',
    'TENANT',
    NULL,
    5,
    'SC',
    true,
    false,
    true,
    'Tenant Farming',
    'Tenant Farmer',
    '{"annual_income": 65000, "house_type": "KUTCHA", "land_holding_acres": 0, "ration_card_type": "AAY"}'::jsonb,
    'FIELDSURVEY',
    'FIELD_SURVEY',
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- 4. Anjali Pradhan (Agrilabour, ST, Female-Headed)
(
    '4101738291045622',
    '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid,
    'ECL/4101/4103/0001',
    'Anjali Pradhan',
    '5dcbb6e25e14467448f2da5a4253361cc86f47deb385305d6028c21d0b40f1b1',
    '321P',
    true,
    'officer_land_4101',
    EXTRACT(EPOCH FROM NOW())::bigint,
    '19c1e61ec36eb69cbcce7dbab7838ac87122b0a51a422f3a8cb19f0deccbe08e',
    '2211',
    'AGRILABOUR',
    NULL,
    4,
    'ST',
    true,
    true,
    false,
    'Agricultural Daily Labour',
    'Farm Labourer',
    '{"annual_income": 48000, "house_type": "KUTCHA", "land_holding_acres": 0, "ration_card_type": "BPL"}'::jsonb,
    'INTAKE',
    'FIELD_SURVEY',
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- 5. Manoj Kumar Hansda (Artisan, ST)
(
    '4101649281735047',
    '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid,
    'ECL/4101/4103/0001',
    'Manoj Kumar Hansda',
    '76b383464b659894ff6b1d4e82eeb2e15a964fcbca231076c439052070d2ae13',
    '876Q',
    true,
    'officer_land_4101',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'b30f9ee29af0997fe84a262a0aede0b4fd73ca3fc4a93855631a92f1ac0f8abc',
    '1100',
    'ARTISAN',
    NULL,
    7,
    'ST',
    false,
    false,
    false,
    'Blacksmith & Traditional Metalcraft',
    'Blacksmith',
    '{"annual_income": 110000, "house_type": "SEMI_PACCA", "land_holding_acres": 0.15, "ration_card_type": "APL"}'::jsonb,
    'LOCKED',
    'FIELD_SURVEY',
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
);

-- ----------------------------------------------------------------------------
-- Step 4: Insert Family Members
-- ----------------------------------------------------------------------------
INSERT INTO paf.paf_family_member (
    member_id,
    paf_id,
    member_name,
    relation,
    age,
    gender,
    aadhaar_hash,
    aadhaar_last4,
    pan_hash,
    pan_last4,
    is_dependent,
    entry_by,
    entry_ts
) VALUES
-- Family 1 Members (Ramesh Sahoo)
('MEM/4101847293051640/01', '4101847293051640', 'Savitri Sahoo', 'SPOUSE', 48, 'F', NULL, '5501', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('MEM/4101847293051640/02', '4101847293051640', 'Rajesh Sahoo', 'SON', 26, 'M', NULL, '5502', NULL, '1122', true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('MEM/4101847293051640/03', '4101847293051640', 'Priya Sahoo', 'DAUGHTER', 22, 'F', NULL, '5503', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 2 Members (Sita Devi Mohanty)
('MEM/4101928374152635/01', '4101928374152635', 'Bikas Mohanty', 'SON', 24, 'M', NULL, '4401', NULL, '3344', true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('MEM/4101928374152635/02', '4101928374152635', 'Mamani Mohanty', 'DAUGHTER', 19, 'F', NULL, '4402', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 3 Members (Bhagirathi Behera)
('MEM/4101562918374028/01', '4101562918374028', 'Malati Behera', 'SPOUSE', 45, 'F', NULL, '3301', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('MEM/4101562918374028/02', '4101562918374028', 'Subhas Behera', 'SON', 21, 'M', NULL, '3302', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 4 Members (Anjali Pradhan)
('MEM/4101738291045622/01', '4101738291045622', 'Mangal Pradhan', 'SIBLING', 32, 'M', NULL, '2201', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 5 Members (Manoj Hansda)
('MEM/4101649281735047/01', '4101649281735047', 'Sunita Hansda', 'SPOUSE', 38, 'F', NULL, '1101', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('MEM/4101649281735047/02', '4101649281735047', 'Karan Hansda', 'SON', 18, 'M', NULL, '1102', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('MEM/4101649281735047/03', '4101649281735047', 'Anita Hansda', 'DAUGHTER', 15, 'F', NULL, '1103', NULL, NULL, true, 'system', EXTRACT(EPOCH FROM NOW())::bigint);

-- ----------------------------------------------------------------------------
-- Step 5: Insert Socio-Economic Assets
-- ----------------------------------------------------------------------------
INSERT INTO paf.paf_asset (
    asset_id,
    paf_id,
    asset_class,
    asset_type,
    species,
    mouza_lgd,
    plot_no,
    geometry,
    description,
    quantity,
    unit,
    dimensions,
    freeze_status,
    asset_state,
    entry_by,
    entry_ts
) VALUES
-- Family 1 Assets (Ramesh Sahoo)
('AST/4101847293051640/01', '4101847293051640', 'STRUCTURE', 'DWELLING_PACCA', NULL, 320145, '104/A', '{"type": "Point", "coordinates": [86.8512, 23.7634]}'::jsonb, 'Single-storey brick masonry dwelling with RCC roof', 1200.00, 'SQFT', '{"length_ft": 40, "width_ft": 30, "height_ft": 10}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('AST/4101847293051640/02', '4101847293051640', 'TREE', 'FRUIT_TREE', 'Amrapali Mango', 320145, '104/A', '{"type": "Point", "coordinates": [86.8514, 23.7635]}'::jsonb, 'Mature fruit-bearing mango trees (girth 45-60cm)', 12.00, 'COUNT', '{"girth_cm": 52, "canopy_dia_m": 6.5}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('AST/4101847293051640/03', '4101847293051640', 'WATER_SOURCE', 'TUBEWELL', NULL, 320145, '104/A', '{"type": "Point", "coordinates": [86.8511, 23.7632]}'::jsonb, 'Deep submersible tubewell with iron removal chamber', 1.00, 'EACH', '{"depth_ft": 180, "casing_dia_in": 6}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 2 Assets (Sita Devi Mohanty)
('AST/4101928374152635/01', '4101928374152635', 'STRUCTURE', 'DWELLING_KUTCHA', NULL, 320145, '112/B', '{"type": "Point", "coordinates": [86.8525, 23.7621]}'::jsonb, 'Mud-walled dwelling with tiled roof and verandah', 650.00, 'SQFT', '{"length_ft": 26, "width_ft": 25, "height_ft": 8}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('AST/4101928374152635/02', '4101928374152635', 'CROP', 'STANDING_CROP', 'Swarna Paddy', 320145, '112/B', '{"type": "Point", "coordinates": [86.8528, 23.7624]}'::jsonb, 'Kharif paddy crop approaching ripening stage', 2.50, 'BIGHA', '{"crop_stage": "HEADING", "expected_yield_qtl": 45}'::jsonb, 'EXEMPT', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 3 Assets (Bhagirathi Behera)
('AST/4101562918374028/01', '4101562918374028', 'STRUCTURE', 'CATTLE_SHED', NULL, 320145, '118', '{"type": "Point", "coordinates": [86.8533, 23.7610]}'::jsonb, 'Thatched cattle shed with bamboo frame and earthen floor', 250.00, 'SQFT', '{"length_ft": 25, "width_ft": 10, "capacity_animals": 4}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('AST/4101562918374028/02', '4101562918374028', 'WATER_SOURCE', 'WELL', NULL, 320145, '118', '{"type": "Point", "coordinates": [86.8536, 23.7612]}'::jsonb, 'Concrete-lined open masonry dug well with manual pulley', 1.00, 'EACH', '{"dia_ft": 8, "depth_ft": 35}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 4 Assets (Anjali Pradhan)
('AST/4101738291045622/01', '4101738291045622', 'STRUCTURE', 'BOUNDARY_WALL', NULL, 320145, '125', '{"type": "Point", "coordinates": [86.8540, 23.7602]}'::jsonb, 'Brick boundary enclosure wall along road boundary', 80.00, 'SQFT', '{"length_ft": 40, "height_ft": 2}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('AST/4101738291045622/02', '4101738291045622', 'TREE', 'TIMBER_TREE', 'Sal (Shorea robusta)', 320145, '125', '{"type": "Point", "coordinates": [86.8542, 23.7605]}'::jsonb, 'Young timber trees along plot periphery', 8.00, 'COUNT', '{"girth_cm": 38, "approx_height_m": 7}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),

-- Family 5 Assets (Manoj Hansda)
('AST/4101649281735047/01', '4101649281735047', 'STRUCTURE', 'OTHER', NULL, 320145, '132', '{"type": "Point", "coordinates": [86.8550, 23.7595]}'::jsonb, 'Artisan blacksmith workshop with furnace chimney & storage shed', 400.00, 'SQFT', '{"length_ft": 20, "width_ft": 20, "structure": "GI_SHEET"}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint),
('AST/4101649281735047/02', '4101649281735047', 'TREE', 'FRUIT_TREE', 'Allahabad Safeda Guava', 320145, '132', '{"type": "Point", "coordinates": [86.8553, 23.7598]}'::jsonb, 'Productive fruit trees in homestead garden', 5.00, 'COUNT', '{"girth_cm": 32, "annual_yield_kg": 75}'::jsonb, 'MATCH', 'ACTIVE', 'system', EXTRACT(EPOCH FROM NOW())::bigint);

-- ----------------------------------------------------------------------------
-- Step 6: Insert CR-80 Digital Cards (Statutory Identification Cards)
-- ----------------------------------------------------------------------------
INSERT INTO paf.paf_card (
    card_id,
    paf_id,
    card_no,
    card_type,
    card_status,
    issued_ts,
    issued_by,
    card_data,
    qr_code_data,
    entry_by,
    entry_ts
) VALUES
-- Card 1 (Ramesh Sahoo)
(
    'd1000001-4101-4000-8000-000000000001'::uuid,
    '4101847293051640',
    'PAF-CARD-ECL-4101-4103-0001-4101847293051640-F-A101',
    'ORIGINAL',
    'ACTIVE',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'system',
    jsonb_build_object(
        'version', 'FULL',
        'paf_id', '4101847293051640',
        'proposal_id', '235d4791-928f-4cc7-a3f7-9100096013dc',
        'proj_cd', 'ECL/4101/4103/0001',
        'family_head_name', 'Ramesh Kumar Sahoo',
        'pan_masked', '••••970K',
        'category', 'LANDOWNER',
        'verified_family_members_count', 3,
        'asset_summaries', jsonb_build_object('total_assets', 3, 'by_class', jsonb_build_object('STRUCTURE', 1, 'TREE', 1, 'WATER_SOURCE', 1)),
        'issuance_date', TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'digital_signature_hash', encode(sha256('4101847293051640:Ramesh Kumar Sahoo:970K:LANDOWNER:ECL/4101/4103/0001'::bytea), 'hex')
    ),
    jsonb_build_object(
        'paf_id', '4101847293051640',
        'card_no', 'PAF-CARD-ECL-4101-4103-0001-4101847293051640-F-A101',
        'head', 'Ramesh Kumar Sahoo',
        'pan_last4', '970K',
        'category', 'LANDOWNER',
        'proj_cd', 'ECL/4101/4103/0001',
        'verified', true
    )::text,
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- Card 2 (Sita Devi Mohanty)
(
    'd1000001-4101-4000-8000-000000000002'::uuid,
    '4101928374152635',
    'PAF-CARD-ECL-4101-4103-0001-4101928374152635-F-B202',
    'ORIGINAL',
    'ACTIVE',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'system',
    jsonb_build_object(
        'version', 'IDENTITY',
        'paf_id', '4101928374152635',
        'proposal_id', '235d4791-928f-4cc7-a3f7-9100096013dc',
        'proj_cd', 'ECL/4101/4103/0001',
        'family_head_name', 'Sita Devi Mohanty',
        'pan_masked', '••••234F',
        'category', 'SHARECROPPER',
        'verified_family_members_count', 2,
        'asset_summaries', jsonb_build_object('total_assets', 2, 'by_class', jsonb_build_object('STRUCTURE', 1, 'CROP', 1)),
        'issuance_date', TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'digital_signature_hash', encode(sha256('4101928374152635:Sita Devi Mohanty:234F:SHARECROPPER:ECL/4101/4103/0001'::bytea), 'hex')
    ),
    jsonb_build_object(
        'paf_id', '4101928374152635',
        'card_no', 'PAF-CARD-ECL-4101-4103-0001-4101928374152635-F-B202',
        'head', 'Sita Devi Mohanty',
        'pan_last4', '234F',
        'category', 'SHARECROPPER',
        'proj_cd', 'ECL/4101/4103/0001',
        'verified', true
    )::text,
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- Card 3 (Bhagirathi Behera)
(
    'd1000001-4101-4000-8000-000000000003'::uuid,
    '4101562918374028',
    'PAF-CARD-ECL-4101-4103-0001-4101562918374028-F-C303',
    'ORIGINAL',
    'ACTIVE',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'system',
    jsonb_build_object(
        'version', 'IDENTITY',
        'paf_id', '4101562918374028',
        'proposal_id', '235d4791-928f-4cc7-a3f7-9100096013dc',
        'proj_cd', 'ECL/4101/4103/0001',
        'family_head_name', 'Bhagirathi Behera',
        'pan_masked', '••••678G',
        'category', 'TENANT',
        'verified_family_members_count', 2,
        'asset_summaries', jsonb_build_object('total_assets', 2, 'by_class', jsonb_build_object('STRUCTURE', 1, 'WATER_SOURCE', 1)),
        'issuance_date', TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'digital_signature_hash', encode(sha256('4101562918374028:Bhagirathi Behera:678G:TENANT:ECL/4101/4103/0001'::bytea), 'hex')
    ),
    jsonb_build_object(
        'paf_id', '4101562918374028',
        'card_no', 'PAF-CARD-ECL-4101-4103-0001-4101562918374028-F-C303',
        'head', 'Bhagirathi Behera',
        'pan_last4', '678G',
        'category', 'TENANT',
        'proj_cd', 'ECL/4101/4103/0001',
        'verified', true
    )::text,
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- Card 4 (Anjali Pradhan)
(
    'd1000001-4101-4000-8000-000000000004'::uuid,
    '4101738291045622',
    'PAF-CARD-ECL-4101-4103-0001-4101738291045622-F-D404',
    'ORIGINAL',
    'ACTIVE',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'system',
    jsonb_build_object(
        'version', 'IDENTITY',
        'paf_id', '4101738291045622',
        'proposal_id', '235d4791-928f-4cc7-a3f7-9100096013dc',
        'proj_cd', 'ECL/4101/4103/0001',
        'family_head_name', 'Anjali Pradhan',
        'pan_masked', '••••321P',
        'category', 'AGRILABOUR',
        'verified_family_members_count', 1,
        'asset_summaries', jsonb_build_object('total_assets', 2, 'by_class', jsonb_build_object('STRUCTURE', 1, 'TREE', 1)),
        'issuance_date', TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'digital_signature_hash', encode(sha256('4101738291045622:Anjali Pradhan:321P:AGRILABOUR:ECL/4101/4103/0001'::bytea), 'hex')
    ),
    jsonb_build_object(
        'paf_id', '4101738291045622',
        'card_no', 'PAF-CARD-ECL-4101-4103-0001-4101738291045622-F-D404',
        'head', 'Anjali Pradhan',
        'pan_last4', '321P',
        'category', 'AGRILABOUR',
        'proj_cd', 'ECL/4101/4103/0001',
        'verified', true
    )::text,
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
),
-- Card 5 (Manoj Hansda)
(
    'd1000001-4101-4000-8000-000000000005'::uuid,
    '4101649281735047',
    'PAF-CARD-ECL-4101-4103-0001-4101649281735047-F-E505',
    'ORIGINAL',
    'ACTIVE',
    EXTRACT(EPOCH FROM NOW())::bigint,
    'system',
    jsonb_build_object(
        'version', 'FULL',
        'paf_id', '4101649281735047',
        'proposal_id', '235d4791-928f-4cc7-a3f7-9100096013dc',
        'proj_cd', 'ECL/4101/4103/0001',
        'family_head_name', 'Manoj Kumar Hansda',
        'pan_masked', '••••876Q',
        'category', 'ARTISAN',
        'verified_family_members_count', 3,
        'asset_summaries', jsonb_build_object('total_assets', 2, 'by_class', jsonb_build_object('STRUCTURE', 1, 'TREE', 1)),
        'issuance_date', TO_CHAR(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'digital_signature_hash', encode(sha256('4101649281735047:Manoj Kumar Hansda:876Q:ARTISAN:ECL/4101/4103/0001'::bytea), 'hex')
    ),
    jsonb_build_object(
        'paf_id', '4101649281735047',
        'card_no', 'PAF-CARD-ECL-4101-4103-0001-4101649281735047-F-E505',
        'head', 'Manoj Kumar Hansda',
        'pan_last4', '876Q',
        'category', 'ARTISAN',
        'proj_cd', 'ECL/4101/4103/0001',
        'verified', true
    )::text,
    'system',
    EXTRACT(EPOCH FROM NOW())::bigint
);

-- ----------------------------------------------------------------------------
-- Step 7: Workflow Spine State Synchronization (M72 / M80 Compliance)
-- ----------------------------------------------------------------------------
INSERT INTO public.process (
    id,
    entity_type,
    entity_id,
    flow_code,
    state,
    state_entered_at,
    created_at
) VALUES
(gen_random_uuid(), 'paf_family', '4101847293051640', 'PAF_FAMILY_CENSUS', 'PAF_LOCKED', NOW(), NOW()),
(gen_random_uuid(), 'paf_family', '4101928374152635', 'PAF_FAMILY_CENSUS', 'PAF_VERIFICATION', NOW(), NOW()),
(gen_random_uuid(), 'paf_family', '4101562918374028', 'PAF_FAMILY_CENSUS', 'PAF_FIELDSURVEY', NOW(), NOW()),
(gen_random_uuid(), 'paf_family', '4101738291045622', 'PAF_FAMILY_CENSUS', 'PAF_INTAKE', NOW(), NOW()),
(gen_random_uuid(), 'paf_family', '4101649281735047', 'PAF_FAMILY_CENSUS', 'PAF_LOCKED', NOW(), NOW())
ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE
SET state = EXCLUDED.state,
    state_entered_at = EXCLUDED.state_entered_at;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERIES (Run to inspect seeded records):
-- ============================================================================
-- 1. Count families and verify proposal linking:
--    SELECT paf_id, proposal_id, proj_cd, family_head_name, pan_last4, category, census_state
--    FROM paf.paf_family
--    WHERE proposal_id = '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid;
--
-- 2. Count family members per PAF:
--    SELECT paf_id, COUNT(*) as member_count
--    FROM paf.paf_family_member
--    GROUP BY paf_id ORDER BY paf_id;
--
-- 3. Count assets per PAF:
--    SELECT paf_id, COUNT(*) as asset_count
--    FROM paf.paf_asset
--    GROUP BY paf_id ORDER BY paf_id;
--
-- 4. Verify Active Digital Cards:
--    SELECT card_id, paf_id, card_no, card_type, card_status, issued_by
--    FROM paf.paf_card
--    WHERE card_status = 'ACTIVE';
-- ============================================================================

