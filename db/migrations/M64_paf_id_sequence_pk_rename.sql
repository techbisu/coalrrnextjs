-- ============================================================================
-- M64: Cosmetic PK constraint rename on paf.paf_id_sequence
--      paf_id_sequence_new_pkey (M63 swap residue) -> paf_id_sequence_pkey
-- ----------------------------------------------------------------------------
-- WHY: M63 built the replacement table as paf.paf_id_sequence_new, so its PK
-- was born named paf_id_sequence_new_pkey and the RENAME swap carried that
-- name onto the live table. Functionally harmless (PK is on proj_cd either
-- way) but the residue name lies about the table and breaks the
-- "<table>_pkey" convention. This rename restores the canonical name.
--
-- SAFETY: single ALTER TABLE ... RENAME CONSTRAINT inside a transaction.
-- No data movement, no index rebuild (rename only updates pg_constraint /
-- pg_class relnames for the backing index). Idempotent: no-ops with NOTICE
-- when already renamed; aborts loudly on any unexpected state.
--
-- MANUAL EXECUTION ONLY (AGENTS.md SQL protocol):
--     psql -U postgres -d coalrrnextjs -f db/migrations/M64_paf_id_sequence_pk_rename.sql
-- Afterwards sync the Prisma schema:
--     npx prisma db pull && npx prisma generate
-- (prisma/schema.prisma paf_id_sequence @id(map:) is aligned to
--  "paf_id_sequence_pkey" in the same change cycle.)
-- ============================================================================

BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'paf.paf_id_sequence'::regclass
           AND conname = 'paf_id_sequence_pkey'
    ) THEN
        RAISE NOTICE 'M64: PK already paf_id_sequence_pkey - nothing to do.';
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'paf.paf_id_sequence'::regclass
           AND conname = 'paf_id_sequence_new_pkey'
    ) THEN
        RAISE EXCEPTION 'M64 aborted: expected residue constraint paf_id_sequence_new_pkey not found on paf.paf_id_sequence - inspect manually.';
    END IF;

    ALTER TABLE paf.paf_id_sequence
        RENAME CONSTRAINT paf_id_sequence_new_pkey TO paf_id_sequence_pkey;

    RAISE NOTICE 'M64 complete: PK renamed to paf_id_sequence_pkey.';
END
$$;

-- Post-apply verification (run manually):
--   SELECT conname FROM pg_constraint
--    WHERE conrelid = 'paf.paf_id_sequence'::regclass AND contype = 'p';
--     -- expect exactly: paf_id_sequence_pkey

COMMIT;
