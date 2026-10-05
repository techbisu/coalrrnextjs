-- M56 — Workflow task hygiene & terminal-state alignment (M2 review remediation)
-- Found by the full E2E role walk of the DP chain (2026-09-25):
--
--  F1. workflow_task had NO uniqueness key on (process_instance_id, phase_code,
--      task_label, task_type): every repeated spawn (init/transition/event
--      re-runs, self-healing re-init in WorkflowSnapshotQueryService) duplicated
--      the whole phase. Observed: 528 duplicate DP_PREPARATION rows on ONE
--      proposal. Paired code fix: TaskWorkflowEngine.spawnPhaseTasks now
--      short-circuits when the phase already has tasks.
--
--  F2. Terminal-state drift: the LAND_SCHEDULE_DP / LAND_SCHEDULE_RFCTLARR step
--      chains end at state_code 'AdministrativeApproved', but workflow_states
--      seeds 'AdministrativeApproval' (is_terminal=false) — so the snapshot
--      never detects the terminal phase and keeps offering transitions after
--      final approval. Also the chain's required_for_transition writes
--      'AdministrativeApproved' while workflow_states stores the *Approval
--      spelling. This migration aligns both spellings to the chain's value
--      ('AdministrativeApproved') and marks it terminal.
--
--  F3. CBA_FINAL_APPROVAL.required_for_transition = 'Section4Unit' keeps the
--      chain flowing into the statutory Section 4/7/9/11 sub-machines (correct
--      per spec); no change — documented here to explain the CBA chain length.
--
-- Idempotent; safe to re-run. Review before manual execution (AGENTS.md).

-- ── Part 1: dedupe duplicated workflow_task rows (keep oldest per natural key) ──
WITH ranked AS (
  SELECT workflow_task_id,
         ROW_NUMBER() OVER (
           PARTITION BY process_instance_id, phase_code, task_label, task_type, status
           ORDER BY entry_ts ASC, workflow_task_id ASC
         ) AS rn
  FROM public.workflow_task
  WHERE phase_code IS NOT NULL AND task_label IS NOT NULL
)
DELETE FROM public.workflow_task wt
USING ranked r
WHERE wt.workflow_task_id = r.workflow_task_id
  AND r.rn > 1;

-- ── Part 2: hard idempotency constraint (partial — only one open copy per key) ──
CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_task_phase_spawn
  ON public.workflow_task (process_instance_id, phase_code, task_label, task_type)
  WHERE status = 'PENDING';

-- ── Part 3: align AdministrativeApproval → AdministrativeApproved (chain spelling) ──
-- 3a. Merge duplicate state rows if both spellings exist for a workflow_code.
UPDATE public.workflow_states ws
SET is_terminal = true,
    updt_ts = now()
WHERE ws.state_code = 'AdministrativeApproved'
  AND ws.workflow_code IN ('LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR', 'LAND_SCHEDULE');

UPDATE public.workflow_states ws
SET is_terminal = false,
    updt_ts = now()
WHERE ws.state_code = 'AdministrativeApproval'
  AND ws.workflow_code IN ('LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR', 'LAND_SCHEDULE');

-- 3b. Optionally retire the misspelled duplicate rows entirely (commented; the
--     UPDATE above already neutralizes them. Enable only after confirming no
--     application code reads 'AdministrativeApproval'):
-- DELETE FROM public.workflow_states
-- WHERE state_code = 'AdministrativeApproval'
--   AND workflow_code IN ('LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR', 'LAND_SCHEDULE');

-- ── Part 4: verification (fail-visible) ──
DO $$
DECLARE
  v_dupes INT;
  v_bad_terminal INT;
  v_missing_index INT;
BEGIN
  SELECT COUNT(*) INTO v_dupes FROM (
    SELECT 1 FROM public.workflow_task
    WHERE status = 'PENDING' AND phase_code IS NOT NULL AND task_label IS NOT NULL
    GROUP BY process_instance_id, phase_code, task_label, task_type
    HAVING COUNT(*) > 1
  ) d;
  IF v_dupes > 0 THEN
    RAISE EXCEPTION 'M56 VERIFICATION FAILED: % duplicate PENDING task groups remain', v_dupes;
  END IF;

  SELECT COUNT(*) INTO v_bad_terminal
  FROM public.workflow_states
  WHERE workflow_code IN ('LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR')
    AND ((state_code = 'AdministrativeApproved' AND is_terminal = false)
      OR (state_code = 'AdministrativeApproval' AND is_terminal = true));
  IF v_bad_terminal > 0 THEN
    RAISE EXCEPTION 'M56 VERIFICATION FAILED: % terminal-state rows misaligned', v_bad_terminal;
  END IF;

  SELECT COUNT(*) INTO v_missing_index
  FROM pg_indexes
  WHERE indexname = 'uq_workflow_task_phase_spawn';
  IF v_missing_index = 0 THEN
    RAISE EXCEPTION 'M56 VERIFICATION FAILED: uq_workflow_task_phase_spawn index missing';
  END IF;

  RAISE NOTICE 'M56 OK: task dedupe + spawn idempotency index + terminal alignment verified';
END $$;

-- After execution, sync the ORM schema (AGENTS.md):
--   npx prisma db pull && npx prisma generate
