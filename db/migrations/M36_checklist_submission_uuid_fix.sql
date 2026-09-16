-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M36: CHECKLIST_SUBMISSION REQUIREMENT_ID UUID DATA REPAIR
--
-- Problem:
--   public.checklist_submission.requirement_id is a UUID column (FK to
--   master.checklist_requirement_rule.chk_id). At least one row stores a
--   non-UUID value (a chk_code-style string, e.g. 'LAND_SCHEDULE_...').
--   Prisma fails to hydrate such rows with:
--     "Inconsistent column data: Error creating UUID, invalid character:
--      expected an optional prefix of `urn:uuid:` followed by [0-9a-fA-F-],
--      found `L` at 2"
--   This crashes every checklist status load for the affected module
--   (GET /api/checklists/status → "Error loading checklist").
--
-- Cause (likely):
--   A legacy write path stored chk_code instead of chk_id, or rows were
--   inserted before the FK/UUID constraint existed.
--
-- Includes:
--   • Section 1: Diagnostics (run first; output informs review)
--   • Section 2: Repair — remap chk_code → chk_id where resolvable
--   • Section 3: Orphan report (rows that cannot be auto-remapped;
--     review output, then decide: delete or keep quarantined)
--   • Section 4: Conditional schema-drift fix (ONLY if diagnostic shows the
--     real DB column is varchar/text instead of uuid)
--   • Section 5: Verification block (fail-visible)
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: DIAGNOSTICS (read-only)
-- ═══════════════════════════════════════════════════════════════════════

-- 1.1 Actual column type — detect schema drift (expected: uuid)
SELECT data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name   = 'checklist_submission'
  AND column_name  = 'requirement_id';

-- 1.2 Corrupt rows (requirement_id not a valid UUID shape)
SELECT cs.id, cs.requirement_id, cs.checkable_type, cs.checkable_id, cs.status, cs.entry_ts
FROM public.checklist_submission cs
WHERE cs.requirement_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 2: REPAIR — remap chk_code → chk_id
-- (UPDATE is a no-op on re-run: corrupt rows are remapped to real UUIDs,
--  which then fail the `!~*` guard.)
-- ═══════════════════════════════════════════════════════════════════════

UPDATE public.checklist_submission cs
SET requirement_id = r.chk_id,
    updt_ts        = now(),
    updt_by        = 'M36_uuid_fix'
FROM master.checklist_requirement_rule r
WHERE cs.requirement_id = r.chk_code
  AND cs.requirement_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (   -- guard: never create a duplicate of an existing (rule, entity) submission
    SELECT 1 FROM public.checklist_submission dup
    WHERE dup.requirement_id = r.chk_id
      AND dup.checkable_type = cs.checkable_type
      AND dup.checkable_id   = cs.checkable_id
  );

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: ORPHAN REPORT — non-UUID rows that could NOT be remapped
-- (duplicate (rule, entity) or no matching chk_code). REVIEW OUTPUT,
-- then decide per row: DELETE or re-point manually. Left in place by
-- default so nothing is lost silently.
-- ═══════════════════════════════════════════════════════════════════════

SELECT cs.id, cs.requirement_id, cs.checkable_type, cs.checkable_id, cs.status
FROM public.checklist_submission cs
WHERE cs.requirement_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 4: CONDITIONAL SCHEMA-DRIFT FIX (commented out by default)
-- UNCOMMENT ONLY IF SECTION 1.1 shows data_type ≠ 'uuid'.
-- Fails loudly (safe: invalid values make the cast error before any change).
-- ═══════════════════════════════════════════════════════════════════════

-- DO $$
-- BEGIN
--   IF EXISTS (
--     SELECT 1 FROM information_schema.columns
--     WHERE table_schema = 'public'
--       AND table_name   = 'checklist_submission'
--       AND column_name  = 'requirement_id'
--       AND data_type   <> 'uuid'
--   ) THEN
--     ALTER TABLE public.checklist_submission
--       ALTER COLUMN requirement_id TYPE uuid USING requirement_id::uuid;
--   END IF;
-- END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 5: VERIFICATION (fail-visible)
-- ═══════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_corrupt        integer;
  v_total          integer;
  v_col_type       text;
BEGIN
  SELECT count(*) INTO v_total FROM public.checklist_submission;

  SELECT count(*) INTO v_corrupt
  FROM public.checklist_submission
  WHERE requirement_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

  SELECT udt_name INTO v_col_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name   = 'checklist_submission'
    AND column_name  = 'requirement_id';

  IF v_col_type IS DISTINCT FROM 'uuid' THEN
    RAISE WARNING 'M36: requirement_id column type is %, expected uuid — schema drift. Run SECTION 4 fix after review.', v_col_type;
  ELSE
    RAISE NOTICE 'M36: requirement_id column type is uuid (OK)';
  END IF;

  IF v_corrupt > 0 THEN
    RAISE WARNING 'M36: % of % checklist_submission rows still hold non-UUID requirement_id (see SECTION 3 orphan report — decide delete vs manual re-point).', v_corrupt, v_total;
  ELSE
    RAISE NOTICE 'M36: 0 non-UUID requirement_id rows out of % — repair complete', v_total;
  END IF;
END $$;
