-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M58 (REWRITTEN — never executed in original form): TERMINAL CLOSURE
-- FOR THE ADMINISTRATIVE-APPROVAL GATE ON ALL THREE LAND_SCHEDULE MACHINES
-- ═══════════════════════════════════════════════════════════════════════════
-- REWRITE RATIONALE (supersedes the original INSERT design, which was NEVER
-- executed — found in plan review before delivery):
--
--   The original M58 would have INSERTED three new state rows spelled
--   'AdministrativeApproved' and flagged them terminal. Live-FSM verification
--   (2026-09-29, read-only catalog probes) proved that design WRONG:
--
--   F1. All three machines already HAVE the state, spelled
--       'AdministrativeApproval' (FSM canonical spelling):
--         LAND_SCHEDULE_CBA        step_order 9  (label 'Administrative Approval')
--         LAND_SCHEDULE_DP         step_order 8
--         LAND_SCHEDULE_RFCTLARR   step_order 8
--       Each is a REAL GRAPH NODE: every machine's apex-recording transition
--       lands ON it (cba_record_cmd_sanction / dp_record_cmd_sanction /
--       rfctlarr_record_cmd_sanction) and a real outbound transition leaves it
--       (cba_dispatch_sec4 / dp_issue_docket / rfctlarr_submit_state_la_application).
--       The original INSERT would have created ORPHAN rows no transition
--       reaches — phantom terminals that never close anything.
--
--   F2. The actual defect is narrower: those three rows were seeded with
--       is_terminal = false, so ConfigCacheService.getTerminalStates() (SELECT
--       ... WHERE is_terminal = true) never contains them and the snapshot
--       never closes the chains after apex sanction is recorded. M56 Part 3's
--       spelling-alignment UPDATE passed vacuously (it updated flags on rows
--       that were then left non-terminal; and there were no
--       'AdministrativeApproved' rows to be wrong about either).
--
--   NAMING CLAUSE (CR2-c): 'AdministrativeApproval' (no "d") is the FSM
--   CANONICAL spelling. This migration does NOT create any
--   'AdministrativeApproved' rows and asserts ZERO exist. Application code
--   must not hardcode either spelling (state literals must resolve against
--   machine states — enforced by the config-consistency guard).
--
--   CONSUMER NOTE (CR2-b): getTerminalStates() consumers that treat terminal
--   as "instance complete" must distinguish gate-closure (AdministrativeApproval)
--   from run-completion (Published★ / Rejected★). That sweep is tracked as a
--   Phase D code item (WorkflowSnapshotQueryService L418/648/651 et al.); this
--   migration only makes the FLAG truthful.
--
-- Idempotent: re-running only re-asserts the flags. Fail-visible (BR-9).
-- Review before manual execution (AGENTS.md SQL delivery protocol).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── Part 0 (CR2-a): PRE-ASSERT the gate state is a live FSM node ──
-- AdministrativeApproval must have at least one outbound transition in EACH of
-- the three machines — proving it is a routing way-station with a truthful
-- flag, not a dead end being smuggled into the terminal set.
DO $$
DECLARE
  v_cba_out  INT;
  v_dp_out   INT;
  v_rf_out   INT;
BEGIN
  SELECT COUNT(*) INTO v_cba_out FROM public.workflow_transitions
    WHERE workflow_code = 'LAND_SCHEDULE_CBA' AND from_state = 'AdministrativeApproval' AND is_active = true;
  SELECT COUNT(*) INTO v_dp_out FROM public.workflow_transitions
    WHERE workflow_code = 'LAND_SCHEDULE_DP' AND from_state = 'AdministrativeApproval' AND is_active = true;
  SELECT COUNT(*) INTO v_rf_out FROM public.workflow_transitions
    WHERE workflow_code = 'LAND_SCHEDULE_RFCTLARR' AND from_state = 'AdministrativeApproval' AND is_active = true;

  IF v_cba_out < 1 OR v_dp_out < 1 OR v_rf_out < 1 THEN
    RAISE EXCEPTION 'M58 PRE-ASSERTION FAILED: AdministrativeApproval lacks outbound transitions (cba=%, dp=%, rfctlarr=%) — terminal-flagging it would strand the walks', v_cba_out, v_dp_out, v_rf_out;
  END IF;

  -- The state rows themselves must exist (exactly 3, canonical spelling).
  IF (SELECT COUNT(*) FROM public.workflow_states
      WHERE state_code = 'AdministrativeApproval'
        AND workflow_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR')) <> 3 THEN
    RAISE EXCEPTION 'M58 PRE-ASSERTION FAILED: expected exactly 3 canonical AdministrativeApproval state rows';
  END IF;

  RAISE NOTICE 'M58 PRE-ASSERTION OK: gate state is live in all 3 machines (outbound cba=% dp=% rf=%)', v_cba_out, v_dp_out, v_rf_out;
END $$;

-- ── Part 1: flip is_terminal on the canonical rows (FSM spelling = truth) ──
UPDATE public.workflow_states
SET is_terminal = true,
    updt_by     = 'm58-migration',
    updt_ts     = now()
WHERE state_code = 'AdministrativeApproval'
  AND workflow_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR')
  AND (is_terminal = false OR updt_by IS DISTINCT FROM 'm58-migration');

-- ── Part 2: verification (fail-visible) ──
DO $$
DECLARE
  v_terminal_gate INT;
  v_orphan_rows   INT;
  v_inactive      INT;
BEGIN
  -- 2a. Exactly the 3 canonical rows are terminal.
  SELECT COUNT(*) INTO v_terminal_gate
  FROM public.workflow_states
  WHERE state_code = 'AdministrativeApproval' AND is_terminal = true;
  IF v_terminal_gate <> 3 THEN
    RAISE EXCEPTION 'M58 VERIFICATION FAILED: expected exactly 3 terminal AdministrativeApproval rows (CBA, DP, RFCTLARR), found %', v_terminal_gate;
  END IF;

  -- 2b. The misspelled variant must NEVER exist (naming clause CR2-c).
  SELECT COUNT(*) INTO v_orphan_rows
  FROM public.workflow_states
  WHERE state_code = 'AdministrativeApproved';
  IF v_orphan_rows > 0 THEN
    RAISE EXCEPTION 'M58 VERIFICATION FAILED: % orphan AdministrativeApproved rows exist — FSM spelling is AdministrativeApproval (naming clause)', v_orphan_rows;
  END IF;

  -- 2c. All three rows remain active.
  SELECT COUNT(*) INTO v_inactive
  FROM public.workflow_states
  WHERE state_code = 'AdministrativeApproval'
    AND workflow_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR')
    AND (is_active = false OR is_terminal = false);
  IF v_inactive > 0 THEN
    RAISE EXCEPTION 'M58 VERIFICATION FAILED: % canonical gate rows are inactive or non-terminal after update', v_inactive;
  END IF;

  RAISE NOTICE 'M58 OK: AdministrativeApproval is_terminal=true on CBA/DP/RFCTLARR — getTerminalStates() closes the gate (allow up to 5 min ConfigCacheService TTL or restart dev server)';
END $$;

COMMIT;

-- NOTE (unchanged from original): ConfigCacheService.getTerminalStates() caches
-- for 5 minutes. After executing, either wait out the TTL or restart the dev
-- server before re-verifying chain closure in the UI.
--
-- After execution, sync the ORM schema (AGENTS.md):
--   npx prisma db pull && npx prisma generate
