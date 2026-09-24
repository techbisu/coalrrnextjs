-- ============================================================
-- M16_paf.sql  — PAF Census Register (idempotent)
-- Apply manually; then run: npx prisma db pull && npx prisma generate
-- ============================================================

BEGIN;

-- ============================================================
-- 0. SCHEMA
-- ============================================================
CREATE SCHEMA IF NOT EXISTS paf;

-- ============================================================
-- 1. MASTER LOOKUPS
-- ============================================================

CREATE TABLE IF NOT EXISTS master.asset_type (
  asset_type_id  TEXT PRIMARY KEY,
  asset_class    TEXT NOT NULL,       -- STRUCTURE|TREE|CROP|WATER_SOURCE
  asset_type     TEXT NOT NULL,
  label_en       TEXT NOT NULL,
  label_local    TEXT,
  default_unit   TEXT NOT NULL,       -- EACH|COUNT|ACRE|BIGHA|SQFT
  is_other       BOOLEAN NOT NULL DEFAULT FALSE,
  is_active      BOOLEAN DEFAULT TRUE,
  entry_by       VARCHAR(64),
  entry_ts       BIGINT
);



-- Seed asset types (idempotent)
INSERT INTO master.asset_type (asset_type_id, asset_class, asset_type, label_en, default_unit, is_other, entry_by, entry_ts) VALUES
  ('AT_DWL_P',  'STRUCTURE',    'DWELLING_PACCA',    'Dwelling (Pucca)', 'EACH', false, 'system', 0),
  ('AT_DWL_K',  'STRUCTURE',    'DWELLING_KUTCHA',   'Dwelling (Kachha)', 'EACH', false, 'system', 0),
  ('AT_CSHED',  'STRUCTURE',    'CATTLE_SHED',       'Cattle Shed', 'EACH', false, 'system', 0),
  ('AT_WALL',   'STRUCTURE',    'BOUNDARY_WALL',     'Boundary Wall', 'EACH', false, 'system', 0),
  ('AT_WELL',   'WATER_SOURCE', 'WELL',              'Well', 'EACH', false, 'system', 0),
  ('AT_TW',     'WATER_SOURCE', 'TUBEWELL',          'Tubewell', 'EACH', false, 'system', 0),
  ('AT_POND',   'WATER_SOURCE', 'POND',              'Pond', 'EACH', false, 'system', 0),
  ('AT_TREE_F', 'TREE',         'FRUIT_TREE',        'Fruit-bearing Trees', 'COUNT', false, 'system', 0),
  ('AT_TREE_T', 'TREE',         'TIMBER_TREE',       'Timber Trees', 'COUNT', false, 'system', 0),
  ('AT_TREE_S', 'TREE',         'SHADE_TREE',        'Shade / Other Trees', 'COUNT', false, 'system', 0),
  ('AT_CROP_S', 'CROP',         'STANDING_CROP',     'Standing Crop', 'BIGHA', false, 'system', 0),
  ('AT_CROP_O', 'CROP',         'ORCHARD_CROP',      'Orchard / Intercrop', 'BIGHA', false, 'system', 0),
  ('AT_OTH_STR','STRUCTURE',    'OTHER',             'Other Structure', 'EACH', true, 'system', 0),
  ('AT_OTH_TR', 'TREE',         'OTHER',             'Other Trees', 'COUNT', true, 'system', 0),
  ('AT_OTH_CP', 'CROP',         'OTHER',             'Other Crop', 'BIGHA', true, 'system', 0),
  ('AT_OTH_WS', 'WATER_SOURCE', 'OTHER',             'Other Water Source', 'EACH', true, 'system', 0)
ON CONFLICT (asset_type_id) DO NOTHING;

-- ============================================================
-- 2. PAF FAMILY (aggregate root)
-- ============================================================

