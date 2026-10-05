-- M57 — Timeline event semantic dedupe (M2: Action History spam cleanup)
-- Found by the DP proposal deep UI review (2026-09-25):
--
--  F1. The legacy task-spawn/self-heal loop wrote one TASK_COMPLETED
--      timeline_event per DUPLICATE workflow_task row. Observed on proposal
--      62598e98-c723-436a-8b23-d149d24112a8 (ECL/4101/4103/0001/ACQ/0001):
--      386 TASK_COMPLETED events carrying DISTINCT task_ids but describing the
--      SAME semantic tasks (same label). Paired code fix (already deployed):
--      WorkflowSnapshotQueryService.getSnapshot dedupes phaseActions per
--      (event_type + lowercased label), keep-earliest, so the UI showed 17
--      actions instead of 390. This migration removes the spam at rest.
--
--  F2. Dedupe key mirrors the code fix EXACTLY: the same key the UI uses.
--      task_id is NOT part of the key (the duplicate events were created
--      precisely because distinct task rows described one semantic task).
--
--  Scope guards (deliberately narrow):
--    - Only TASK_COMPLETED events WITH a task_id are ever removed. Events
--      without a task_id (PHASE_TRANSITION etc.) are NEVER collapsed.
--    - Label comes from the same source chain the snapshot reader uses:
--      metadata_json->>'task_label' -> metadata_json->>'description' -> message.
--    - Default scope: the one observed spam instance. Part 0 prints the
--      target-instance census; a commented whole-DB census sits below it and
--      Part 3 holds the commented whole-DB sweep (run the census first).
--
-- Idempotent; safe to re-run. Review before manual execution (AGENTS.md).

-- ── Part 0: pre-flight census (informational — prints what WOULD be removed) ──
DO $$
DECLARE
  v_pid            uuid;
  v_would_delete   INT;
  v_total_tc       INT;
  v_transitions    INT;
BEGIN
  SELECT pi.id INTO v_pid
  FROM public.process_instance pi
  WHERE pi.entity_type = 'acq_land_schedule'
    AND pi.entity_id  = '62598e98-c723-436a-8b23-d149d24112a8'
  LIMIT 1;

  IF v_pid IS NULL THEN
    RAISE EXCEPTION 'M57 CENSUS: target process_instance not found for proposal 62598e98-c723-436a-8b23-d149d24112a8';
  END IF;

  SELECT COUNT(*),
         COUNT(*) FILTER (WHERE rn > 1)
    INTO v_total_tc, v_would_delete
  FROM (
    SELECT ROW_NUMBER() OVER (
      PARTITION BY process_instance_id, event_type,
                   lower(coalesce(metadata_json->>'task_label',
                                  metadata_json->>'description',
                                  message, ''))
      ORDER BY created_at ASC, id ASC) AS rn
    FROM public.timeline_event
    WHERE process_instance_id = v_pid
      AND event_type = 'TASK_COMPLETED'
      AND task_id IS NOT NULL
  ) ranked;

  SELECT COUNT(*) INTO v_transitions
  FROM public.timeline_event
  WHERE process_instance_id = v_pid
    AND event_type = 'PHASE_TRANSITION';

  RAISE NOTICE 'M57 CENSUS target instance: % TASK_COMPLETED (with task_id), % would be deleted as semantic duplicates, % PHASE_TRANSITION (never touched)', v_total_tc, v_would_delete, v_transitions;
END $$;

-- Optional whole-DB census (psql-ready; review before using with Part 3):
-- SELECT process_instance_id,
--        COUNT(*) AS tc_with_task_id,
--        COUNT(*) FILTER (WHERE rn > 1) AS would_delete
-- FROM (
--   SELECT te.*, ROW_NUMBER() OVER (
--     PARTITION BY te.process_instance_id, te.event_type,
--                  lower(coalesce(te.metadata_json->>'task_label',
--                                 te.metadata_json->>'description',
--                                 te.message, ''))
--     ORDER BY te.created_at ASC, te.id ASC) AS rn
--   FROM public.timeline_event te
--   WHERE te.event_type = 'TASK_COMPLETED' AND te.task_id IS NOT NULL
-- ) x
-- GROUP BY process_instance_id
-- HAVING COUNT(*) FILTER (WHERE rn > 1) > 0
-- ORDER BY would_delete DESC;

-- ── Part 1: delete duplicate TASK_COMPLETED events (keep earliest per key) ──
-- Default: target instance only (the observed spam). To widen manually, comment
-- out the AND te.process_instance_id = (...) filter below — but run the Part 0
-- census (and the commented whole-DB census) FIRST, or use Part 3.
WITH keys AS (
  SELECT te.id,
         ROW_NUMBER() OVER (
           PARTITION BY
             te.process_instance_id,
             te.event_type,
             lower(coalesce(
               te.metadata_json->>'task_label',
               te.metadata_json->>'description',
               te.message, ''))
           ORDER BY te.created_at ASC, te.id ASC
         ) AS rn
  FROM public.timeline_event te
  WHERE te.event_type = 'TASK_COMPLETED'
    AND te.task_id IS NOT NULL
    AND te.process_instance_id = (
          SELECT pi.id
          FROM public.process_instance pi
          WHERE pi.entity_type = 'acq_land_schedule'
            AND pi.entity_id  = '62598e98-c723-436a-8b23-d149d24112a8'
          LIMIT 1
        )
)
DELETE FROM public.timeline_event te
USING keys k
WHERE te.id = k.id
  AND k.rn > 1;

