-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M117: DIRECT PURCHASE (LAND_SCHEDULE_DP) MILESTONE ALIGNMENT & DEPS
-- ═══════════════════════════════════════════════════════════════════════════
-- OBJECTIVE (Phase 17 Plan 17.01 — D9):
--   1. Ensure master.app_modules contains canonical Land Acquisition workflow
--      machine codes (LAND_SCHEDULE_CBA, LAND_SCHEDULE_DP, LAND_SCHEDULE_RFCTLARR).
--   2. Upsert/activate the 5 canonical LAND_SCHEDULE_DP milestone definitions
--      (DP_DOCKET_ISSUED, SALE_DEED_REGISTRATION, DP_DEED_EXECUTED,
--       DP_COMPENSATION_PAID, DP_MUTATION_COMPLETE) with entity_type =
--      'acq_land_schedule' and is_active = true, preserving exact count = 5
--      enforced by tests/unit/config/config-consistency.test.ts.
--   3. Upsert idempotent public.milestone_dependency edges for DP:
--      - DP_DEED_EXECUTED      -> requires DP_DOCKET_ISSUED
--      - DP_COMPENSATION_PAID  -> requires DP_DEED_EXECUTED
--      - DP_MUTATION_COMPLETE  -> requires DP_COMPENSATION_PAID
--   4. Assert zero rows remain with generic module_code = 'LAND_SCHEDULE' and
--      fail visibly if any pre- or post-condition fails.
--
-- EXECUTION PROTOCOL (DEC-1):
--   Data/config migration ONLY (no DDL schema changes).
--   DO NOT auto-execute via `prisma migrate dev`. Review manually & execute
--   directly in PostgreSQL, then verify `config-consistency.test.ts`.
--
-- IDEMPOTENCY:
--   Safe to execute repeatedly (ON CONFLICT DO NOTHING / DO UPDATE).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 0. PRE-FLIGHT CHECKS
-- ───────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'master' AND table_name = 'app_modules'
  ) THEN
    RAISE EXCEPTION 'M117 pre-flight failed: master.app_modules table does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'milestone_definition'
  ) THEN
    RAISE EXCEPTION 'M117 pre-flight failed: public.milestone_definition table does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'milestone_dependency'
  ) THEN
    RAISE EXCEPTION 'M117 pre-flight failed: public.milestone_dependency table does not exist';
  END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. ENSURE CANONICAL LAND ACQUISITION MODULES IN master.app_modules
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO master.app_modules (
  module_code,
  name,
  description,
  is_active,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
VALUES
  (
    'LAND_SCHEDULE_CBA',
    'Land Acquisition (CBA Act)',
    'CBA (A&D) Act 1957 Land Acquisition workflow machine',
    true,
    NOW(),
    NOW(),
    'm117-migration',
    'm117-migration'
  ),
  (
    'LAND_SCHEDULE_DP',
    'Land Acquisition (Direct Purchase)',
    'Direct Purchase Land Acquisition workflow machine',
    true,
    NOW(),
    NOW(),
    'm117-migration',
    'm117-migration'
  ),
  (
    'LAND_SCHEDULE_RFCTLARR',
    'Land Acquisition (RFCTLARR)',
    'RFCTLARR Act 2013 Land Acquisition workflow machine',
    true,
    NOW(),
    NOW(),
    'm117-migration',
    'm117-migration'
  )
ON CONFLICT (module_code) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. ALIGN & UPSERT 5 CANONICAL LAND_SCHEDULE_DP MILESTONE DEFINITIONS
-- ───────────────────────────────────────────────────────────────────────────
-- If any DP milestone code still carries generic module_code = 'LAND_SCHEDULE'
-- without an existing 'LAND_SCHEDULE_DP' row, re-assign it cleanly first.
UPDATE public.milestone_definition md
SET
  module_code = 'LAND_SCHEDULE_DP',
  entity_type = 'acq_land_schedule',
  is_active = true,
  updt_ts = EXTRACT(EPOCH FROM NOW())::BIGINT,
  updt_by = 'm117-migration'
WHERE md.module_code = 'LAND_SCHEDULE'
  AND md.milestone_code IN (
    'DP_DOCKET_ISSUED',
    'SALE_DEED_REGISTRATION',
    'DP_DEED_EXECUTED',
    'DP_COMPENSATION_PAID',
    'DP_MUTATION_COMPLETE'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.milestone_definition existing_dp
    WHERE existing_dp.module_code = 'LAND_SCHEDULE_DP'
      AND existing_dp.milestone_code = md.milestone_code
  );

INSERT INTO public.milestone_definition (
  id,
  module_code,
  milestone_code,
  name,
  description,
  entity_type,
  is_active,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
VALUES
  (
    gen_random_uuid(),
    'LAND_SCHEDULE_DP',
    'DP_DOCKET_ISSUED',
    'DP Docket Issued',
    'Direct Purchase negotiation docket authorized',
    'acq_land_schedule',
    true,
    NOW(),
    EXTRACT(EPOCH FROM NOW())::BIGINT,
    'm117-migration',
    'm117-migration'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE_DP',
    'SALE_DEED_REGISTRATION',
    'Sale Deed Registration',
    'Sale deed presented and registered at Sub-Registrar office',
    'acq_land_schedule',
    true,
    NOW(),
    EXTRACT(EPOCH FROM NOW())::BIGINT,
    'm117-migration',
    'm117-migration'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE_DP',
    'DP_DEED_EXECUTED',
    'Deed Executed & Registered',
    'Registered sale deed executed — triggers baseline freeze & M3 claim window',
    'acq_land_schedule',
    true,
    NOW(),
    EXTRACT(EPOCH FROM NOW())::BIGINT,
    'm117-migration',
    'm117-migration'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE_DP',
    'DP_COMPENSATION_PAID',
    'DP Compensation Paid',
    'Negotiated purchase consideration disbursed to landowner',
    'acq_land_schedule',
    true,
    NOW(),
    EXTRACT(EPOCH FROM NOW())::BIGINT,
    'm117-migration',
    'm117-migration'
  ),
  (
    gen_random_uuid(),
    'LAND_SCHEDULE_DP',
    'DP_MUTATION_COMPLETE',
    'DP Mutation Complete',
    'Revenue record mutation completed in ECL name',
    'acq_land_schedule',
    true,
    NOW(),
    EXTRACT(EPOCH FROM NOW())::BIGINT,
    'm117-migration',
    'm117-migration'
  )
ON CONFLICT (module_code, milestone_code) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  entity_type = 'acq_land_schedule',
  is_active = true,
  updt_ts = EXTRACT(EPOCH FROM NOW())::BIGINT,
  updt_by = 'm117-migration';

-- ───────────────────────────────────────────────────────────────────────────
-- 3. UPSERT IDEMPOTENT DP MILESTONE DEPENDENCY EDGES
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.milestone_dependency (
  id,
  milestone_id,
  required_milestone_id,
  condition_type,
  is_required,
  entry_ts,
  updt_ts,
  entry_by,
  updt_by
)
SELECT
  gen_random_uuid(),
  md.id,
  pre.id,
  'REQUIRED',
  true,
  EXTRACT(EPOCH FROM NOW())::BIGINT,
  EXTRACT(EPOCH FROM NOW())::BIGINT,
  'm117-migration',
  'm117-migration'
FROM (
  VALUES
    ('DP_DEED_EXECUTED',     'DP_DOCKET_ISSUED'),
    ('DP_COMPENSATION_PAID', 'DP_DEED_EXECUTED'),
    ('DP_MUTATION_COMPLETE', 'DP_COMPENSATION_PAID')
) AS edges(milestone_code, required_code)
JOIN public.milestone_definition md
  ON md.module_code = 'LAND_SCHEDULE_DP'
 AND md.milestone_code = edges.milestone_code
JOIN public.milestone_definition pre
  ON pre.module_code = 'LAND_SCHEDULE_DP'
 AND pre.milestone_code = edges.required_code
ON CONFLICT (milestone_id, required_milestone_id) DO NOTHING;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. POST-CONDITION VERIFICATION (FAIL VISIBLE)
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_generic_count INTEGER;
  v_dp_total_count INTEGER;
  v_dp_active_count INTEGER;
  v_dep_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_generic_count
  FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE';

  IF v_generic_count <> 0 THEN
    RAISE EXCEPTION 'M117 verification failed: % rows still have generic module_code = ''LAND_SCHEDULE''', v_generic_count;
  END IF;

  SELECT COUNT(*) INTO v_dp_total_count
  FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE_DP';

  SELECT COUNT(*) INTO v_dp_active_count
  FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE_DP'
    AND entity_type = 'acq_land_schedule'
    AND is_active = true
    AND milestone_code IN (
      'DP_DOCKET_ISSUED',
      'SALE_DEED_REGISTRATION',
      'DP_DEED_EXECUTED',
      'DP_COMPENSATION_PAID',
      'DP_MUTATION_COMPLETE'
    );

  IF v_dp_total_count <> 5 OR v_dp_active_count <> 5 THEN
    RAISE EXCEPTION 'M117 verification failed: expected exactly 5 active acq_land_schedule rows in LAND_SCHEDULE_DP, found total=% active=%', v_dp_total_count, v_dp_active_count;
  END IF;

  SELECT COUNT(*) INTO v_dep_count
  FROM public.milestone_dependency dep
  JOIN public.milestone_definition md ON md.id = dep.milestone_id
  JOIN public.milestone_definition pre ON pre.id = dep.required_milestone_id
  WHERE md.module_code = 'LAND_SCHEDULE_DP'
    AND pre.module_code = 'LAND_SCHEDULE_DP'
    AND (
      (md.milestone_code = 'DP_DEED_EXECUTED' AND pre.milestone_code = 'DP_DOCKET_ISSUED') OR
      (md.milestone_code = 'DP_COMPENSATION_PAID' AND pre.milestone_code = 'DP_DEED_EXECUTED') OR
      (md.milestone_code = 'DP_MUTATION_COMPLETE' AND pre.milestone_code = 'DP_COMPENSATION_PAID')
    );

  IF v_dep_count <> 3 THEN
    RAISE EXCEPTION 'M117 verification failed: expected 3 DP milestone_dependency edges, found %', v_dep_count;
  END IF;

  RAISE NOTICE 'M117 PASSED: 5 canonical LAND_SCHEDULE_DP milestones, 3 dependency edges, 0 generic LAND_SCHEDULE rows.';
END $$;

COMMIT;
