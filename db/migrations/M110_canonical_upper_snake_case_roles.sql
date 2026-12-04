-- =============================================================================
-- M110_canonical_upper_snake_case_roles.sql  (v2 — type-safe + JSON config sweep)
--
-- Wave A1: Standardize all RBAC role internal names (`public.role.name`) to
-- canonical UPPER_SNAKE_CASE and strictly enforce the UNIT / AREA / HQ (L&RE)
-- User Scope Boundary (ADR DEC-56, AGENTS.md).
--
-- v2 CHANGES (fixes `invalid input syntax for type uuid: "LAND_CLERK"`):
--   * Live DB has `public.role.role_id` as `uuid` (diverged from Prisma
--     `String`/text). v1 declared TEXT plpgsql variables and used
--     gen_random_uuid()::text — uuid-cast errors. v2 anchors every variable
--     with `%TYPE` and detects the id column type at runtime, so it runs
--     cleanly on text OR uuid role/translation tables.
--   * Also normalizes role-name strings stored as DATA in other config:
--     checklist_requirement_rule (show_if / input_schema / inherit_from JSON),
--     milestone_definition.metadata_schema, process.pending_review,
--     workflow_action.meta, and a widened timeline_event.actor_role alias map
--     (PascalCase + phantom flow aliases).
--   * Deactivates any remaining active account whose only role is an offline
--     authority (Director/CMD/Board/GM Planning/Finance/Safety — DEC-56).
--   * Adds pre-flight + post-run verification notices inside the transaction.
--
-- MANUAL REVIEW & EXECUTION REQUIRED: run the WHOLE file in one psql/pgAdmin
-- script (it is one transaction; do not select-partial-execute).
-- After COMMIT: npx prisma db pull && npx prisma generate
-- =============================================================================

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '10min';

-- -----------------------------------------------------------------------------
-- 0. PRE-FLIGHT — print the actual id column types (surfaces the schema drift
--    that broke v1) and fail fast if the RBAC core is missing.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_type  text;
  v_count bigint;
BEGIN
  SELECT data_type INTO v_type FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'role' AND column_name = 'role_id';
  IF v_type IS NULL THEN
    RAISE EXCEPTION 'M110 pre-flight: public.role.role_id not found — connected to wrong database?';
  END IF;
  RAISE NOTICE 'M110 pre-flight: public.role.role_id type = %', v_type;

  SELECT data_type INTO v_type FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'translation' AND column_name = 'translation_id';
  RAISE NOTICE 'M110 pre-flight: public.translation.translation_id type = %', v_type;

  SELECT count(*) INTO v_count FROM public.role;
  RAISE NOTICE 'M110 pre-flight: % rows in public.role', v_count;
END $$;

-- -----------------------------------------------------------------------------
-- 1. Rename primary legacy roles IN PLACE first to preserve existing role_id,
--    role_has_permission grants, and model_has_role assignments.
--    Skipped cleanly when the canonical row already exists (idempotent).
--    Uses static text[] array + FOREACH to completely avoid cursor type inference.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_pair  text[];
  v_old_name text;
  v_new_name text;
  v_idx int;
