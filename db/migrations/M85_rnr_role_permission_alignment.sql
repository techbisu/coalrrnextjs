-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M85: R&R ASSET PROPOSAL (M07) RBAC ROLE-PERMISSION ALIGNMENT
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: M07 R&R Asset Proposal access alignment for Unit, Area, and HQ roles.
--
-- PROBLEM:
--   1. Navigation bar (src/lib/constants/navigation.ts) guards M07 with
--      canonical requiredPermission 'rnr.view'.
--   2. In PostgreSQL public.role_has_permission, Unit Officer and operational
--      unit roles ('Surveyor', 'Land Clerk', 'Colliery Manager', 'Project Agent')
--      lacked 'rnr.view', 'rnr.create', and 'rnr.assemble'.
--   3. Area roles lacked 'rnr.view' and 'rnr.area_vet'.
--   4. HQ roles lacked 'rnr.view', 'rnr.hq_vet', and 'rnr.award.publish'.
--
-- DISPOSITION:
--   - Ensure canonical 'rnr.*' permissions exist in public.permission.
--   - Grant 'rnr.view', 'rnr.create', and 'rnr.assemble' to Unit roles.
--   - Grant 'rnr.view' and 'rnr.area_vet' to Area roles.
--   - Grant 'rnr.view', 'rnr.create', 'rnr.hq_vet', and 'rnr.award.publish' to HQ and Executive roles.
--   - Grant 'rnr.view' to Deo role.
--   - Idempotent (ON CONFLICT DO NOTHING).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Ensure all canonical R&R permissions are registered
INSERT INTO public.permission (permission_id, name, display_name, description, module, guard_name, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(), 'rnr.view',          'R&R View',          'View R&R asset proposals & entitlements',               'RNR', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'rnr.create',        'R&R Create',        'Create draft R&R asset proposal',                       'RNR', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'rnr.assemble',      'R&R Line Assembly', 'Assemble entitlement lines and allocate colony plots',   'RNR', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'rnr.area_vet',      'R&R Area Vetting',  'Area Office vetting and verification of R&R proposal',   'RNR', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'rnr.hq_vet',        'R&R HQ Vetting',    'HQ review and verification of R&R proposal',             'RNR', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'rnr.award.publish', 'R&R Award Publish', 'Publish approved statutory R&R award',                   'RNR', 'web', NOW(), NOW())
ON CONFLICT (name, guard_name) DO UPDATE
  SET module = EXCLUDED.module,
      updt_ts = NOW();

-- 2. Grant R&R view, create, and assemble permissions to Unit Roles
-- Roles: 'Unit Officer', 'Land Clerk', 'Surveyor', 'Colliery Manager', 'Project Agent'
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm85-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Unit Officer', 'Land Clerk', 'Surveyor', 'Colliery Manager', 'Project Agent')
  AND p.name IN (
    'rnr.view',
    'rnr.create',
    'rnr.assemble'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 3. Grant R&R view and area vetting permissions to Area Roles
-- Roles: 'Area Land Officer', 'Area General Manager', 'Area Land Cell Member', 'Area Officer', 'Area Finance Manager'
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm85-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Area Land Officer', 'Area General Manager', 'Area Land Cell Member', 'Area Officer', 'Area Finance Manager')
  AND p.name IN (
    'rnr.view',
    'rnr.area_vet'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 4. Grant R&R view, create, HQ vetting, and award publish permissions to HQ and Apex Roles
-- Roles: 'Land Officer LRE', 'GM LRE', 'GM Planning', 'GM Finance', 'GM Safety', 'Director'
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm85-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Land Officer LRE', 'GM LRE', 'GM Planning', 'GM Finance', 'GM Safety', 'Director')
  AND p.name IN (
    'rnr.view',
    'rnr.create',
    'rnr.hq_vet',
    'rnr.award.publish'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 5. Grant R&R view to DEO role
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm85-migration', NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name = 'Deo'
  AND p.name = 'rnr.view'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 6. Verification Assertions
DO $$
DECLARE
  v_unit_officer_missing INT;
  v_surveyor_missing INT;
  v_area_missing INT;
  v_hq_missing INT;
BEGIN
  SELECT COUNT(*) INTO v_unit_officer_missing
  FROM public.role r
  WHERE r.name = 'Unit Officer'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'rnr.view'
    );
  IF v_unit_officer_missing > 0 THEN
    RAISE EXCEPTION 'M85 ASSERTION FAILED: Unit Officer missing rnr.view grant';
  END IF;

  SELECT COUNT(*) INTO v_surveyor_missing
  FROM public.role r
  WHERE r.name = 'Surveyor'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'rnr.view'
    );
  IF v_surveyor_missing > 0 THEN
    RAISE EXCEPTION 'M85 ASSERTION FAILED: Surveyor missing rnr.view grant';
  END IF;

  SELECT COUNT(*) INTO v_area_missing
  FROM public.role r
  WHERE r.name = 'Area Land Officer'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'rnr.area_vet'
    );
  IF v_area_missing > 0 THEN
    RAISE EXCEPTION 'M85 ASSERTION FAILED: Area Land Officer missing rnr.area_vet grant';
  END IF;

  SELECT COUNT(*) INTO v_hq_missing
  FROM public.role r
  WHERE r.name = 'GM LRE'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'rnr.hq_vet'
    );
  IF v_hq_missing > 0 THEN
    RAISE EXCEPTION 'M85 ASSERTION FAILED: GM LRE missing rnr.hq_vet grant';
  END IF;

  RAISE NOTICE 'M85: R&R Asset Proposal (M07) RBAC role-permission alignment verified successfully.';
END $$;

COMMIT;

