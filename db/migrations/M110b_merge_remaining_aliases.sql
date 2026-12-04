-- =============================================================================
-- M110b_merge_remaining_aliases.sql
--
-- Follow-up to M110: merges remaining non-canonical role names (where the
-- canonical name was already claimed by an earlier rename in the same batch)
-- into their canonical target, preserving pivots, then deletes the legacy row.
--
-- SAFETY: All filters keyed on name/guard_name — never on role_id variables.
-- Idempotent: if the legacy name no longer exists, every statement no-ops.
--
-- MANUAL REVIEW & EXECUTION REQUIRED (psql, single transaction).
-- =============================================================================

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '10min';

-- 0. Pre-flight: report the stragglers so the operator sees exactly what will merge
DO $$
DECLARE
  v_role_name TEXT;
  v_count int := 0;
BEGIN
  RAISE NOTICE 'M110b: merging remaining non-canonical roles:';
  FOR v_role_name IN
    SELECT r0.name FROM public.role r0
    WHERE r0.guard_name = 'web'
      AND r0.name NOT IN ('LAND_CLERK','UNIT_SURVEYOR','COLLIERY_MANAGER','PROJECT_AGENT','UNIT_DEO',
                       'AREA_LAND_OFFICER','AREA_LAND_CELL_MEMBER','AREA_FINANCE_MANAGER','AREA_GENERAL_MANAGER',
                       'LAND_OFFICER_LRE','GM_LRE','SUPER_ADMINISTRATOR','CITIZEN')
    ORDER BY r0.name
  LOOP
    RAISE NOTICE '  - %', v_role_name;
    v_count := v_count + 1;
  END LOOP;
  RAISE NOTICE 'M110b: % role(s) to merge', v_count;
END $$;

-- -----------------------------------------------------------------------------
-- 1. Merge each remaining alias into its canonical target
--    (INSERT ... SELECT pivots from legacy row into canonical row, then DELETE
--    the legacy row). Idempotent: skipped when legacy name no longer exists.
--    Each merge uses a DO block keyed ONLY on name/guard_name.
-- -----------------------------------------------------------------------------