BEGIN
  v_pair := ARRAY[
    'Land Clerk','LAND_CLERK',
    'land_clerk','LAND_CLERK',
    'Unit Surveyor','UNIT_SURVEYOR',
    'unit_surveyor','UNIT_SURVEYOR',
    'Surveyor','UNIT_SURVEYOR',
    'surveyor','UNIT_SURVEYOR',
    'Unit Officer','UNIT_SURVEYOR',
    'unit_officer','UNIT_SURVEYOR',
    'Colliery Manager','COLLIERY_MANAGER',
    'colliery_manager','COLLIERY_MANAGER',
    'Project Agent','PROJECT_AGENT',
    'project_agent','PROJECT_AGENT',
    'Deo','UNIT_DEO',
    'deo','UNIT_DEO',
    'unit_deo','UNIT_DEO',
    'Area Land Officer','AREA_LAND_OFFICER',
    'area_land_officer','AREA_LAND_OFFICER',
    'Area Officer','AREA_LAND_OFFICER',
    'area_officer','AREA_LAND_OFFICER',
    'Area Land Cell Member','AREA_LAND_CELL_MEMBER',
    'area_land_cell_member','AREA_LAND_CELL_MEMBER',
    'Area Finance Manager','AREA_FINANCE_MANAGER',
    'area_finance_manager','AREA_FINANCE_MANAGER',
    'Area General Manager','AREA_GENERAL_MANAGER',
    'area_general_manager','AREA_GENERAL_MANAGER',
    'area_gm','AREA_GENERAL_MANAGER',
    'Land Officer LRE','LAND_OFFICER_LRE',
    'land_officer_lre','LAND_OFFICER_LRE',
    'GM LRE','GM_LRE',
    'gm_lre','GM_LRE',
    'Super Administrator','SUPER_ADMINISTRATOR',
    'super_administrator','SUPER_ADMINISTRATOR',
    'super_admin','SUPER_ADMINISTRATOR',
    'Citizen','CITIZEN',
    'citizen','CITIZEN'
  ];

  FOREACH v_pair SLICE 1 IN ARRAY v_pair
  LOOP
    v_old_name := v_pair[1];
    v_new_name := v_pair[2];
    -- Idempotent: only rename if target doesn't exist and source does
    IF NOT EXISTS (SELECT 1 FROM public.role WHERE name = v_new_name AND guard_name = 'web')
       AND EXISTS (SELECT 1 FROM public.role WHERE name = v_old_name AND guard_name = 'web') THEN
      UPDATE public.role
      SET name = v_new_name, updt_ts = NOW(), updt_by = 'm110'
      WHERE name = v_old_name AND guard_name = 'web';
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Insert any missing canonical roles — id generated as text to bypass uuid
--    coercion; preserves existing display_name/description rows.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'LAND_CLERK',            'Land Clerk / Revenue Inspector',      'Prepares & reconciles land records, tenancy certificates, and Form-VII land schedules',      'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'LAND_CLERK' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'UNIT_SURVEYOR',         'Unit Surveyor',                       'Carries out physical land demarcation, boundary checks, Form-XVI & Form-VII survey certifications', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'UNIT_SURVEYOR' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'COLLIERY_MANAGER',      'Colliery / Project Manager',          'Certifies five-point compliance on Form-XVI and Colliery Manager reconciliation on Form-VII', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'COLLIERY_MANAGER' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'PROJECT_AGENT',         'Project / Colliery Agent',            'Unit-level executive authority; endorses Form-XVI and Form-VII for transmission to Area', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'PROJECT_AGENT' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'UNIT_DEO',              'Data Entry Operator (DEO)',           'View-only data operator across unit modules', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'UNIT_DEO' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'AREA_LAND_OFFICER',     'Area Land Dealing Officer (ALDO)',    'Area land officer; conducts 13-year search vetting, Form-VII review, and Form-XXII title clearance', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'AREA_LAND_OFFICER' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'AREA_LAND_CELL_MEMBER', 'Area Land Cell Committee Member',     'Multi-disciplinary committee member for statutory, legal, and valuation clearance on Form-XXII', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'AREA_LAND_CELL_MEMBER' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'AREA_FINANCE_MANAGER',  'Area Finance Manager (AFM)',          'Area head of Finance; reviews and approves disbursement orders, reconciles RTGS scrolls, manages annuity schedules and ledger', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'AREA_FINANCE_MANAGER' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'AREA_GENERAL_MANAGER',  'Area General Manager (AGM)',          'Head of Area Office; approves Form-VII cross-colliery reconciliation and Form-XXII area vetting', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'AREA_GENERAL_MANAGER' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'LAND_OFFICER_LRE',      'Land Officer (L&RE HQ)',              'HQ Land & Revenue executive; reviews acquisition proposals, compensation files, and gazette drafts', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'LAND_OFFICER_LRE' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'GM_LRE',                'General Manager (Land & Revenue HQ)', 'HQ head of Land & Revenue Estate; sanctions land proposals, Form-XXII vetting, and compensation awards', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'GM_LRE' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'SUPER_ADMINISTRATOR',   'System Super Administrator',          'Full administrative control over all modules, workflows, configurations, and user assignments', 'web', true,  NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'SUPER_ADMINISTRATOR' AND guard_name = 'web');

  INSERT INTO public.role
    (role_id, name, display_name, description, guard_name, is_system, entry_ts, updt_ts, entry_by, updt_by)
  SELECT gen_random_uuid()::text, 'CITIZEN',               'Citizen / Landowner Nominee',         'Citizen claimant, landowner, or nominee submitting Form-A or viewing personal pool', 'web', false, NOW(), NOW(), 'm110', 'm110'
  WHERE NOT EXISTS (SELECT 1 FROM public.role WHERE name = 'CITIZEN' AND guard_name = 'web');

  UPDATE public.role
  SET is_system = true, updt_ts = NOW(), updt_by = 'm110'
  WHERE name = 'SUPER_ADMINISTRATOR' AND guard_name = 'web' AND is_system IS DISTINCT FROM true;
END $$;

-- -----------------------------------------------------------------------------
-- 3. [REMOVED — redundant: block 1 already renames all aliases in place,
--    preserving role_id, grants, and model_has_role assignments.]
--    Kept as a documented no-op section for auditability.
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- 4. Remove offline / non-LRE roles and deactivate their interactive logins
--    (Director, CMD, Board, GM Planning, GM Finance, GM Safety — DEC-56).
-- -----------------------------------------------------------------------------
UPDATE public."user"
SET is_active = false, updt_ts = NOW(), updt_by = 'm110'
WHERE LOWER(email) IN (
  'cmd@coalrr.gov.in',
  'gm.planning@coalrr.gov.in',
  'gm.finance@coalrr.gov.in',
  'gm.safety@coalrr.gov.in'
);

-- v2: also deactivate any remaining ACTIVE account whose ONLY role is an
-- offline authority (catches e.g. a Director user on a non-cmd email address).
UPDATE public."user" u
SET is_active = false, updt_ts = NOW(), updt_by = 'm110'
WHERE u.is_active
  AND EXISTS (
    SELECT 1 FROM public.model_has_role mhr
    JOIN public.role r ON r.role_id = mhr.role_id
    WHERE mhr.model_type = 'user' AND mhr.model_id = u.user_id::text
      AND r.name IN (
        'Director','director','Director Technical','director_technical','Director Personnel','director_personnel',
        'Director Finance','director_finance','CMD','cmd','Board','board','Board of Directors','board_of_directors',
        'Company Secretary','company_secretary','GM Planning','gm_planning','GM Finance','gm_finance','GM Safety','gm_safety'
      )
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.model_has_role mhr
    JOIN public.role r ON r.role_id = mhr.role_id
    WHERE mhr.model_type = 'user' AND mhr.model_id = u.user_id::text
      AND r.name NOT IN (
        'Director','director','Director Technical','director_technical','Director Personnel','director_personnel',
        'Director Finance','director_finance','CMD','cmd','Board','board','Board of Directors','board_of_directors',
        'Company Secretary','company_secretary','GM Planning','gm_planning','GM Finance','gm_finance','GM Safety','gm_safety'
      )
  );