CREATE TABLE IF NOT EXISTS paf.paf_family (
  paf_id             TEXT PRIMARY KEY,                    -- 'PAF/<PROJ_CD>/<seq 0001>'
  proposal_id        UUID NOT NULL,
  proj_cd            VARCHAR(30) NOT NULL,
  family_head_name   TEXT NOT NULL,
  -- PAN (mandatory primary identifier — PII-minimised)
  pan_hash           CHAR(64) NOT NULL,                  -- HMAC-SHA256(normalised PAN, pepper)
  pan_last4          VARCHAR(4) NOT NULL,
  pan_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  pan_verified_by    VARCHAR(64),
  pan_verified_ts    BIGINT,
  -- Aadhaar (optional secondary)
  aadhaar_hash       CHAR(64),
  aadhaar_last4      VARCHAR(4),
  -- Category & demographics
  category           TEXT NOT NULL,  -- LANDOWNER|SHARECROPPER|TENANT|AGRILABOUR|ARTISAN|TRADER|LANDLESS_TRIBAL|OTHER
  category_description TEXT,         -- required when category='OTHER'
  dependency_years   INT,
  sc_st_obc          TEXT,
  is_bpl             BOOLEAN DEFAULT FALSE,
  is_female_headed   BOOLEAN DEFAULT FALSE,
  has_disabled_member BOOLEAN DEFAULT FALSE,
  income_source      TEXT,
  occupation         TEXT,
  socioeconomic      JSONB DEFAULT '{}',                  -- CL-3 questionnaire answers
  -- State machine
  census_state       TEXT NOT NULL DEFAULT 'INTAKE',      -- INTAKE|FIELDSURVEY|VERIFICATION|LOCKED
  source             TEXT NOT NULL DEFAULT 'FIELD_APP',
  client_ts          BIGINT,
  sync_id            UUID,
  superseded_by      TEXT REFERENCES paf.paf_family(paf_id),
  -- Audit
  entry_by           VARCHAR(64) NOT NULL,
  entry_ts           BIGINT NOT NULL,
  updt_by            VARCHAR(64),
  updt_ts            BIGINT,
  CONSTRAINT chk_paf_dep CHECK (
    category = 'LANDOWNER'
    OR (dependency_years IS NOT NULL AND dependency_years >= 3)
  )
);

