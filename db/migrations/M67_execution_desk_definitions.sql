-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M67: EXECUTION-LEG DESK DEFINITIONS (DP/RFCTLARR post-sanction)
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: M2 readiness mission (Phase G walk finding — production config gap).
--
-- MEASURED STATE (live catalog probe, 2026-10-01):
--   10 execution-leg step groups anchored to FSM states by M59 have NO
--   process_step_definition rows:
--     DP:          DP_DOCKET_ISSUED, DP_NEGOTIATION, DP_RATE_FINALIZATION,
--                  DP_DEED_EXECUTION, DP_COMPENSATION, DP_MUTATION
--     RFCTLARR:    RFCTLARR_STATE_LA_APP, RFCTLARR_COST_DEPOSIT,
--                  RFCTLARR_SEC19_NOTIFICATION, RFCTLARR_MUTATION
--
-- IMPACT: TransitionRouter.resolveRoute throws
--   "target group '<group>' has no step definitions with required_role
--    (config defect, BR-21)"
-- for every forward INTO these states — the DP deed chain and the RFCTLARR
-- statutory chain are unreachable through the API.
--
-- DISPOSITION (BR-23): each bare group gets ONE execution desk —
--   required_role = 'Land Officer LRE' (HQ tier: holds tier.hq_office per
--   probe → router scopes HQ desks unscoped; LRE owns post-sanction
--   execution under the CIL org model).
--
-- Idempotent (NOT EXISTS guard); fail-visible (BR-9). Review before run.
-- Mirror: prisma/seed/m2_walk.seed.ts seeds the same rows so the walk world
-- boots before this file is executed in shared environments.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

INSERT INTO public.process_step_definition
  (id, group_id, step_key, step_label, step_order, required_role, is_mandatory, task_type, entry_by, entry_ts, updt_by, updt_ts)
SELECT
  gen_random_uuid(), psg.id, psg.group_code || '_EXEC', psg.group_label || ' — execution desk',
  1, 'Land Officer LRE', true, 'REVIEW', 'm63-migration', NOW(), 'm63-migration', NOW()
FROM public.process_step_group psg
WHERE psg.process_code = 'LAND_SCHEDULE'
  AND psg.is_active = true
  AND psg.group_code IN (
    'DP_DOCKET_ISSUED', 'DP_NEGOTIATION', 'DP_RATE_FINALIZATION', 'DP_DEED_EXECUTION',
    'DP_COMPENSATION', 'DP_MUTATION',
    'RFCTLARR_STATE_LA_APP', 'RFCTLARR_COST_DEPOSIT', 'RFCTLARR_SEC19_NOTIFICATION', 'RFCTLARR_MUTATION'
  )
  AND NOT EXISTS (SELECT 1 FROM public.process_step_definition psd WHERE psd.group_id = psg.id);

DO $$
DECLARE
  v_bare INT;
BEGIN
  -- A1: no bare execution groups remain.
  SELECT COUNT(*) INTO v_bare
  FROM public.process_step_group psg
  WHERE psg.process_code = 'LAND_SCHEDULE' AND psg.is_active = true
    AND psg.group_code IN (
      'DP_DOCKET_ISSUED', 'DP_NEGOTIATION', 'DP_RATE_FINALIZATION', 'DP_DEED_EXECUTION',
      'DP_COMPENSATION', 'DP_MUTATION',
      'RFCTLARR_STATE_LA_APP', 'RFCTLARR_COST_DEPOSIT', 'RFCTLARR_SEC19_NOTIFICATION', 'RFCTLARR_MUTATION'
    )
    AND NOT EXISTS (SELECT 1 FROM public.process_step_definition psd WHERE psd.group_id = psg.id);
  IF v_bare > 0 THEN
    RAISE EXCEPTION 'M63 ASSERTION FAILED: % execution groups still have no step definitions', v_bare;
  END IF;

  -- A2: the desk owner is tier-scoped (BR-23).
  IF NOT EXISTS (
    SELECT 1 FROM public.role r
    JOIN public.role_has_permission rhp ON rhp.role_id = r.role_id
    JOIN public.permission p ON p.permission_id = rhp.permission_id
    WHERE r.name = 'Land Officer LRE' AND p.name = 'tier.hq_office'
  ) THEN
    RAISE EXCEPTION 'M63 ASSERTION FAILED: Land Officer LRE holds no tier.hq_office (BR-23)';
  END IF;

  RAISE NOTICE 'M63 OK: execution desks seeded (Land Officer LRE, HQ tier) on 10 DP/RFCTLARR execution groups.';
END $$;

COMMIT;