-- Unit Surveyor → UNIT_SURVEYOR
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.role WHERE name = 'Unit Surveyor' AND guard_name = 'web')
     AND EXISTS (SELECT 1 FROM public.role WHERE name = 'UNIT_SURVEYOR' AND guard_name = 'web') THEN
    INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT dst.role_id, src.permission_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
    FROM public.role_has_permission src, public.role dst
    WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Surveyor' AND guard_name = 'web')
      AND dst.name = 'UNIT_SURVEYOR' AND dst.guard_name = 'web'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
    INSERT INTO public.model_has_role (role_id, model_type, model_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT dst.role_id, src.model_type, src.model_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
    FROM public.model_has_role src, public.role dst
    WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Surveyor' AND guard_name = 'web')
      AND dst.name = 'UNIT_SURVEYOR' AND dst.guard_name = 'web'
    ON CONFLICT (role_id, model_type, model_id) DO NOTHING;
    DELETE FROM public.role_has_permission WHERE role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Surveyor' AND guard_name = 'web');
    DELETE FROM public.model_has_role WHERE role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Surveyor' AND guard_name = 'web');
    DELETE FROM public.role WHERE name = 'Unit Surveyor' AND guard_name = 'web';
    RAISE NOTICE 'M110b: merged Unit Surveyor → UNIT_SURVEYOR';
  END IF;
END $$;

-- Unit Officer → UNIT_SURVEYOR
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.role WHERE name = 'Unit Officer' AND guard_name = 'web')
     AND EXISTS (SELECT 1 FROM public.role WHERE name = 'UNIT_SURVEYOR' AND guard_name = 'web') THEN
    INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT dst.role_id, src.permission_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
    FROM public.role_has_permission src, public.role dst
    WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Officer' AND guard_name = 'web')
      AND dst.name = 'UNIT_SURVEYOR' AND dst.guard_name = 'web'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
    INSERT INTO public.model_has_role (role_id, model_type, model_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT dst.role_id, src.model_type, src.model_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
    FROM public.model_has_role src, public.role dst
    WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Officer' AND guard_name = 'web')
      AND dst.name = 'UNIT_SURVEYOR' AND dst.guard_name = 'web'
    ON CONFLICT (role_id, model_type, model_id) DO NOTHING;
    DELETE FROM public.role_has_permission WHERE role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Officer' AND guard_name = 'web');
    DELETE FROM public.model_has_role WHERE role_id = (SELECT role_id FROM public.role WHERE name = 'Unit Officer' AND guard_name = 'web');
    DELETE FROM public.role WHERE name = 'Unit Officer' AND guard_name = 'web';
    RAISE NOTICE 'M110b: merged Unit Officer → UNIT_SURVEYOR';
  END IF;
END $$;

-- Area Officer → AREA_LAND_OFFICER
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.role WHERE name = 'Area Officer' AND guard_name = 'web')
     AND EXISTS (SELECT 1 FROM public.role WHERE name = 'AREA_LAND_OFFICER' AND guard_name = 'web') THEN
    INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT dst.role_id, src.permission_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
    FROM public.role_has_permission src, public.role dst
    WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = 'Area Officer' AND guard_name = 'web')
      AND dst.name = 'AREA_LAND_OFFICER' AND dst.guard_name = 'web'
    ON CONFLICT (role_id, permission_id) DO NOTHING;
    INSERT INTO public.model_has_role (role_id, model_type, model_id, entry_ts, updt_ts, entry_by, updt_by)
    SELECT dst.role_id, src.model_type, src.model_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
    FROM public.model_has_role src, public.role dst
    WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = 'Area Officer' AND guard_name = 'web')
      AND dst.name = 'AREA_LAND_OFFICER' AND dst.guard_name = 'web'
    ON CONFLICT (role_id, model_type, model_id) DO NOTHING;
    DELETE FROM public.role_has_permission WHERE role_id = (SELECT role_id FROM public.role WHERE name = 'Area Officer' AND guard_name = 'web');
    DELETE FROM public.model_has_role WHERE role_id = (SELECT role_id FROM public.role WHERE name = 'Area Officer' AND guard_name = 'web');
    DELETE FROM public.role WHERE name = 'Area Officer' AND guard_name = 'web';
    RAISE NOTICE 'M110b: merged Area Officer → AREA_LAND_OFFICER';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Merge any OTHER remaining non-canonical roles (case-insensitive fuzzy match
--    against the canonical set via normalized comparison — norm() style:
--    strip [-_\s], lowercase). This catches stragglers not covered above.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_role_name TEXT;
  v_canonical TEXT;
  v_norm TEXT;