CREATE INDEX IF NOT EXISTS idx_paf_proposal
  ON paf.paf_family(proposal_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_paf_pan_per_proposal
  ON paf.paf_family(proposal_id, pan_hash)
  WHERE superseded_by IS NULL;

-- ============================================================
-- 3. PAF ID SEQUENCE (concurrency-safe allocation)
-- ============================================================

CREATE TABLE IF NOT EXISTS paf.paf_id_sequence (
  proposal_id UUID PRIMARY KEY,
  last_seq    INT NOT NULL DEFAULT 0
);

-- ============================================================
-- 4. FAMILY MEMBERS
-- ============================================================

CREATE TABLE IF NOT EXISTS paf.paf_family_member (
  member_id      TEXT PRIMARY KEY,
  paf_id         TEXT NOT NULL REFERENCES paf.paf_family(paf_id) ON DELETE CASCADE,
  member_name    TEXT NOT NULL,
  relation       TEXT NOT NULL,      -- SPOUSE|SON|DAUGHTER|FATHER|MOTHER|SIBLING|OTHER
  age            INT,
  gender         CHAR(1),            -- M|F|O
  aadhaar_hash   CHAR(64),
  aadhaar_last4  VARCHAR(4),
  pan_hash       CHAR(64),           -- adults only, optional
  pan_last4      VARCHAR(4),
  is_dependent   BOOLEAN DEFAULT TRUE,
  entry_by       VARCHAR(64) NOT NULL,
  entry_ts       BIGINT NOT NULL,
  CONSTRAINT uq_paf_member UNIQUE (paf_id, member_name, relation)
);

CREATE INDEX IF NOT EXISTS idx_paf_member_family ON paf.paf_family_member(paf_id);

-- ============================================================
-- 5. ASSETS
-- ============================================================

CREATE TABLE IF NOT EXISTS paf.paf_asset (
  asset_id       TEXT PRIMARY KEY,   -- 'AST/<paf_id>/<seq>'
  paf_id         TEXT NOT NULL REFERENCES paf.paf_family(paf_id) ON DELETE CASCADE,
  asset_class    TEXT NOT NULL,      -- STRUCTURE|TREE|CROP|WATER_SOURCE
  asset_type     TEXT NOT NULL,      -- from master.asset_type.asset_type
  species        TEXT,               -- for TREE class
  schedule_id    BIGINT,             -- FK acquisition.plot_schedule.schedule_id (nullable)
  mouza_lgd      BIGINT,
  plot_no        TEXT,
  geometry       JSONB,              -- GeoJSON point (structures) or area
  description    TEXT,               -- Optional description (required when asset_type='OTHER')

  quantity       NUMERIC(12,2) NOT NULL,
  unit           TEXT NOT NULL,      -- EACH|COUNT|ACRE|BIGHA|SQFT
  dimensions     JSONB,
  freeze_status  TEXT NOT NULL DEFAULT 'PENDING',   -- PENDING|MATCH|FLAGGED|EXEMPT
  freeze_diff    JSONB,
  justification  TEXT,
  asset_state    TEXT NOT NULL DEFAULT 'ACTIVE',    -- ACTIVE|SUPERSEDED|EXCLUDED
  superseded_by  TEXT REFERENCES paf.paf_asset(asset_id),
  entry_by       VARCHAR(64) NOT NULL,
  entry_ts       BIGINT NOT NULL,
  updt_by        VARCHAR(64),
  updt_ts        BIGINT
);

CREATE INDEX IF NOT EXISTS idx_paf_asset_family
  ON paf.paf_asset(paf_id);

CREATE INDEX IF NOT EXISTS idx_paf_asset_flagged
  ON paf.paf_asset(freeze_status)
  WHERE freeze_status = 'FLAGGED';

-- ============================================================
-- 6. ALTER rnr_asset_payroll_line (link assets → payroll lines)
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='rnr_asset_payroll_line' AND column_name='paf_asset_id'
  ) THEN
    ALTER TABLE public.rnr_asset_payroll_line
      ADD COLUMN paf_asset_id   TEXT REFERENCES paf.paf_asset(asset_id),
      ADD COLUMN quantity        NUMERIC(12,2),
      ADD COLUMN unit            TEXT,
      ADD COLUMN rate_snapshot   JSONB;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE tablename='rnr_asset_payroll_line' AND indexname='uq_rnr_line_asset_once'
  ) THEN
    CREATE UNIQUE INDEX uq_rnr_line_asset_once
      ON public.rnr_asset_payroll_line(paf_asset_id)
      WHERE paf_asset_id IS NOT NULL;
  END IF;
END $$;

-- ============================================================
-- 7. LEGACY BACKFILL & READ-ONLY GUARD
-- ============================================================

-- Best-effort backfill: existing flat records get synthetic identity
-- They will need officer re-registration for PAN verification
DO $$
DECLARE
  rec RECORD;
  synthetic_hash CHAR(64);
  norm_cat TEXT;
  legacy_desc TEXT;
  norm_dep INT;
  seq_val INT;