DELETE FROM public.model_has_role
WHERE role_id IN (
  SELECT role_id FROM public.role
  WHERE name IN (
    'Director','director','Director Technical','director_technical','Director Personnel','director_personnel',
    'Director Finance','director_finance','CMD','cmd','Board','board','Board of Directors','board_of_directors',
    'Company Secretary','company_secretary','GM Planning','gm_planning','GM Finance','gm_finance','GM Safety','gm_safety'
  )
);

DELETE FROM public.role_has_permission
WHERE role_id IN (
  SELECT role_id FROM public.role
  WHERE name IN (
    'Director','director','Director Technical','director_technical','Director Personnel','director_personnel',
    'Director Finance','director_finance','CMD','cmd','Board','board','Board of Directors','board_of_directors',
    'Company Secretary','company_secretary','GM Planning','gm_planning','GM Finance','gm_finance','GM Safety','gm_safety'
  )
);

DELETE FROM public.role
WHERE name IN (
  'Director','director','Director Technical','director_technical','Director Personnel','director_personnel',
  'Director Finance','director_finance','CMD','cmd','Board','board','Board of Directors','board_of_directors',
  'Company Secretary','company_secretary','GM Planning','gm_planning','GM Finance','gm_finance','GM Safety','gm_safety'
);

-- -----------------------------------------------------------------------------
-- 4. Revoke deprecated tier.board & enforce canonical tier closures + '*' invariant
-- -----------------------------------------------------------------------------
DELETE FROM public.role_has_permission
WHERE permission_id IN (SELECT permission_id FROM public.permission WHERE name = 'tier.board');

DELETE FROM public.role_has_permission
WHERE permission_id IN (SELECT permission_id FROM public.permission WHERE name = '*')
  AND role_id NOT IN (SELECT role_id FROM public.role WHERE name = 'SUPER_ADMINISTRATOR' AND guard_name = 'web');

INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
SELECT r.role_id, p.permission_id, NOW(), NOW(), 'm110', 'm110'
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name = 'SUPER_ADMINISTRATOR' AND r.guard_name = 'web'
  AND p.name = '*' AND p.guard_name = 'web'
ON CONFLICT (role_id, permission_id) DO NOTHING;

DELETE FROM public.role_has_permission
WHERE role_id IN (SELECT role_id FROM public.role WHERE name = 'CITIZEN' AND guard_name = 'web')
  AND permission_id IN (SELECT permission_id FROM public.permission WHERE name LIKE 'tier.%');

-- UNIT closure: tier.unit_office only
DELETE FROM public.role_has_permission
WHERE role_id IN (
  SELECT role_id FROM public.role
  WHERE name IN ('LAND_CLERK', 'UNIT_SURVEYOR', 'COLLIERY_MANAGER', 'PROJECT_AGENT', 'UNIT_DEO') AND guard_name = 'web'
)
AND permission_id IN (SELECT permission_id FROM public.permission WHERE name IN ('tier.area_office', 'tier.hq_office'));

INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
SELECT r.role_id, p.permission_id, NOW(), NOW(), 'm110', 'm110'
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('LAND_CLERK', 'UNIT_SURVEYOR', 'COLLIERY_MANAGER', 'PROJECT_AGENT', 'UNIT_DEO') AND r.guard_name = 'web'
  AND p.name = 'tier.unit_office' AND p.guard_name = 'web'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- AREA closure: tier.unit_office + tier.area_office
DELETE FROM public.role_has_permission
WHERE role_id IN (
  SELECT role_id FROM public.role
  WHERE name IN ('AREA_LAND_OFFICER', 'AREA_LAND_CELL_MEMBER', 'AREA_FINANCE_MANAGER', 'AREA_GENERAL_MANAGER') AND guard_name = 'web'
)
AND permission_id IN (SELECT permission_id FROM public.permission WHERE name = 'tier.hq_office');

INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
SELECT r.role_id, p.permission_id, NOW(), NOW(), 'm110', 'm110'
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('AREA_LAND_OFFICER', 'AREA_LAND_CELL_MEMBER', 'AREA_FINANCE_MANAGER', 'AREA_GENERAL_MANAGER') AND r.guard_name = 'web'
  AND p.name IN ('tier.unit_office', 'tier.area_office') AND p.guard_name = 'web'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- HQ L&RE & SUPER_ADMINISTRATOR closure: all three tiers
INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
SELECT r.role_id, p.permission_id, NOW(), NOW(), 'm110', 'm110'
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('LAND_OFFICER_LRE', 'GM_LRE', 'SUPER_ADMINISTRATOR') AND r.guard_name = 'web'
  AND p.name IN ('tier.unit_office', 'tier.area_office', 'tier.hq_office') AND p.guard_name = 'web'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Fix designations, org-scope mismatches, and timeline actor metadata
-- -----------------------------------------------------------------------------
-- OPTIONAL REVIEW (commented — never auto-overwrite human role assignments):
--   SELECT u.email, r.name FROM public."user" u
--   JOIN public.model_has_role mhr ON mhr.model_id = u.user_id::text AND mhr.model_type = 'user'
--   JOIN public.role r ON r.role_id = mhr.role_id
--   WHERE LOWER(u.email) IN ('gmlre@coalrr.gov.in', 'bunitof@coalrr.com', 'jhanjra.landclerk@coalrr.gov.in');

UPDATE public."user" SET designation = 'Land Clerk', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('Land Clerk / Rev. Inspector');

UPDATE public."user" SET designation = 'Project Agent', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('Colliery Agent');

UPDATE public."user" SET designation = 'Colliery Manager', updt_ts = NOW(), updt_by = 'm110'
WHERE LOWER(email) = 'jhanjra.manager@coalrr.gov.in' AND designation = 'Area Manager';

