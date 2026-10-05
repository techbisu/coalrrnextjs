-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M66: BR-23 DESK-TIER COMPLETENESS — 'Unit Surveyor' tier grant
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: M2 readiness mission (Phase G walk finding — production config gap).
--
-- MEASURED STATE (live catalog probe, 2026-10-01):
--   'Unit Surveyor' is a desk role (process_step_definition.required_role) on:
--     - CBA_CROSS_COLLIERY      (CrossCollieryVerification — the Form-VII leg)
--     - DP_PREPARATION          (Drafting)
--     - RFCTLARR_PREPARATION    (Drafting)
--   but the role holds ZERO tier.* permissions, while every other desk role
--   (Land Clerk, Colliery Manager, Project Agent, Area Land Officer, GM *,
--   Area Land Cell Member, Area General Manager) holds at least one.
--
-- IMPACT: TransitionRouter.resolveRoute throws
--   "role 'Unit Surveyor' holds no tier.* permission (BR-23)"
-- for every route whose target group lists a Unit Surveyor desk — forward
-- routing 500s on all three machines (CBA cross-colliery, DP/RF drafting).
--
-- DISPOSITION (BR-23: tier membership is a DB-seeded permission):
--   Grant tier.unit_office to 'Unit Surveyor' (a unit-tier desk role by
--   designation: surveyors work the entity's own mine, SAME_TIER scoping).
--   NOTE: prisma/seed/m2_walk.seed.ts carries the same grant so the walk
--   world boots before this file is executed in shared environments.
--
-- Idempotent; fail-visible (BR-9). Review before manual execution.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm62-migration', NOW(), NOW()
FROM public.role r
JOIN public.permission p ON p.name = 'tier.unit_office'
WHERE r.name = 'Unit Surveyor'
ON CONFLICT DO NOTHING;

DO $$
DECLARE
  v_missing INT;
BEGIN
  SELECT COUNT(*) INTO v_missing
  FROM public.role r
  WHERE r.name = 'Unit Surveyor'
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE rhp.role_id = r.role_id AND p.name = 'tier.unit_office'
    );
  IF v_missing > 0 THEN
    RAISE EXCEPTION 'M62 ASSERTION FAILED: Unit Surveyor still holds no tier.unit_office grant';
  END IF;

  -- A2: BR-23 completeness — every LAND_SCHEDULE desk role holds ≥1 tier.*.
  IF EXISTS (
    SELECT 1
    FROM public.process_step_definition psd
    JOIN public.process_step_group psg ON psg.id = psd.group_id
    WHERE psd.required_role IS NOT NULL AND psg.is_active = true AND psg.process_code = 'LAND_SCHEDULE'
      AND NOT EXISTS (
        SELECT 1 FROM public.role r
        JOIN public.role_has_permission rhp ON rhp.role_id = r.role_id
        JOIN public.permission p ON p.permission_id = rhp.permission_id
        WHERE r.name = psd.required_role AND p.name LIKE 'tier.%'
      )
  ) THEN
    RAISE EXCEPTION 'M62 ASSERTION FAILED: a LAND_SCHEDULE desk role still holds no tier.* permission (BR-23)';
  END IF;

  RAISE NOTICE 'M62 OK: Unit Surveyor granted tier.unit_office; every LAND_SCHEDULE desk role now tier-scoped (BR-23).';
END $$;

COMMIT;