BEGIN
  FOR rec IN SELECT * FROM public.paf_census_record LOOP
    synthetic_hash := encode(sha256(rec.paf_id::bytea), 'hex');
    -- Normalize legacy category
    norm_cat := upper(COALESCE(rec.category_of_entitlement, 'LANDOWNER'));
    legacy_desc := NULL;
    IF norm_cat NOT IN ('LANDOWNER', 'SHARECROPPER', 'TENANT', 'AGRILABOUR', 'ARTISAN', 'TRADER', 'LANDLESS_TRIBAL', 'OTHER') THEN
      legacy_desc := rec.category_of_entitlement; -- Preserve original
      norm_cat := 'OTHER';
    END IF;
    
    IF norm_cat = 'LANDOWNER' THEN
      norm_dep := NULL;
    ELSE
      norm_dep := 3;
    END IF;

    -- Insert into paf_id_sequence for a "LEGACY" project
    INSERT INTO paf.paf_id_sequence (proposal_id, last_seq)
      VALUES ('00000000-0000-0000-0000-000000000000'::uuid, 0)
      ON CONFLICT (proposal_id) DO UPDATE
        SET last_seq = paf.paf_id_sequence.last_seq + 1
      RETURNING last_seq INTO seq_val;

    INSERT INTO paf.paf_family (
      paf_id, proposal_id, proj_cd, family_head_name,
      pan_hash, pan_last4, pan_verified, category,
      category_description, dependency_years,
      census_state, source, entry_by, entry_ts
    ) VALUES (
      'PAF/LEGACY/' || lpad(seq_val::text, 4, '0'),
      '00000000-0000-0000-0000-000000000000'::uuid,
      'LEGACY',
      COALESCE(rec.claimant_name, 'UNKNOWN'),
      synthetic_hash,
      'LGCY',
      FALSE,
      norm_cat,
      legacy_desc,
      norm_dep,
      'INTAKE',
      'LEGACY_IMPORT',
      COALESCE(rec.entry_by, 'system'),
      EXTRACT(EPOCH FROM COALESCE(rec.entry_ts, NOW()))::BIGINT * 1000
    ) ON CONFLICT (paf_id) DO NOTHING;
  END LOOP;
END $$;

-- Make legacy table effectively read-only (reject new writes)
DROP RULE IF EXISTS paf_census_record_readonly ON public.paf_census_record;
CREATE RULE paf_census_record_readonly AS
  ON INSERT TO public.paf_census_record DO INSTEAD NOTHING;

-- ============================================================
-- 8. MODULE REGISTRATION
-- ============================================================

INSERT INTO master.app_modules (module_code, name, description, entry_by)
  VALUES ('PAF_CENSUS', 'PAF Census Register', 'Project Affected Family Census & R&R Identification', 'system')
  ON CONFLICT (module_code) DO NOTHING;

-- ============================================================
-- 9. WORKFLOW STATES
-- ============================================================

INSERT INTO public.workflow_states (state_code, label, workflow_code, description, is_terminal, step_order)
  VALUES
    ('PAF_INTAKE',        'Intake (Draft)',         'PAF_CENSUS', 'Field data entry by survey officer',        false, 10),
    ('PAF_FIELDSURVEY',   'Field Survey Submitted', 'PAF_CENSUS', 'Submitted for area verification',           false, 20),
    ('PAF_VERIFICATION',  'Verification',           'PAF_CENSUS', 'PAN & asset verification by Area LO',       false, 30),
    ('PAF_LOCKED',        'Locked',                 'PAF_CENSUS', 'Census locked; R&R payroll gate active',    true,  40)
  ON CONFLICT (workflow_code, state_code) DO UPDATE SET
    label       = EXCLUDED.label;

-- ============================================================
-- 10. WORKFLOW TRANSITIONS
-- ============================================================

-- Check if workflow_transitions has the expected columns
-- Using ON CONFLICT (workflow_code, from_state, to_state) if unique constraint exists,
-- else plain INSERT ... ON CONFLICT DO NOTHING with a composite approach