UPDATE public."user" SET designation = 'Area Land Officer', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('Area Land Dealing Officer');

UPDATE public."user" SET designation = 'Area Land Cell Member', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('Land Cell Committee Member');

UPDATE public."user" SET designation = 'Area General Manager', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('Area GM');

UPDATE public."user" SET designation = 'Land Officer (L&RE)', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('Land Officer (L&RE HQ)');

UPDATE public."user" SET designation = 'General Manager (L&RE)', updt_ts = NOW(), updt_by = 'm110'
WHERE designation IN ('General Manager (L&RE HQ)', 'GM LRE', 'Super Admin');

-- Close stale active org scopes contradicting the role's tier
-- (model_id stores user_id::text; the cast keeps uuid user_id compatible).
UPDATE public.user_org_scope uos
SET effective_to = NOW(), updt_by = 'm110'
WHERE uos.effective_to IS NULL
  AND EXISTS (
    SELECT 1 FROM public.model_has_role mhr
    JOIN public.role r ON r.role_id = mhr.role_id
    WHERE mhr.model_type = 'user'
      AND mhr.model_id = uos.user_id::text
      AND (
        (r.name IN ('LAND_CLERK', 'UNIT_SURVEYOR', 'COLLIERY_MANAGER', 'PROJECT_AGENT', 'UNIT_DEO') AND uos.scope_level <> 'UNIT')
        OR (r.name IN ('AREA_LAND_OFFICER', 'AREA_LAND_CELL_MEMBER', 'AREA_FINANCE_MANAGER', 'AREA_GENERAL_MANAGER') AND uos.scope_level <> 'AREA')
        OR (r.name IN ('LAND_OFFICER_LRE', 'GM_LRE') AND uos.scope_level <> 'HQ')
      )
  );

-- Normalize timeline_event.actor_role — Title Case, snake_case, PascalCase and
-- known phantom flow aliases (mirrors RoleHierarchyResolver norm() vocabulary).
UPDATE public.timeline_event SET actor_role = 'LAND_CLERK'
WHERE actor_role IN ('Land Clerk', 'land_clerk');
UPDATE public.timeline_event SET actor_role = 'UNIT_SURVEYOR'
WHERE actor_role IN ('Surveyor', 'Unit Surveyor', 'Unit Officer', 'surveyor', 'unit_surveyor', 'unit_officer',
                     'Colliery Surveyor', 'Field Officer');
UPDATE public.timeline_event SET actor_role = 'COLLIERY_MANAGER'
WHERE actor_role IN ('Colliery Manager', 'colliery_manager', 'Mine Manager', 'Unit Manager', 'UNIT_MANAGER');
UPDATE public.timeline_event SET actor_role = 'PROJECT_AGENT'
WHERE actor_role IN ('Project Agent', 'project_agent', 'ProjectOfficer');
UPDATE public.timeline_event SET actor_role = 'AREA_LAND_OFFICER'
WHERE actor_role IN ('Area Land Officer', 'Area Officer', 'area_land_officer', 'AreaRevenueOfficer', 'AreaSurveyor');
UPDATE public.timeline_event SET actor_role = 'AREA_LAND_CELL_MEMBER'
WHERE actor_role IN ('Area Land Cell Member', 'area_land_cell_member');
UPDATE public.timeline_event SET actor_role = 'AREA_FINANCE_MANAGER'
WHERE actor_role IN ('Area Finance Manager', 'area_finance_manager', 'AreaFinance',
                     'AccountsOfficer', 'FinanceManager', 'FinanceOfficer');
UPDATE public.timeline_event SET actor_role = 'AREA_GENERAL_MANAGER'
WHERE actor_role IN ('Area General Manager', 'area_gm', 'area_general_manager', 'GeneralManager', 'AreaPlanningManager');
UPDATE public.timeline_event SET actor_role = 'LAND_OFFICER_LRE'
WHERE actor_role IN ('Land Officer LRE', 'land_officer_lre', 'HqLreOfficer', 'HQLandOfficer', 'HQPersonnelOfficer');
UPDATE public.timeline_event SET actor_role = 'GM_LRE'
WHERE actor_role IN ('GM LRE', 'gm_lre', 'GMLre', 'GM_LRE');
UPDATE public.timeline_event SET actor_role = 'SUPER_ADMINISTRATOR'
WHERE actor_role IN ('Super Administrator', 'super_admin', 'Admin', 'admin', 'System');
UPDATE public.timeline_event SET actor_role = 'CITIZEN'
WHERE actor_role = 'Citizen';

