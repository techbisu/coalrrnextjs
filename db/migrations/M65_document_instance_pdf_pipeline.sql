-- ============================================================================
-- M65: Document Instance DOCX->PDF Pipeline Optimization Columns
-- ----------------------------------------------------------------------------
-- Module: Document Engine (M6)
-- Contract: PDF is the primary viewing artifact, version-keyed & immutable.
--           Fingerprint checked on open. Stale served immediately + background regen.
--
-- Adds:
--   - pdf_file_id: references public.file_record(file_id) ON DELETE SET NULL
--   - pdf_fingerprint: SHA-256 hex digest of document inputs & state
--   - pdf_status: 'NONE' | 'GENERATING' | 'READY' | 'FAILED' | 'STALE'
--   - pdf_generated_ts: epoch seconds of last successful PDF bake
--   - pdf_error_details: failure diagnostics if conversion/baking fails
--
-- MANUAL EXECUTION ONLY (AGENTS.md SQL protocol):
--     node/tsx migration executor or psql -f db/migrations/M65_document_instance_pdf_pipeline.sql
-- Afterwards sync the Prisma schema:
--     npx prisma db pull && npx prisma generate
-- ============================================================================

BEGIN;

-- 1. Add pipeline columns safely
ALTER TABLE public.document_instance 
  ADD COLUMN IF NOT EXISTS pdf_file_id VARCHAR(64) REFERENCES public.file_record(file_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pdf_fingerprint VARCHAR(64),
  ADD COLUMN IF NOT EXISTS pdf_status VARCHAR(20) DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS pdf_generated_ts BIGINT,
  ADD COLUMN IF NOT EXISTS pdf_error_details TEXT;

-- 2. Add indexes for fingerprint lookups and pending status queues
CREATE INDEX IF NOT EXISTS idx_document_instance_pdf_lookup 
  ON public.document_instance(document_instance_id, pdf_fingerprint);

CREATE INDEX IF NOT EXISTS idx_document_instance_pdf_status 
  ON public.document_instance(pdf_status) 
  WHERE pdf_status IN ('STALE', 'GENERATING');

-- 3. Backfill existing generated_pdf_id if present
UPDATE public.document_instance
SET pdf_file_id = generated_pdf_id,
    pdf_status = CASE WHEN generated_pdf_id IS NOT NULL THEN 'READY' ELSE 'NONE' END
WHERE pdf_file_id IS NULL;

-- 4. Idempotent Assertions & Verification Block
DO $$
DECLARE
  v_col_count INT;
  v_idx_count INT;
BEGIN
  -- Verify all 5 columns exist
  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'document_instance'
    AND column_name IN ('pdf_file_id', 'pdf_fingerprint', 'pdf_status', 'pdf_generated_ts', 'pdf_error_details');

  IF v_col_count < 5 THEN
    RAISE EXCEPTION 'M65 verification failed: expected 5 new columns on document_instance, found %', v_col_count;
  END IF;

  -- Verify indexes exist
  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'document_instance'
    AND indexname IN ('idx_document_instance_pdf_lookup', 'idx_document_instance_pdf_status');

  IF v_idx_count < 2 THEN
    RAISE EXCEPTION 'M65 verification failed: expected 2 new indexes on document_instance, found %', v_idx_count;
  END IF;

  RAISE NOTICE 'M65 complete: document_instance PDF pipeline columns and indexes verified successfully.';
END
$$;

COMMIT;
