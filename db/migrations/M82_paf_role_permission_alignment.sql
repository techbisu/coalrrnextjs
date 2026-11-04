-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M82: PAF CENSUS (M06) RBAC ROLE-PERMISSION ALIGNMENT
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: M06 PAF Census access alignment for Unit and Area operational roles.
--
-- PROBLEM:
--   1. Navigation bar (src/lib/constants/navigation.ts) guarded M06 with
--      non-existent 'census.view' instead of canonical 'paf.view'.
--   2. In PostgreSQL public.role_has_permission, unit operational roles
--      ('Surveyor', 'Land Clerk', 'Colliery Manager', 'Project Agent') and
--      area operational roles lacked 'paf.view' grants.
--
-- DISPOSITION:
--   - Ensure canonical 'paf.view' and operational PAF permissions exist in public.permission.
--   - Grant 'paf.view' and unit PAF permissions to Unit Officer and operational unit roles.
--   - Grant 'paf.view' and area PAF verification permissions to Area roles.
--   - Grant 'paf.view' to HQ and Executive roles.
--   - Idempotent (ON CONFLICT DO NOTHING).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Ensure all canonical PAF permissions are registered
INSERT INTO public.permission (permission_id, name, display_name, description, module, guard_name, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(), 'paf.view',                'PAF View',                'View PAF families',                 'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.create',              'PAF Create',              'Register new PAF family',           'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.edit',                'PAF Edit',                'Edit draft PAF family records',     'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.delete',              'PAF Delete',              'Delete draft PAF family records',   'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.census',              'PAF Census Operation',    'Conduct PAF census field survey',   'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.verify',              'PAF Verify',              'Verify PAF PAN & assets',           'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.lock',                'PAF Lock',                'Lock census record',                'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.file.workspace.view', 'PAF File View',           'View PAF family files',             'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.file.workspace.upload','PAF File Upload',        'Upload PAF family files',           'PAF_CENSUS', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'paf.file.workspace.unlink','PAF File Unlink',        'Unlink PAF family files',           'PAF_CENSUS', 'web', NOW(), NOW())
ON CONFLICT (name, guard_name) DO UPDATE
  SET module = EXCLUDED.module,
      updt_ts = NOW();

-- 2. Grant PAF view and operator permissions to Unit Roles
-- Roles: 'Unit Officer', 'Land Clerk', 'Surveyor', 'Colliery Manager', 'Project Agent'
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm82-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Unit Officer', 'Land Clerk', 'Surveyor', 'Colliery Manager', 'Project Agent')
  AND p.name IN (
    'paf.view',
    'paf.create',
    'paf.edit',
    'paf.census',
    'paf.file.workspace.view',
    'paf.file.workspace.upload'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 3. Grant PAF view and verification permissions to Area Roles
-- Roles: 'Area Land Officer', 'Area General Manager', 'Area Land Cell Member', 'Area Officer'
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm82-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Area Land Officer', 'Area General Manager', 'Area Land Cell Member', 'Area Officer')
  AND p.name IN (
    'paf.view',
    'paf.verify',
    'paf.file.workspace.view',
    'paf.file.workspace.upload'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 4. Grant PAF view and lock/oversight permissions to HQ and Apex Roles
-- Roles: 'Land Officer LRE', 'GM LRE', 'GM Planning', 'GM Finance', 'Director'
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm82-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Land Officer LRE', 'GM LRE', 'GM Planning', 'GM Finance', 'Director')
  AND p.name IN (
    'paf.view',
    'paf.lock',
    'paf.file.workspace.view',
    'paf.file.workspace.upload'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 5. Verification Assertions
DO $$
DECLARE
  v_unit_officer_missing INT;
  v_surveyor_missing INT;
BEGIN
  SELECT COUNT(*) INTO v_unit_officer_missing
  FROM public.role r
  WHERE r.name = 'Unit Officer'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'paf.view'
    );
  IF v_unit_officer_missing > 0 THEN
    RAISE EXCEPTION 'M82 ASSERTION FAILED: Unit Officer missing paf.view grant';
  END IF;

  SELECT COUNT(*) INTO v_surveyor_missing
  FROM public.role r
  WHERE r.name = 'Surveyor'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'paf.view'
    );
  IF v_surveyor_missing > 0 THEN
    RAISE EXCEPTION 'M82 ASSERTION FAILED: Surveyor missing paf.view grant';
  END IF;
END $$;

COMMIT;