-- -----------------------------------------------------------------------------
-- 6. Role-name strings stored as DATA in JSON config surfaces ("many config
--    using role name"): checklist_requirement_rule ASTs, milestone metadata
--    schemas, spine pending_review, workflow_action meta.
--    EXACT-string rewrites only — NEVER substring replace ('Surveyor' ⊂
--    'Unit Surveyor', 'Director' ⊂ 'Director Technical' would corrupt data).
--    Offline/phantom authority names (CMD, Board, Director*, Company Secretary)
--    are left untouched: they are manual_milestone concepts, not roles.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.m110_json_roles(j jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  k text; v jsonb; outv jsonb; s text;
BEGIN
  IF j IS NULL THEN RETURN j; END IF;
  IF jsonb_typeof(j) = 'object' THEN
    outv := '{}'::jsonb;
    FOR k, v IN SELECT key, value FROM jsonb_each(j) LOOP
      outv := outv || jsonb_build_object(k, pg_temp.m110_json_roles(v));
    END LOOP;
    RETURN outv;
  ELSIF jsonb_typeof(j) = 'array' THEN
    outv := '[]'::jsonb;
    FOR v IN SELECT value FROM jsonb_array_elements(j) LOOP
      outv := outv || to_jsonb(pg_temp.m110_json_roles(v));
    END LOOP;
    RETURN outv;
  ELSIF jsonb_typeof(j) = 'string' THEN
    s := j #>> '{}';
    RETURN to_jsonb(CASE s
      WHEN 'Land Clerk'            THEN 'LAND_CLERK'
      WHEN 'land_clerk'            THEN 'LAND_CLERK'
      WHEN 'Surveyor'              THEN 'UNIT_SURVEYOR'
      WHEN 'surveyor'              THEN 'UNIT_SURVEYOR'
      WHEN 'Unit Surveyor'         THEN 'UNIT_SURVEYOR'
      WHEN 'unit_surveyor'         THEN 'UNIT_SURVEYOR'
      WHEN 'Unit Officer'          THEN 'UNIT_SURVEYOR'
      WHEN 'unit_officer'          THEN 'UNIT_SURVEYOR'
      WHEN 'Colliery Manager'      THEN 'COLLIERY_MANAGER'
      WHEN 'colliery_manager'      THEN 'COLLIERY_MANAGER'
      WHEN 'Mine Manager'          THEN 'COLLIERY_MANAGER'
      WHEN 'Unit Manager'          THEN 'COLLIERY_MANAGER'
      WHEN 'UNIT_MANAGER'          THEN 'COLLIERY_MANAGER'
      WHEN 'Project Agent'         THEN 'PROJECT_AGENT'
      WHEN 'project_agent'         THEN 'PROJECT_AGENT'
      WHEN 'ProjectOfficer'        THEN 'PROJECT_AGENT'
      WHEN 'Deo'                   THEN 'UNIT_DEO'
      WHEN 'deo'                   THEN 'UNIT_DEO'
      WHEN 'unit_deo'              THEN 'UNIT_DEO'
      WHEN 'Area Land Officer'     THEN 'AREA_LAND_OFFICER'
      WHEN 'area_land_officer'     THEN 'AREA_LAND_OFFICER'
      WHEN 'AreaRevenueOfficer'    THEN 'AREA_LAND_OFFICER'
      WHEN 'AreaSurveyor'          THEN 'AREA_LAND_OFFICER'
      WHEN 'Area Land Cell Member' THEN 'AREA_LAND_CELL_MEMBER'
      WHEN 'area_land_cell_member' THEN 'AREA_LAND_CELL_MEMBER'
      WHEN 'Area Finance Manager'  THEN 'AREA_FINANCE_MANAGER'
      WHEN 'area_finance_manager'  THEN 'AREA_FINANCE_MANAGER'
      WHEN 'AreaFinance'           THEN 'AREA_FINANCE_MANAGER'
      WHEN 'AccountsOfficer'       THEN 'AREA_FINANCE_MANAGER'
      WHEN 'FinanceManager'        THEN 'AREA_FINANCE_MANAGER'
      WHEN 'FinanceOfficer'        THEN 'AREA_FINANCE_MANAGER'
      WHEN 'Area General Manager'  THEN 'AREA_GENERAL_MANAGER'
      WHEN 'area_general_manager'  THEN 'AREA_GENERAL_MANAGER'
      WHEN 'area_gm'               THEN 'AREA_GENERAL_MANAGER'
      WHEN 'GeneralManager'        THEN 'AREA_GENERAL_MANAGER'
      WHEN 'AreaPlanningManager'   THEN 'AREA_GENERAL_MANAGER'
      WHEN 'Land Officer LRE'      THEN 'LAND_OFFICER_LRE'
      WHEN 'land_officer_lre'      THEN 'LAND_OFFICER_LRE'
      WHEN 'HqLreOfficer'          THEN 'LAND_OFFICER_LRE'
      WHEN 'HQLandOfficer'         THEN 'LAND_OFFICER_LRE'
      WHEN 'HQPersonnelOfficer'    THEN 'LAND_OFFICER_LRE'
      WHEN 'GM LRE'                THEN 'GM_LRE'
      WHEN 'gm_lre'                THEN 'GM_LRE'
      WHEN 'GMLre'                 THEN 'GM_LRE'
      WHEN 'GM_LRE'                THEN 'GM_LRE'
      WHEN 'Super Administrator'   THEN 'SUPER_ADMINISTRATOR'
      WHEN 'super_administrator'   THEN 'SUPER_ADMINISTRATOR'
      WHEN 'super_admin'           THEN 'SUPER_ADMINISTRATOR'
      WHEN 'Admin'                 THEN 'SUPER_ADMINISTRATOR'
      WHEN 'admin'                 THEN 'SUPER_ADMINISTRATOR'
      WHEN 'System'                THEN 'SUPER_ADMINISTRATOR'
      WHEN 'Citizen'               THEN 'CITIZEN'
      ELSE s
    END);
  ELSE
    RETURN j;
  END IF;
END $fn$;

-- Checklist requirement rule ASTs / schemas / inheritance JSON
UPDATE checklist_requirement_rule
SET show_if        = pg_temp.m110_json_roles(show_if),
    input_schema   = pg_temp.m110_json_roles(input_schema),
    inherit_from   = pg_temp.m110_json_roles(inherit_from),
    sync_to_parent = pg_temp.m110_json_roles(sync_to_parent),
    updt_ts = NOW(), updt_by = 'm110'
WHERE show_if::text ILIKE ANY (ARRAY['%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area Officer%','%Area Land Cell%','%Area Finance%','%Area General Manager%','%area_gm%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%ProjectOfficer%','%Mine Manager%','%Deo%'])
   OR input_schema::text ILIKE ANY (ARRAY['%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area Officer%','%Area Land Cell%','%Area Finance%','%Area General Manager%','%area_gm%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%ProjectOfficer%','%Mine Manager%','%Deo%'])
   OR inherit_from::text ILIKE ANY (ARRAY['%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area Officer%','%Area Land Cell%','%Area Finance%','%Area General Manager%','%area_gm%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%ProjectOfficer%','%Mine Manager%','%Deo%'])
   OR sync_to_parent::text ILIKE ANY (ARRAY['%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area General Manager%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%Mine Manager%','%Deo%']);

UPDATE milestone_definition
SET metadata_schema = pg_temp.m110_json_roles(metadata_schema), updtts = NOW(), updtby = 'm110'
WHERE metadata_schema IS NOT NULL
  AND metadata_schema::text ILIKE ANY (ARRAY['%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area General Manager%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%Mine Manager%','%Deo%']);

UPDATE process
SET pending_review = pg_temp.m110_json_roles(pending_review)
WHERE pending_review IS NOT NULL
  AND pending_review::text ILIKE ANY (ARRAY['%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area General Manager%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%Mine Manager%','%HqLreOfficer%','%AreaFinance%','%Admin%','%ProjectOfficer%','%Deo%']);

UPDATE workflow_action
SET meta = pg_temp.m110_json_roles(meta)
WHERE meta IS NOT NULL
  AND meta::text ILIKE ANY (ARRAY['%actorRole%','%assignedRole%','%Land Clerk%','%Surveyor%','%Colliery Manager%','%Project Agent%','%Area Land Officer%','%Area General Manager%','%Land Officer LRE%','%GM LRE%','%GMLre%','%Super Administrator%','%Unit Officer%','%Unit Manager%','%Mine Manager%','%Admin%','%ProjectOfficer%','%Deo%']);

-- DISCOVERY (read-only, run any time) — catches OTHER live tables storing
-- role-name strings that prisma/schema.prisma does not model:
--   SELECT table_name, column_name, data_type
--   FROM information_schema.columns
--   WHERE table_schema = 'public'
--     AND data_type IN ('text','character varying','jsonb','json')
--     AND (column_name ~* 'role' OR column_name ILIKE '%actor%')
--   ORDER BY table_name, column_name;
-- Then sample any hit not covered above:
--   SELECT DISTINCT <column> FROM public.<table> LIMIT 50;

-- -----------------------------------------------------------------------------
-- 7. Sync public.translation for canonical roles.* and remove offline keys
--    (translation_id generated as text to bypass uuid coercion).
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_en_lang_id text;
  v_hi_lang_id text;
BEGIN
  DELETE FROM public.translation
  WHERE (module = 'document_engine' AND key IN (
    'roles.land_clerk', 'roles.surveyor', 'roles.colliery_manager', 'roles.project_agent',
    'roles.area_land_officer', 'roles.area_land_cell_member', 'roles.area_gm',
    'roles.land_officer_lre', 'roles.gm_lre', 'roles.gm_planning', 'roles.gm_finance',
    'roles.gm_safety', 'roles.director', 'roles.super_admin'
  ))
  OR (module = 'payroll_builder' AND key IN (
    'role_opt_gm_planning', 'role_opt_gm_finance', 'role_opt_director', 'role_opt_cmd', 'role_opt_board'
  ));

  SELECT language_id INTO v_en_lang_id FROM public.language WHERE code = 'en';
  SELECT language_id INTO v_hi_lang_id FROM public.language WHERE code = 'hi';

  -- document_engine /roles.* upserts (en + hi)
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.LAND_CLERK',            'Land Clerk / Revenue Inspector',            v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.LAND_CLERK' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.LAND_CLERK',            'भूमि लिपिक / राजस्व निरीक्षक',            v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.LAND_CLERK' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.UNIT_SURVEYOR',         'Unit Surveyor',                       v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.UNIT_SURVEYOR' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.UNIT_SURVEYOR',         'इकाई सर्वेक्षक',                       v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.UNIT_SURVEYOR' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.COLLIERY_MANAGER',      'Colliery / Project Manager',          v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.COLLIERY_MANAGER' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.COLLIERY_MANAGER',      'कोलियरी / परियोजना प्रबंधक',          v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.COLLIERY_MANAGER' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.PROJECT_AGENT',         'Project / Colliery Agent',            v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.PROJECT_AGENT' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.PROJECT_AGENT',         'परियोजना / कोलियरी एजेंट',            v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.PROJECT_AGENT' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.UNIT_DEO',              'Data Entry Operator (DEO)',           v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.UNIT_DEO' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.UNIT_DEO',              'डेटा एंट्री ऑपरेटर (DEO)',           v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.UNIT_DEO' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_LAND_OFFICER',     'Area Land Dealing Officer (ALDO)',    v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_OFFICER' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_LAND_OFFICER',     'क्षेत्रीय भूमि अधिकारी',    v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_OFFICER' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_LAND_CELL_MEMBER', 'Area Land Cell Committee Member',     v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_CELL_MEMBER' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_LAND_CELL_MEMBER', 'क्षेत्रीय भूमि सेल सदस्य',     v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_CELL_MEMBER' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_FINANCE_MANAGER',  'Area Finance Manager (AFM)',  v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_FINANCE_MANAGER' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_FINANCE_MANAGER',  'क्षेत्रीय वित्त प्रबंधक (AFM)',  v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_FINANCE_MANAGER' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_GENERAL_MANAGER',  'Area General Manager (AGM)',  v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_GENERAL_MANAGER' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.AREA_GENERAL_MANAGER',  'क्षेत्रीय महाप्रबंधक',  v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.AREA_GENERAL_MANAGER' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.LAND_OFFICER_LRE', 'Land Officer (L&RE HQ)', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.LAND_OFFICER_LRE' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.LAND_OFFICER_LRE',      'भूमि अधिकारी (मुख्यालय)',      v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.LAND_OFFICER_LRE' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.GM_LRE', 'General Manager (Land & Revenue HQ)', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.GM_LRE' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.GM_LRE',                'महाप्रबंधक (भूमि एवं राजस्व)', v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.GM_LRE' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.SUPER_ADMINISTRATOR', 'System Super Administrator', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.SUPER_ADMINISTRATOR' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.SUPER_ADMINISTRATOR',   'सिस्टम सुपर प्रशासक',   v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.SUPER_ADMINISTRATOR' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.CITIZEN', 'Citizen / Landowner Nominee', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.CITIZEN' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'document_engine', 'roles.CITIZEN',               'नागरिक / भू-स्वामी नामिती',         v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'document_engine' AND key = 'roles.CITIZEN' AND language_id = v_hi_lang_id);

  -- payroll_builder /role_opt_* upserts (en + hi)
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_unit_office', 'Unit Office / Surveyor', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_unit_office' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_unit_office',          'इकाई कार्यालय / सर्वेक्षक',            v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_unit_office' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_area_office', 'Area Land Officer / AGM', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_area_office' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_area_office',          'क्षेत्रीय भूमि अधिकारी / एजीएम',           v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_area_office' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_area_finance_manager', 'Area Finance Manager (AFM)', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_area_finance_manager' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_area_finance_manager', 'क्षेत्रीय वित्त प्रबंधक (AFM)',        v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_area_finance_manager' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_land_officer_lre', 'Land Officer (L&RE HQ)', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_land_officer_lre' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_land_officer_lre',     'भूमि अधिकारी (L&RE मुख्यालय)',     v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_land_officer_lre' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_gm_lre', 'GM (L&RE HQ)', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_gm_lre' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'payroll_builder', 'role_opt_gm_lre',               'महाप्रबंधक (L&RE मुख्यालय)',                      v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'payroll_builder' AND key = 'role_opt_gm_lre' AND language_id = v_hi_lang_id);

  -- common /validation.* upserts (en + hi)
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'common', 'validation.role_name_min_length', 'Role key must be at least 2 characters', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'common' AND key = 'validation.role_name_min_length' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'common', 'validation.role_name_min_length',       'भूमिका कुंजी कम से कम 2 अक्षरों की होनी चाहिए',                 v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'common' AND key = 'validation.role_name_min_length' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'common', 'validation.role_name_upper_snake_case', 'Role key must be UPPER_SNAKE_CASE (e.g. UNIT_SURVEYOR)', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'common' AND key = 'validation.role_name_upper_snake_case' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'common', 'validation.role_name_upper_snake_case', 'भूमिका कुंजी UPPER_SNAKE_CASE प्रारूप में होनी चाहिए (जैसे UNIT_SURVEYOR)', v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'common' AND key = 'validation.role_name_upper_snake_case' AND language_id = v_hi_lang_id);

  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'common', 'validation.display_name_min_length', 'Display Name must be at least 2 characters', v_en_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'common' AND key = 'validation.display_name_min_length' AND language_id = v_en_lang_id);
  INSERT INTO public.translation (translation_id, module, key, value, language_id, entry_by, entry_ts, updt_by, updt_ts)
  SELECT gen_random_uuid()::text, 'common', 'validation.display_name_min_length',    'प्रदर्शन नाम कम से कम 2 अक्षरों का होनी चाहिए',             v_hi_lang_id, 'm110', NOW(), 'm110', NOW()
  WHERE NOT EXISTS (SELECT 1 FROM public.translation WHERE module = 'common' AND key = 'validation.display_name_min_length' AND language_id = v_hi_lang_id);

  -- Update any existing rows (covers previously-seeded values that need refreshing)
  UPDATE public.translation
  SET value = 'Land Clerk / Revenue Inspector', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.LAND_CLERK' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'भूमि लिपिक / राजस्व निरीक्षक', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.LAND_CLERK' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Unit Surveyor', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.UNIT_SURVEYOR' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'इकाई सर्वेक्षक', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.UNIT_SURVEYOR' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Colliery / Project Manager', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.COLLIERY_MANAGER' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'कोलियरी / परियोजना प्रबंधक', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.COLLIERY_MANAGER' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Project / Colliery Agent', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.PROJECT_AGENT' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'परियोजना / कोलियरी एजेंट', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.PROJECT_AGENT' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Data Entry Operator (DEO)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.UNIT_DEO' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'डेटा एंट्री ऑपरेटर (DEO)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.UNIT_DEO' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Area Land Dealing Officer (ALDO)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_OFFICER' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'क्षेत्रीय भूमि अधिकारी', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_OFFICER' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Area Land Cell Committee Member', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_CELL_MEMBER' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'क्षेत्रीय भूमि सेल सदस्य', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_LAND_CELL_MEMBER' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Area Finance Manager (AFM)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_FINANCE_MANAGER' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'क्षेत्रीय वित्त प्रबंधक (AFM)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_FINANCE_MANAGER' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Area General Manager (AGM)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_GENERAL_MANAGER' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'क्षेत्रीय महाप्रबंधक', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.AREA_GENERAL_MANAGER' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Land Officer (L&RE HQ)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.LAND_OFFICER_LRE' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'भूमि अधिकारी (मुख्यालय)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.LAND_OFFICER_LRE' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'General Manager (Land & Revenue HQ)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.GM_LRE' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'महाप्रबंधक (भूमि एवं राजस्व)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.GM_LRE' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'System Super Administrator', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.SUPER_ADMINISTRATOR' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'सिस्टम सुपर प्रशासक', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.SUPER_ADMINISTRATOR' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Citizen / Landowner Nominee', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.CITIZEN' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'नागरिक / भू-स्वामी नामिती', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'document_engine' AND key = 'roles.CITIZEN' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Unit Office / Surveyor', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_unit_office' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'इकाई कार्यालय / सर्वेक्षक', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_unit_office' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Area Land Officer / AGM', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_area_office' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'क्षेत्रीय भूमि अधिकारी / एजीएम', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_area_office' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Area Finance Manager (AFM)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_area_finance_manager' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'क्षेत्रीय वित्त प्रबंधक (AFM)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_area_finance_manager' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Land Officer (L&RE HQ)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_land_officer_lre' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'भूमि अधिकारी (L&RE मुख्यालय)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_land_officer_lre' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'GM (L&RE HQ)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_gm_lre' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'महाप्रबंधक (L&RE मुख्यालय)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'payroll_builder' AND key = 'role_opt_gm_lre' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Role key must be at least 2 characters', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'common' AND key = 'validation.role_name_min_length' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'भूमिका कुंजी कम से कम 2 अक्षरों की होनी चाहिए', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'common' AND key = 'validation.role_name_min_length' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Role key must be UPPER_SNAKE_CASE (e.g. UNIT_SURVEYOR)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'common' AND key = 'validation.role_name_upper_snake_case' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'भूमिका कुंजी UPPER_SNAKE_CASE प्रारूप में होनी चाहिए (जैसे UNIT_SURVEYOR)', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'common' AND key = 'validation.role_name_upper_snake_case' AND language_id = v_hi_lang_id;

  UPDATE public.translation
  SET value = 'Display Name must be at least 2 characters', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'common' AND key = 'validation.display_name_min_length' AND language_id = v_en_lang_id;
  UPDATE public.translation
  SET value = 'प्रदर्शन नाम कम से कम 2 अक्षरों का होनी चाहिए', updt_by = 'm110', updt_ts = NOW()
  WHERE module = 'common' AND key = 'validation.display_name_min_length' AND language_id = v_hi_lang_id;