INSERT INTO public.workflow_transitions
  (workflow_code, transition_name, from_state, to_state, label, required_role, guard_key, routing_type)
  VALUES
    (
      'PAF_CENSUS',
      'submit_for_verification',
      'PAF_INTAKE',
      'PAF_FIELDSURVEY',
      'Submit for Verification',
      'surveyor',
      'ChecklistFullySatisfiedGuard',
      'FORCED'
    ),
    (
      'PAF_CENSUS',
      'verify_census_record',
      'PAF_FIELDSURVEY',
      'PAF_VERIFICATION',
      'Verify Census Record',
      'area_land_officer',
      'PanVerifiedGuard',
      'FORCED'
    ),
    (
      'PAF_CENSUS',
      'return_for_correction',
      'PAF_VERIFICATION',
      'PAF_FIELDSURVEY',
      'Return for Correction',
      'area_land_officer',
      NULL,
      'FORCED'
    ),
    (
      'PAF_CENSUS',
      'lock_census',
      'PAF_VERIFICATION',
      'PAF_LOCKED',
      'Lock Census',
      'area_gm',
      'AllVerifiedGuard',
      'FORCED'
    )
  ON CONFLICT DO NOTHING;

-- ============================================================
-- 11. PROCESS DEFINITION
-- ============================================================

INSERT INTO public.process_definition
  (process_code, module_code, name, version, status, is_active, config_json, entry_by)
  VALUES (
    'PAF_CENSUS',
    'PAF_CENSUS',
    'PAF Census Registration Process',
    1,
    'ACTIVE',
    true,
    '{
      "context_table": "paf_family",
      "context_id_field": "paf_id",
      "context_fields": ["census_state", "category", "pan_verified", "dependency_years", "is_female_headed"]
    }'::jsonb,
    'system'
  )
  ON CONFLICT (process_code) DO NOTHING;

-- ============================================================
-- 12. PROCESS STEP GROUPS & DEFINITIONS
-- ============================================================

-- INTAKE group
INSERT INTO public.process_step_group
  (process_code, group_code, group_label, required_for_transition, description, display_order, entry_by)
  VALUES
    ('PAF_CENSUS', 'PAF_DATA_ENTRY',    'Family Data Entry',        'PAF_FIELDSURVEY',  'Steps for field data collection',    10, 'system'),
    ('PAF_CENSUS', 'PAF_DOCUMENTS',     'Identity Documents',        'PAF_FIELDSURVEY',  'PAN card & photo ID upload',          20, 'system'),
    ('PAF_CENSUS', 'PAF_VERIFICATION',  'Area Officer Verification', 'PAF_VERIFICATION', 'PAN verification & asset check',     30, 'system'),
    ('PAF_CENSUS', 'PAF_LOCK_REVIEW',   'GM Lock Review',            'PAF_LOCKED',       'Final lock review by Area GM',       40, 'system')
  ON CONFLICT (process_code, group_code) DO NOTHING;

-- Step definitions for PAF_DATA_ENTRY group
INSERT INTO public.process_step_definition
  (group_id, step_key, step_label, step_order, required_role, task_type, is_mandatory, entry_by)
  SELECT
    psg.id,
    sd.step_key, sd.step_label, sd.step_order, sd.required_role, sd.task_type, sd.is_mandatory, 'system'
  FROM public.process_step_group psg
  CROSS JOIN (VALUES
    ('family_head_entry',   'Family Head Details Entry',      1, 'surveyor',          'DATA_ENTRY', true),
    ('pan_capture',         'PAN Card Capture & Upload',      2, 'surveyor',          'DOCUMENT_ACTION', true),
    ('members_entry',       'Family Members Entry',           3, 'surveyor',          'DATA_ENTRY', true),
    ('assets_entry',        'Assets Entry (Structures/Trees/Crops)', 4, 'surveyor',   'DATA_ENTRY', true),
    ('socioeconomic_entry', 'Socio-Economic Survey (CL-3)',   5, 'surveyor',          'DATA_ENTRY', true)
  ) AS sd(step_key, step_label, step_order, required_role, task_type, is_mandatory)
  WHERE psg.process_code = 'PAF_CENSUS' AND psg.group_code = 'PAF_DATA_ENTRY'
  ON CONFLICT (group_id, step_key) DO NOTHING;

