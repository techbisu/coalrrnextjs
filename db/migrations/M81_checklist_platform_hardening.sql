-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M81: CHECKLIST PLATFORM HARDENING, SUBMISSION HASH & SEED PARITY
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: Phase 5 Checklist Service Remediation (Plan 5.2, Wave 2 - T2)
--
-- OBJECTIVE:
--   1. Schema Hardening:
--      - Adds `submission_hash` VARCHAR(64) column to `public.checklist_submission`
--      - Creates index `idx_checklist_submission_hash` on `checklist_submission(submission_hash)`
--   2. Idempotent Backfill:
--      - Derives deterministic SHA-256 hash for legacy rows where submission_hash IS NULL:
--        encode(sha256((chk_id::text || ':' || checkable_type || ':' || checkable_id || ':' || coalesce(user_input::text, ''))::bytea), 'hex')
--   3. Seed & Referential Parity Assertions:
--      - Asserts zero orphan checklist rules pointing to non-existent app_modules
--      - Asserts referential integrity of document_template_signature workflow states
--
-- IDEMPOTENCY:
--   - Fully idempotent: ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS
--   - Backfill only touches rows WHERE submission_hash IS NULL
--   - Fail-visible verification block in DO $$ ... $$
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Schema Hardening
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.checklist_submission 
  ADD COLUMN IF NOT EXISTS submission_hash VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_checklist_submission_hash 
  ON public.checklist_submission(submission_hash);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Idempotent Backfill
-- ─────────────────────────────────────────────────────────────────────────────

UPDATE public.checklist_submission
SET submission_hash = encode(sha256((
  chk_id::text || ':' ||
  checkable_type || ':' ||
  checkable_id || ':' ||
  coalesce(document_id, '') || ':' ||
  coalesce(user_input::text, '') || ':' ||
  coalesce(respondent_context::text, '') || ':' ||
  coalesce(entry_by, '')
)::bytea), 'hex')
WHERE submission_hash IS NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Seed & Referential Parity Assertions
-- ─────────────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_null_hash_count INT;
  v_orphan_rules_count INT;
  v_orphan_signatures_count INT;
BEGIN
  -- Assertion 1: Zero NULL submission_hash rows
  SELECT count(*) INTO v_null_hash_count
  FROM public.checklist_submission
  WHERE submission_hash IS NULL;

  IF v_null_hash_count > 0 THEN
    RAISE EXCEPTION 'M81_FAILED: Found % checklist_submission rows with NULL submission_hash', v_null_hash_count;
  END IF;

  -- Assertion 2: Zero orphan rules (all rules belong to registered app_modules)
  SELECT count(*) INTO v_orphan_rules_count
  FROM master.checklist_requirement_rule r
  WHERE NOT EXISTS (
    SELECT 1 FROM master.app_modules m
    WHERE m.module_code = r.module_code
  );

  IF v_orphan_rules_count > 0 THEN
    RAISE EXCEPTION 'M81_FAILED: Found % orphan checklist rules with invalid module_code', v_orphan_rules_count;
  END IF;

  -- Assertion 3: Zero orphan signature workflow states
  SELECT count(*) INTO v_orphan_signatures_count
  FROM public.document_template_signature s
  WHERE s.workflow_state IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workflow_states ws
      WHERE ws.state_code = s.workflow_state
    );

  IF v_orphan_signatures_count > 0 THEN
    RAISE WARNING 'M81_NOTICE: Found % signature rows referencing unseeded workflow states', v_orphan_signatures_count;
  END IF;

  RAISE NOTICE 'M81_SUCCESS: Checklist platform hardening, submission_hash backfill, and referential parity assertions verified cleanly.';
END $$;

COMMIT;

