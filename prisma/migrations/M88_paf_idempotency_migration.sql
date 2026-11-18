-- M88_paf_idempotency_migration.sql
-- PAF Census Import Idempotency - Prevents duplicate imports
-- Applied: 2026-11-13

-- 1. Unique constraint on import_quarantine to prevent duplicate row processing
-- Same proposal + same batch + same row number = duplicate import attempt
ALTER TABLE paf.import_quarantine
  ADD CONSTRAINT uq_paf_import_quarantine_idempotency
  UNIQUE (proposal_id, batch_id, row_number);

-- 2. Partial unique index on head_pan_hash per batch to prevent same family imported twice in one batch
CREATE UNIQUE INDEX IF NOT EXISTS uq_paf_import_quarantine_pan_batch
  ON paf.import_quarantine (batch_id, head_pan_hash)
  WHERE head_pan_hash IS NOT NULL;