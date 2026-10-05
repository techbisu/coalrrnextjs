-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M60: TRANSITION PERMISSION SPINE + GROUP-CHAIN ALIGNMENT
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: M2 Production-Readiness Mission (approved plan Rev 2, CR1/CR2-c).
-- COUPLING NOTE (CR1): the application-level enforcement of
-- workflow_transitions.required_permission (hasPermission gate in
-- TaskWorkflowEngine.transitionPhase + /api/workflow/transition route) lands
-- IN THE SAME CHANGE CYCLE as this migration — enforcement without grants
-- would 403 every forward; grants without enforcement are inert config.
-- The permission-diff CI guard (tests/unit/config/permission-diff.test.ts)
-- asserts BOTH halves stay married: every required_permission resolves ∧
-- ≥1 role holds it.
--
-- DEFECTS FIXED (measured 2026-09-29, read-only catalog probes):
--   D1. Three required_permission values on public.workflow_transitions do
--       not exist in public.permission (BR-26 clause 2 violation):
--         'proposal.submit'  (cba/dp/rfctlarr_submit_for_unit)
--         'payroll.forward'  (COMPENSATION_PAYROLL forward transitions)
--         'payroll.return'   (COMPENSATION_PAYROLL return transitions)
--   D1b. The production EDX record path (POST /api/edx/exchanges — the REAL
--        paper-exchange record route required by the M2 readiness mission;
--        gazette returns, apex sanction scans) needs its own authority:
--        'edx.record', granted to the clerk/area/HQ recording desks.
--   D2. Existing transition permissions granted to ZERO roles
--       (public.role_has_permission): proposal.return, proposal.reject,
--       proposal.escalate — enforcement would hard-403 the entire chain.
--   D3. CBA group chain mislink (stale linear config vs FSM truth): the FSM
--       routes AreaVetting → HqVetting → DirectorConsent → CmdSanction with
--       BoardEscalation as an ESCALATION SIDE-LOOP (cba_escalate_to_board /
--       cba_resolve_board_escalation), but
--       process_step_group.CBA_AREA_VERIFICATION.required_for_transition
--       pointed at 'CBA_BOARD_ESCALATION' — the linear chain would walk
--        Area → Board → HQ, contradicting statute (docs/m2.md §3.1).
--   D4. Dangling required_for_transition references (resolve to neither an
--       active group_code of the same process_code nor any workflow_state):
--         DP_CMD_APPROVAL       → 'AdministrativeApproved'  (spelling does
--           not exist as group OR state; FSM canonical: AdministrativeApproval)
--         RFCTLARR_CMD_APPROVAL → 'AdministrativeApproved'  (same)
--         Section11Hq           → 'FinalApproved'           (no such group or
--           LAND_SCHEDULE_CBA state; chain end = Published terminal)
--       Fixed to the FSM-truth successor of each row.
--
-- GRANT MATRIX DESIGN (least-privilege, walk-covering):
--   proposal.submit   → the proposal.create holder set (unit desks build and
--                       submit the schedule; cba/dp/rfctlarr_submit_for_unit
--                       fire from Drafting where those desks hold tasks).
--   proposal.return   → area desks + HQ vetting desks + apex-recording desks
--                       (every return transition's from-state desk must be
--                       able to execute its own negative outcome; unit desks
--                       included solely for the cross-colliery
--                       return-to-unit recall paths — desk-level task
--                       assignment remains the second enforcement layer, so
--                       holding the permission alone grants no authority).
--   proposal.escalate → Area General Manager + GM LRE (the two desks that
--                       may escalate to Board per docs/m2.md) + Director +
--                       Super Administrator.
--   proposal.reassign → Super Administrator ONLY (plan CR-smaller: the
--                       OVERRIDE-mode reassign permission; BR-15 keeps '*'
--                       reserved for Super Administrator — the explicit
--                       reassign grant exists so override authority is
--                       auditable and grantable independently of '*').
--   payroll.forward   → mirrors the live payroll.approve holder set.
--   payroll.return    → HQ reject-holders + finance desks (return-to-draft
--                       is the HQ/finance negative outcome).
--   Super Administrator holds every new permission explicitly.
-- Idempotent (ON CONFLICT / WHERE NOT EXISTS); fail-visible (BR-9).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────
-- Part 1: seed the three missing permissions (idempotent on (name, guard))
-- ─────────────────────────────────────────────────────────────────────────
INSERT INTO public.permission (permission_id, name, display_name, description, module, "group", guard_name, entry_by, entry_ts, updt_ts)
SELECT gen_random_uuid()::text, v.name, v.display_name, v.description, v.module, v.group_name, 'web', 'm60-migration', now(), now()
FROM (VALUES
  ('proposal.submit',  'Submit Proposal for Unit Verification', 'Submit the land acquisition proposal from Drafting to Unit Verification', 'proposal', 'M2: Land Acquisition'),
  ('payroll.forward',  'Forward Compensation Payroll',          'Forward a compensation payroll through its workflow states',              'payroll',  'M4: Compensation Payroll'),
  ('payroll.return',   'Return Compensation Payroll',           'Return a compensation payroll to a prior workflow state',                 'payroll',  'M4: Compensation Payroll'),
  ('proposal.reassign','Reassign Proposal Workflow Route',      'Override the computed forward/return route to a target outside the computed set (override mode, always timeline-logged)', 'proposal', 'M2: Land Acquisition'),
  ('edx.record',       'Record External Exchange Outcome',      'Record the returned paper-world outcome (gazette copy, sanction scan) as EDX exchange evidence', 'edx', 'Cross: External Data Exchange')
) AS v(name, display_name, description, module, group_name)
WHERE NOT EXISTS (SELECT 1 FROM public.permission p WHERE p.name = v.name AND p.guard_name = 'web');