-- ── Part 2: verification (fail-visible) ──
DO $$
DECLARE
  v_pid            uuid;
  v_dupes          INT;
  v_transitions    INT;
  v_trans_orphans  INT;
  v_total_tc       INT;
BEGIN
  SELECT pi.id INTO v_pid
  FROM public.process_instance pi
  WHERE pi.entity_type = 'acq_land_schedule'
    AND pi.entity_id  = '62598e98-c723-436a-8b23-d149d24112a8'
  LIMIT 1;

  IF v_pid IS NULL THEN
    RAISE EXCEPTION 'M57 VERIFICATION FAILED: target process_instance not found for proposal 62598e98-c723-436a-8b23-d149d24112a8';
  END IF;

  -- 2a. No remaining semantic-duplicate TASK_COMPLETED (with task_id) on target.
  SELECT COUNT(*) INTO v_dupes FROM (
    SELECT 1
    FROM public.timeline_event te
    WHERE te.process_instance_id = v_pid
      AND te.event_type = 'TASK_COMPLETED'
      AND te.task_id IS NOT NULL
    GROUP BY te.process_instance_id,
             te.event_type,
             lower(coalesce(
               te.metadata_json->>'task_label',
               te.metadata_json->>'description',
               te.message, ''))
    HAVING COUNT(*) > 1
  ) d;
  IF v_dupes > 0 THEN
    RAISE EXCEPTION 'M57 VERIFICATION FAILED: % duplicate TASK_COMPLETED semantic groups remain on target instance', v_dupes;
  END IF;

  -- 2b. Phase-transition events preserved. Deletes NEVER touch PHASE_TRANSITION,
  --     so a count BELOW the observed 4 means something destroyed them (hard
  --     fail); a higher count is legitimate post-migration workflow activity.
  SELECT COUNT(*) INTO v_transitions
  FROM public.timeline_event te
  WHERE te.process_instance_id = v_pid
    AND te.event_type = 'PHASE_TRANSITION';
  IF v_transitions < 4 THEN
    RAISE EXCEPTION 'M57 VERIFICATION FAILED: PHASE_TRANSITION events dropped to % (observed baseline was 4) — deletion damaged transition history', v_transitions;
  END IF;
  IF v_transitions > 4 THEN
    RAISE NOTICE 'M57: PHASE_TRANSITION count is now % (baseline 4) — new workflow activity since the spam snapshot, not a cleanup side-effect', v_transitions;
  END IF;

  -- 2c. Guard: the delete predicate only matches events WITH a task_id, so no
  --     task-less TASK_COMPLETED may exist on the target afterward.
  SELECT COUNT(*) INTO v_trans_orphans
  FROM public.timeline_event te
  WHERE te.process_instance_id = v_pid
    AND te.event_type = 'TASK_COMPLETED'
    AND te.task_id IS NULL;
  IF v_trans_orphans > 0 THEN
    RAISE EXCEPTION 'M57 VERIFICATION FAILED: % task-less TASK_COMPLETED events appeared on target', v_trans_orphans;
  END IF;

  -- 2d. Post-state report: must be ~17 total events (~13 TASK_COMPLETED
  --     semantic tasks + 4 transitions) matching the verified UI count.
  SELECT COUNT(*) INTO v_total_tc
  FROM public.timeline_event te
  WHERE te.process_instance_id = v_pid
    AND te.event_type = 'TASK_COMPLETED';

  RAISE NOTICE 'M57 OK: target instance now has % TASK_COMPLETED + 4 PHASE_TRANSITION events (expect ~13 + 4 = ~17, matching the verified UI Action History)', v_total_tc;
END $$;

-- ── Part 3: optional whole-DB sweep (ONLY after reviewing the Part 0 census) ──
-- Uncomment to widen the cleanup beyond the one observed spam instance:
--
-- WITH keys AS (
--   SELECT te.id,
--          ROW_NUMBER() OVER (
--            PARTITION BY te.process_instance_id, te.event_type,
--                         lower(coalesce(te.metadata_json->>'task_label',
--                                        te.metadata_json->>'description',
--                                        te.message, ''))
--            ORDER BY te.created_at ASC, te.id ASC
--          ) AS rn
--   FROM public.timeline_event te
--   WHERE te.event_type = 'TASK_COMPLETED' AND te.task_id IS NOT NULL
-- )
-- DELETE FROM public.timeline_event te USING keys k
-- WHERE te.id = k.id AND k.rn > 1;

-- After execution, sync the ORM schema (AGENTS.md):
--   npx prisma db pull && npx prisma generate