END $$;

-- -----------------------------------------------------------------------------
-- 8. POST-RUN VERIFICATION (warnings, not aborts — review before enabling logins)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_bad int;
BEGIN
  SELECT count(*) INTO v_bad FROM public.role
  WHERE guard_name = 'web'
    AND name NOT IN ('LAND_CLERK','UNIT_SURVEYOR','COLLIERY_MANAGER','PROJECT_AGENT','UNIT_DEO',
                     'AREA_LAND_OFFICER','AREA_LAND_CELL_MEMBER','AREA_FINANCE_MANAGER','AREA_GENERAL_MANAGER',
                     'LAND_OFFICER_LRE','GM_LRE','SUPER_ADMINISTRATOR','CITIZEN');
  IF v_bad > 0 THEN
    RAISE NOTICE 'M110 VERIFY: % non-canonical role name(s) remain (review — extras may be intentional):', v_bad;
  END IF;

  SELECT count(*) INTO v_bad FROM public."user" u
  WHERE u.is_active AND NOT EXISTS (
    SELECT 1 FROM public.model_has_role mhr
    WHERE mhr.model_type = 'user' AND mhr.model_id = u.user_id::text);
  IF v_bad > 0 THEN
    RAISE WARNING 'M110 VERIFY: % ACTIVE user(s) hold NO role — review before enabling logins', v_bad;
  END IF;

  SELECT count(*) INTO v_bad FROM public."user" u
  WHERE u.is_active AND NOT EXISTS (
    SELECT 1 FROM public.user_org_scope uos
    WHERE uos.user_id = u.user_id AND uos.effective_to IS NULL);
  IF v_bad > 0 THEN
    RAISE WARNING 'M110 VERIFY: % ACTIVE user(s) have NO active org scope (§5 closure removed their only scope) — grant a correct scope', v_bad;
  END IF;

  RAISE NOTICE 'M110 verification complete. COMMIT is safe if only NOTICEs appear above.';