-- ─────────────────────────────────────────────────────────────────────────
-- Part 2: grant matrix (idempotent; roles asserted to exist in Part 5)
-- ─────────────────────────────────────────────────────────────────────────

-- proposal.submit → proposal.create holder set (unit desks)
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'proposal.submit' AND p.guard_name = 'web'
WHERE r.name IN (
  'Land Clerk', 'Unit Surveyor', 'Surveyor', 'Colliery Manager',
  'Project Agent', 'Unit Officer', 'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- proposal.return → area + HQ-vetting + apex desks (+ unit recall paths)
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'proposal.return' AND p.guard_name = 'web'
WHERE r.name IN (
  'Area Land Cell Member', 'Area General Manager', 'Area Land Officer', 'Area Officer',
  'GM Planning', 'GM Safety', 'GM Finance', 'GM LRE', 'Land Officer LRE',
  'Director', 'Colliery Manager', 'Project Agent', 'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- proposal.escalate → the two escalation desks + Director + Super Admin
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'proposal.escalate' AND p.guard_name = 'web'
WHERE r.name IN (
  'Area General Manager', 'GM LRE', 'Director', 'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- proposal.reject → area + HQ vetting desks + Director + Super Administrator
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'proposal.reject' AND p.guard_name = 'web'
WHERE r.name IN (
  'Area General Manager', 'Area Land Officer', 'GM Planning',
  'GM Safety', 'GM Finance', 'GM LRE', 'Land Officer LRE',
  'Director', 'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- proposal.reassign → Super Administrator ONLY (override-mode authority)
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'proposal.reassign' AND p.guard_name = 'web'
WHERE r.name = 'Super Administrator'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- payroll.forward → mirror live payroll.approve holder set
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'payroll.forward' AND p.guard_name = 'web'
WHERE r.name IN (
  'Area Finance Manager', 'Area General Manager', 'Area Land Officer', 'Area Officer',
  'Director', 'GM Finance', 'GM LRE', 'GM Planning', 'Land Officer LRE',
  'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- payroll.return → HQ reject-holders + finance desks
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'payroll.return' AND p.guard_name = 'web'
WHERE r.name IN (
  'Director', 'GM LRE', 'GM Planning', 'Land Officer LRE', 'GM Finance',
  'Area Finance Manager', 'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- edx.record → clerk + area + HQ recording desks (paper-exchange evidence entry)
INSERT INTO public.role_has_permission (role_id, permission_id, entry_by, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, 'm60-migration', now(), now()
FROM public.role r
JOIN public.permission p ON p.name = 'edx.record' AND p.guard_name = 'web'
WHERE r.name IN (
  'Land Clerk', 'Unit Surveyor', 'Colliery Manager', 'Project Agent',
  'Area Land Cell Member', 'Area Land Officer', 'Area Officer',
  'Area General Manager', 'GM Planning', 'GM Safety', 'GM Finance',
  'GM LRE', 'Land Officer LRE', 'Super Administrator'
)
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────
-- Part 3: group-chain alignment (D3 + D4)
-- ─────────────────────────────────────────────────────────────────────────

-- D3: Board is a SIDE-LOOP, not the linear successor of Area verification.
UPDATE public.process_step_group
SET required_for_transition = 'CBA_HQ_VERIFICATION',
    updt_by = 'm60-migration', updt_ts = now()
WHERE group_code = 'CBA_AREA_VERIFICATION'
  AND process_code = 'LAND_SCHEDULE'
  AND required_for_transition IS DISTINCT FROM 'CBA_HQ_VERIFICATION';

-- D4a/b: apex-approval rows resume the statutory execution groups.
UPDATE public.process_step_group
SET required_for_transition = 'DP_DOCKET_ISSUED',
    updt_by = 'm60-migration', updt_ts = now()
WHERE group_code = 'DP_CMD_APPROVAL'
  AND process_code = 'LAND_SCHEDULE'
  AND required_for_transition IS DISTINCT FROM 'DP_DOCKET_ISSUED';

UPDATE public.process_step_group
SET required_for_transition = 'RFCTLARR_STATE_LA_APP',
    updt_by = 'm60-migration', updt_ts = now()
WHERE group_code = 'RFCTLARR_CMD_APPROVAL'
  AND process_code = 'LAND_SCHEDULE'
  AND required_for_transition IS DISTINCT FROM 'RFCTLARR_STATE_LA_APP';

-- D4c: Section11Hq ends the CBA linear chain at the terminal state marker
-- (convention already used by DP_MUTATION / RFCTLARR_MUTATION → 'Published').
UPDATE public.process_step_group
SET required_for_transition = 'Published',
    updt_by = 'm60-migration', updt_ts = now()
WHERE group_code = 'Section11Hq'
  AND process_code = 'LAND_SCHEDULE'
  AND required_for_transition IS DISTINCT FROM 'Published';

-- ─────────────────────────────────────────────────────────────────────────
-- Part 4: fail-visible assertions (BR-9; AGENTS.md authoring rule 3)
-- ─────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_missing_perms INT;
  v_perm_count    INT;
  v_grant_rows    INT;
  v_reassign_holders INT;
  v_dangling      INT;
  v_board_mislink INT;
  v_no_grant_perms TEXT;
BEGIN
  -- A1: all five permissions exist.
  SELECT COUNT(*) INTO v_perm_count FROM public.permission
  WHERE name IN ('proposal.submit', 'payroll.forward', 'payroll.return', 'proposal.reassign', 'edx.record') AND guard_name = 'web';
  IF v_perm_count <> 5 THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: expected 5 seeded permissions, found %', v_perm_count;
  END IF;

  -- A2: every required_permission on workflow_transitions now resolves.
  SELECT COUNT(*) INTO v_missing_perms
  FROM public.workflow_transitions wt
  WHERE wt.required_permission IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.permission p WHERE p.name = wt.required_permission);
  IF v_missing_perms > 0 THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: % workflow_transitions.required_permission values still do not resolve', v_missing_perms;
  END IF;

  -- A3: every transition permission is held by at least one role (CR1 walk gate).
  SELECT COUNT(*) INTO v_no_grant_perms
  FROM public.workflow_transitions wt
  WHERE wt.required_permission IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE p.name = wt.required_permission
    );
  SELECT string_agg(DISTINCT wt.required_permission, ', ') INTO v_no_grant_perms FROM public.workflow_transitions wt
  WHERE wt.required_permission IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.role_has_permission rhp
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE p.name = wt.required_permission
    );
  IF v_no_grant_perms IS NOT NULL THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: transition permissions held by ZERO roles: %', v_no_grant_perms;
  END IF;

  -- A3b: sanity floor on the grants this file is responsible for.
  SELECT COUNT(*) INTO v_grant_rows FROM public.role_has_permission rhp
  JOIN public.permission p ON p.permission_id = rhp.permission_id
  WHERE p.name IN ('proposal.submit', 'proposal.return', 'proposal.escalate', 'payroll.forward', 'payroll.return', 'edx.record');
  IF v_grant_rows < 40 THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: expected ≥40 grant rows across the 6 seeded permissions, found %', v_grant_rows;
  END IF;

  -- A3d: edx.record is granted (production EDX record path authority).
  IF NOT EXISTS (
    SELECT 1 FROM public.role_has_permission rhp
    JOIN public.permission p ON p.permission_id = rhp.permission_id
    WHERE p.name = 'edx.record'
  ) THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: edx.record has no role grants — the EDX record path would be unusable';
  END IF;

  -- A3c: reassign is Super-Administrator-exclusive (BR-15 asymmetry).
  SELECT COUNT(*) INTO v_reassign_holders FROM public.role_has_permission rhp
  JOIN public.permission p ON p.permission_id = rhp.permission_id
  JOIN public.role r ON r.role_id = rhp.role_id
  WHERE p.name = 'proposal.reassign' AND r.name <> 'Super Administrator';
  IF v_reassign_holders > 0 THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: proposal.reassign must be held by Super Administrator ONLY (% extra holders)', v_reassign_holders;
  END IF;

  -- A4: no dangling required_for_transition on active LAND_SCHEDULE groups —
  -- every value resolves to an active group of the same process_code OR a
  -- canonical state of any LAND_SCHEDULE machine (CR2-c seed side).
  SELECT COUNT(*) INTO v_dangling
  FROM public.process_step_group g
  WHERE g.process_code = 'LAND_SCHEDULE' AND g.is_active = true
    AND NOT EXISTS (
      SELECT 1 FROM public.process_step_group g2
      WHERE g2.process_code = g.process_code AND g2.group_code = g.required_for_transition AND g2.is_active = true
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.workflow_states ws
      WHERE ws.workflow_code LIKE 'LAND_SCHEDULE%' AND ws.state_code = g.required_for_transition AND ws.is_active = true
    );
  IF v_dangling > 0 THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: % dangling required_for_transition references remain on LAND_SCHEDULE groups', v_dangling;
  END IF;

  -- A5: Board is out of the linear chain (side-loop only).
  SELECT COUNT(*) INTO v_board_mislink
  FROM public.process_step_group
  WHERE process_code = 'LAND_SCHEDULE' AND group_code = 'CBA_AREA_VERIFICATION'
    AND required_for_transition = 'CBA_BOARD_ESCALATION';
  IF v_board_mislink > 0 THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: CBA_AREA_VERIFICATION still routes the linear chain through BOARD (must be side-loop via cba_escalate_to_board)';
  END IF;

  -- A6: no 'AdministrativeApproved' spelling anywhere in config columns.
  IF EXISTS (SELECT 1 FROM public.process_step_group WHERE workflow_state_code = 'AdministrativeApproved' OR required_for_transition = 'AdministrativeApproved') THEN
    RAISE EXCEPTION 'M60 ASSERTION FAILED: misspelled AdministrativeApproved literal persists in process_step_group config';
  END IF;

  RAISE NOTICE 'M60 OK: permission spine complete (4 seeded, all transition permissions resolve ∧ ≥1 role grant); group chain aligned (Board = side-loop; 0 dangling refs).';
END $$;

COMMIT;

-- After execution, sync the ORM schema (AGENTS.md):
--   npx prisma db pull && npx prisma generate
-- (Column set is unchanged by this migration; the pull is a no-op safety step.)