-- Step definitions for PAF_DOCUMENTS group
INSERT INTO public.process_step_definition
  (group_id, step_key, step_label, step_order, required_role, task_type, is_mandatory, entry_by)
  SELECT
    psg.id,
    sd.step_key, sd.step_label, sd.step_order, sd.required_role, sd.task_type, sd.is_mandatory, 'system'
  FROM public.process_step_group psg
  CROSS JOIN (VALUES
    ('pan_upload',          'PAN Card Scan Upload',           1, 'surveyor',          'DOCUMENT_ACTION', true),
    ('photo_id_upload',     'Photo Identity Document Upload', 2, 'surveyor',          'DOCUMENT_ACTION', false)
  ) AS sd(step_key, step_label, step_order, required_role, task_type, is_mandatory)
  WHERE psg.process_code = 'PAF_CENSUS' AND psg.group_code = 'PAF_DOCUMENTS'
  ON CONFLICT (group_id, step_key) DO NOTHING;

-- Step definitions for PAF_VERIFICATION group
INSERT INTO public.process_step_definition
  (group_id, step_key, step_label, step_order, required_role, task_type, is_mandatory, entry_by)
  SELECT
    psg.id,
    sd.step_key, sd.step_label, sd.step_order, sd.required_role, sd.task_type, sd.is_mandatory, 'system'
  FROM public.process_step_group psg
  CROSS JOIN (VALUES
    ('pan_visual_verify',   'PAN Card Visual Verification',   1, 'area_land_officer', 'APPROVE', true),
    ('asset_spot_check',    'Asset Spot Check',               2, 'area_land_officer', 'REVIEW',  false)
  ) AS sd(step_key, step_label, step_order, required_role, task_type, is_mandatory)
  WHERE psg.process_code = 'PAF_CENSUS' AND psg.group_code = 'PAF_VERIFICATION'
  ON CONFLICT (group_id, step_key) DO NOTHING;

-- Step definitions for PAF_LOCK_REVIEW group
INSERT INTO public.process_step_definition
  (group_id, step_key, step_label, step_order, required_role, task_type, is_mandatory, entry_by)
  SELECT
    psg.id,
    sd.step_key, sd.step_label, sd.step_order, sd.required_role, sd.task_type, sd.is_mandatory, 'system'
  FROM public.process_step_group psg
  CROSS JOIN (VALUES
    ('gm_final_lock',       'Area GM Final Lock Approval',    1, 'area_gm',           'APPROVE', true)
  ) AS sd(step_key, step_label, step_order, required_role, task_type, is_mandatory)
  WHERE psg.process_code = 'PAF_CENSUS' AND psg.group_code = 'PAF_LOCK_REVIEW'
  ON CONFLICT (group_id, step_key) DO NOTHING;

-- ============================================================
-- 13. CHECKLIST REQUIREMENT RULES
-- ============================================================