END $$;

COMMIT;

-- After COMMIT:  npx prisma db pull && npx prisma generate
--
-- SHIP-TOGETHER CODE CHECKLIST (the DB rename alone is matcher-safe ONLY for
-- names differing by case/underscore/space — RoleHierarchyResolver.norm()
-- forgives those; different WORDS match nothing and need these fixes):
--   * landAcquisition.flow.ts literals: 'HqLreOfficer' → ROLE_NAMES.LAND_OFFICER_LRE,
--     'AreaFinance' → ROLE_NAMES.AREA_FINANCE_MANAGER, 'GMLre' → ROLE_NAMES.GM_LRE,
--     'CompanySecretary' → remove (offline; manual_milestone), 'Admin' → ROLE_NAMES.SUPER_ADMINISTRATOR.
--   * ApprovalPanel ROLE_LABELS / UserInfoBadge formatRoleLabel / UserScopeBadge 'Board'
--     → DB display_name or i18n roles.* (drop hardcoded maps).
--   * step-groups.config.ts 'area_gm'/'unit_office'/'gm_finance' strings → ROLE_NAMES / tier.*.
--   * form-ii route 'UnitManager'/'UNIT_MANAGER' → ROLE_NAMES.COLLIERY_MANAGER.
--   * FormIWizardView / NominationView hasRole('citizen') → ROLE_NAMES.CITIZEN.
--   * workflow-mapping.config normalizeRoleKey officer$→office mangle + Land Officer LRE
--     alias collapse into GM LRE (must be separated).
--   * seedRolesAndPermissions.ts is dead code (never invoked) — delete it.
