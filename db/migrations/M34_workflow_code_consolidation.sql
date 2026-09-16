-- ═══════════════════════════════════════════════════════════════════════════
-- M34: Workflow-code namespace consolidation — verification & hardening
-- ═══════════════════════════════════════════════════════════════════════════
-- Canonical decision: the LAND_SCHEDULE state machines are keyed by MODE NAME —
--   LAND_SCHEDULE_CBA (mode 1) · LAND_SCHEDULE_RFCTLARR (mode 2) ·
--   LAND_SCHEDULE_DP (modes 3–6) — seeded exclusively by
--   db/migrations/M32_FINAL_m2_land_acquisition.sql.
--
-- Status at authoring time (live-DB census): ALREADY CONSISTENT —
--   workflow_states holds exactly CBA(23)/DP(19)/RFCTLARR(17) machines,
--   acq_proposal.workflow_code is backfilled (3 × CBA, 3 × DP),
--   and ZERO LAND_SCHEDULE_1/2/6 rows exist anywhere. This file is therefore
--   defensive: it repairs any drift (e.g. restored-from-backup rows) and
--   asserts the invariants the application resolver now relies on.
--
-- RUN ORDER (manual execution — never auto-run):
--   1. M33_initial_phase_flags.sql        (still pending — initial_phase_cd)
--   2. npx prisma db pull && npx prisma generate
--   3. THIS FILE
--   4. npm run seed  (seed no longer writes workflow_states/transitions)
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Defensive backfill: modes 3–5 ride the DP machine ──────────────────
-- M32 FINAL's backfill covered modes 1/2/6. Any proposal later created on
-- modes 3/4/5 (govt transfer / lease / forest diversion) resolves to
-- LAND_SCHEDULE_DP by resolveWorkflowCode(); sync the stored column to match.
UPDATE acquisition.acq_proposal
SET workflow_code = 'LAND_SCHEDULE_DP'
WHERE acq_mode_id IN (3, 4, 5)
  AND (workflow_code IS NULL OR workflow_code = '' OR workflow_code NOT IN
       ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR'));

-- Also heal any mode 1/2/6 row that drifted to a non-canonical code
-- (e.g. legacy LAND_SCHEDULE_1/2/6 restored from an old backup).
UPDATE acquisition.acq_proposal ap
SET workflow_code = CASE ap.acq_mode_id
  WHEN 1 THEN 'LAND_SCHEDULE_CBA'
  WHEN 2 THEN 'LAND_SCHEDULE_RFCTLARR'
  WHEN 3 THEN 'LAND_SCHEDULE_DP'
  WHEN 4 THEN 'LAND_SCHEDULE_DP'
  WHEN 5 THEN 'LAND_SCHEDULE_DP'
  WHEN 6 THEN 'LAND_SCHEDULE_DP'
END
WHERE ap.acq_mode_id IN (1, 2, 3, 4, 5, 6)
  AND (ap.workflow_code IS NULL OR ap.workflow_code = '' OR ap.workflow_code NOT IN
      ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR'));

-- ── 2. Defensive purge: retire any legacy _1/_2/_6 state rows ─────────────
-- None exist today; guard against re-introduction from old seed tooling.
-- Retain rows still referenced at runtime: stored on proposals, or keyed as a
-- process definition (process_instance links machines via process_definition,
-- which has no workflow_code column of its own).
DELETE FROM public.workflow_states
WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6')
  AND NOT EXISTS (
    SELECT 1 FROM acquisition.acq_proposal ap
    WHERE ap.workflow_code = workflow_states.workflow_code
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.process_definition pd
    WHERE pd.process_code = workflow_states.workflow_code
  );

-- ── 3. Verification ────────────────────────────────────────────────────────
DO $$
DECLARE
  v_orphan_proposals INT;
  v_bad_mode_codes   INT;
  v_terminal_missing INT;
  v_legacy_states    INT;
BEGIN
  -- 3.1 Every proposal workflow_code must be a seeded machine
  SELECT COUNT(*) INTO v_orphan_proposals
  FROM acquisition.acq_proposal ap
  WHERE ap.workflow_code IS NOT NULL AND ap.workflow_code <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.workflow_states ws WHERE ws.workflow_code = ap.workflow_code
    );
  IF v_orphan_proposals > 0 THEN
    RAISE WARNING 'M34: % proposal(s) reference workflow_code with no seeded states', v_orphan_proposals;
  END IF;

  -- 3.2 mode→code agreement (1→CBA, 2→RFCTLARR, 3–6→DP)
  SELECT COUNT(*) INTO v_bad_mode_codes
  FROM acquisition.acq_proposal ap
  WHERE NOT (
    (ap.acq_mode_id = 1 AND ap.workflow_code = 'LAND_SCHEDULE_CBA') OR
    (ap.acq_mode_id = 2 AND ap.workflow_code = 'LAND_SCHEDULE_RFCTLARR') OR
    (ap.acq_mode_id IN (3,4,5,6) AND ap.workflow_code = 'LAND_SCHEDULE_DP')
  );
  IF v_bad_mode_codes > 0 THEN
    RAISE WARNING 'M34: % proposal(s) disagree with mode→machine mapping', v_bad_mode_codes;
  END IF;

  -- 3.3 Each machine must have both terminals
  SELECT COUNT(*) INTO v_terminal_missing
  FROM (VALUES ('LAND_SCHEDULE_CBA'), ('LAND_SCHEDULE_DP'), ('LAND_SCHEDULE_RFCTLARR')) AS m(code)
  WHERE (SELECT COUNT(*) FROM public.workflow_states ws
         WHERE ws.workflow_code = m.code AND ws.is_terminal AND ws.state_code IN ('Published','Rejected')) <> 2;
  IF v_terminal_missing > 0 THEN
    RAISE WARNING 'M34: % machine(s) missing Published/Rejected terminals', v_terminal_missing;
  END IF;

  -- 3.4 No legacy vocabulary rows
  SELECT COUNT(*) INTO v_legacy_states
  FROM public.workflow_states
  WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6');
  IF v_legacy_states > 0 THEN
    RAISE WARNING 'M34: % legacy LAND_SCHEDULE_1/2/6 state row(s) still present', v_legacy_states;
  END IF;

  IF v_orphan_proposals = 0 AND v_bad_mode_codes = 0 AND v_terminal_missing = 0 AND v_legacy_states = 0 THEN
    RAISE NOTICE '✅ M34: namespace consolidation verified — canonical CBA/DP/RFCTLARR only';
  END IF;
END $$;

COMMIT;