INSERT INTO master.checklist_requirement_rule
  (chk_id, chk_code, module_code, title, description, requirement_type, is_mandatory, show_if, input_schema)
  VALUES
    (
      gen_random_uuid(), 'PAF_CL_001', 'PAF_CENSUS',
      'PAN Card Scan Upload',
      'Scanned copy of PAN card for family head identity verification',
      'document_upload', true, NULL,
      '{"allowed_types": ["application/pdf", "image/jpeg", "image/png"], "max_size_mb": 5}'::jsonb
    ),
    (
      gen_random_uuid(), 'PAF_CL_002', 'PAF_CENSUS',
      'Photo Identity Document',
      'Photo identity proof (Aadhaar card, Voter ID, or Passport) if Aadhaar not provided',
      'document_upload', false,
      '{"field": "aadhaar_hash", "operator": "is_null"}'::jsonb,
      '{"allowed_types": ["application/pdf", "image/jpeg", "image/png"], "max_size_mb": 5}'::jsonb
    ),
    (
      gen_random_uuid(), 'PAF_CL_003', 'PAF_CENSUS',
      'Dependency Proof (Non-Landowner)',
      'Proof of minimum 3-year dependency on the land (rent receipts, lease deed, employment records)',
      'document_upload', true,
      '{"field": "category", "operator": "not_equals", "value": "LANDOWNER"}'::jsonb,
      '{"allowed_types": ["application/pdf"], "max_size_mb": 10}'::jsonb
    ),
    (
      gen_random_uuid(), 'PAF_CL_004', 'PAF_CENSUS',
      'Structure Photos (per structure)',
      'Photographs of each structure recorded in the asset register',
      'document_upload', true,
      '{"field": "structure_count", "operator": "greater_than", "value": 0}'::jsonb,
      '{"allowed_types": ["image/jpeg", "image/png"], "max_size_mb": 10}'::jsonb
    ),
    (
      gen_random_uuid(), 'PAF_CL_005', 'PAF_CENSUS',
      'CL-3 Socio-Economic Survey Completed',
      'All mandatory CL-3 questionnaire fields answered',
      'boolean', true, NULL,
      '{}'::jsonb
    ),
    (
      gen_random_uuid(), 'PAF_CL_006', 'PAF_CENSUS',
      'BPL Certificate',
      'Below Poverty Line certificate for BPL families',
      'document_upload', false,
      '{"field": "is_bpl", "operator": "equals", "value": true}'::jsonb,
      '{"allowed_types": ["application/pdf", "image/jpeg", "image/png"], "max_size_mb": 5}'::jsonb
    )
  ON CONFLICT (chk_code) DO NOTHING;

-- ============================================================
-- 14. MILESTONES
-- ============================================================

DO $$
DECLARE
  paf_milestone_exists BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.milestone_definition WHERE milestone_code = 'CENSUS_SUBMITTED' AND module_code = 'PAF_CENSUS'
  ) INTO paf_milestone_exists;

  IF NOT paf_milestone_exists THEN
    INSERT INTO public.milestone_definition
      (milestone_code, module_code, entity_type, name, description, entry_by)
      VALUES
        ('CENSUS_SUBMITTED', 'PAF_CENSUS', 'paf_family', 'Census Submitted for Verification',  'PAF family census submitted by field unit', 'system'),
        ('CENSUS_VERIFIED',  'PAF_CENSUS', 'paf_family', 'Census Verified by Area Officer',    'PAN & assets verified by area_land_officer', 'system'),
        ('CENSUS_LOCKED',    'PAF_CENSUS', 'paf_family', 'Census Locked',                      'Census locked; R&R payroll gate activated', 'system');
  END IF;
END $$;

-- ============================================================
-- 15. PERMISSIONS
-- ============================================================

INSERT INTO public.permission (id, name, display_name, description, module, guard_name, entry_ts, updt_ts)
  VALUES
    (gen_random_uuid()::text, 'paf.view',                'PAF View',                'View PAF families',                 'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.create',              'PAF Create',              'Register new PAF family',           'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.edit',                'PAF Edit',                'Edit draft PAF family records',     'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.verify',              'PAF Verify',              'Verify PAF PAN & assets',           'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.lock',                'PAF Lock',                'Lock census record',                'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.file.workspace.view', 'PAF File View',           'View PAF family files',             'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.file.workspace.upload','PAF File Upload',        'Upload PAF family files',           'PAF_CENSUS', 'web', NOW(), NOW()),
    (gen_random_uuid()::text, 'paf.file.workspace.unlink','PAF File Unlink',        'Unlink PAF family files',           'PAF_CENSUS', 'web', NOW(), NOW())
  ON CONFLICT (name, guard_name) DO NOTHING;

COMMIT;

-- ============================================================
-- POST-APPLY: Run these commands after applying this migration:
--   npx prisma db pull && npx prisma generate
-- Add to prisma.config.ts / schema datasource:
--   schemas = ["public", "master", "acquisition", "paf"]
-- ============================================================