BEGIN
  FOR v_role_name IN
    SELECT r0.name::text FROM public.role r0
    WHERE r0.guard_name = 'web'
      AND r0.name NOT IN ('LAND_CLERK','UNIT_SURVEYOR','COLLIERY_MANAGER','PROJECT_AGENT','UNIT_DEO',
                       'AREA_LAND_OFFICER','AREA_LAND_CELL_MEMBER','AREA_FINANCE_MANAGER','AREA_GENERAL_MANAGER',
                       'LAND_OFFICER_LRE','GM_LRE','SUPER_ADMINISTRATOR','CITIZEN')
  LOOP
    v_norm := LOWER(REGEXP_REPLACE(v_role_name, '[-_\s]+', '', 'g'));
    v_canonical := CASE v_norm
      WHEN 'landclerk'           THEN 'LAND_CLERK'
      WHEN 'unitsurveyor'        THEN 'UNIT_SURVEYOR'
      WHEN 'surveyor'            THEN 'UNIT_SURVEYOR'
      WHEN 'unitofficer'         THEN 'UNIT_SURVEYOR'
      WHEN 'collierymanager'     THEN 'COLLIERY_MANAGER'
      WHEN 'projectagent'        THEN 'PROJECT_AGENT'
      WHEN 'unitdeo'             THEN 'UNIT_DEO'
      WHEN 'deo'                 THEN 'UNIT_DEO'
      WHEN 'arealandofficer'     THEN 'AREA_LAND_OFFICER'
      WHEN 'areaofficer'         THEN 'AREA_LAND_OFFICER'
      WHEN 'arealandcellmember'  THEN 'AREA_LAND_CELL_MEMBER'
      WHEN 'areafinancemanager'  THEN 'AREA_FINANCE_MANAGER'
      WHEN 'areageneralmanager'  THEN 'AREA_GENERAL_MANAGER'
      WHEN 'areagm'              THEN 'AREA_GENERAL_MANAGER'
      WHEN 'landofficerlre'      THEN 'LAND_OFFICER_LRE'
      WHEN 'gmlre'               THEN 'GM_LRE'
      WHEN 'superadministrator'  THEN 'SUPER_ADMINISTRATOR'
      WHEN 'superadmin'          THEN 'SUPER_ADMINISTRATOR'
      WHEN 'citizen'             THEN 'CITIZEN'
      ELSE NULL
    END;

    IF v_canonical IS NOT NULL AND EXISTS (SELECT 1 FROM public.role WHERE name = v_canonical AND guard_name = 'web') THEN
      -- All filters keyed on name/guard_name — never on role_id variables
      INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts, entry_by, updt_by)
      SELECT dst.role_id, src.permission_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
      FROM public.role_has_permission src, public.role dst
      WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = v_role_name AND guard_name = 'web')
        AND dst.name = v_canonical AND dst.guard_name = 'web'
      ON CONFLICT (role_id, permission_id) DO NOTHING;
      INSERT INTO public.model_has_role (role_id, model_type, model_id, entry_ts, updt_ts, entry_by, updt_by)
      SELECT dst.role_id, src.model_type, src.model_id, src.entry_ts, NOW(), COALESCE(src.entry_by,'m110b'), 'm110b'
      FROM public.model_has_role src, public.role dst
      WHERE src.role_id = (SELECT role_id FROM public.role WHERE name = v_role_name AND guard_name = 'web')
        AND dst.name = v_canonical AND dst.guard_name = 'web'
      ON CONFLICT (role_id, model_type, model_id) DO NOTHING;
      DELETE FROM public.role_has_permission WHERE role_id = (SELECT role_id FROM public.role WHERE name = v_role_name AND guard_name = 'web');
      DELETE FROM public.model_has_role WHERE role_id = (SELECT role_id FROM public.role WHERE name = v_role_name AND guard_name = 'web');
      DELETE FROM public.role WHERE name = v_role_name AND guard_name = 'web';
      RAISE NOTICE 'M110b: merged % → %', v_role_name, v_canonical;
    ELSE
      RAISE NOTICE 'M110b: KEPT % (no canonical match — review manually)', v_role_name;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 3. POST-RUN VERIFICATION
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
    RAISE WARNING 'M110b VERIFY: % non-canonical role name(s) still remain — review', v_bad;
  ELSE
    RAISE NOTICE 'M110b VERIFY: 0 non-canonical roles — canonical set is clean';
  END IF;

  SELECT count(*) INTO v_bad FROM public."user" u
  WHERE u.is_active AND NOT EXISTS (
    SELECT 1 FROM public.model_has_role mhr
    WHERE mhr.model_type = 'user' AND mhr.model_id = u.user_id::text);
  IF v_bad > 0 THEN
    RAISE WARNING 'M110b VERIFY: % ACTIVE user(s) hold NO role', v_bad;
  END IF;
END $$;

COMMIT;

-- After COMMIT:  npx prisma db pull && npx prisma generate
