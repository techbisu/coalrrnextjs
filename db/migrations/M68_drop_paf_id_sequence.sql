-- ============================================================================
-- Migration M68: Drop obsolete paf.paf_id_sequence table and compatibility view
--
-- Context:
--   PAF IDs have transitioned to high-entropy 16-hex digital card sample code
--   format (XXXX-AAAA-XXXX-XXXX, e.g., D763-4101-E9FD-ADC9) with embedded area
--   code, verified collision-free directly against paf.paf_family.
--   The sequential table paf.paf_id_sequence and its compatibility view
--   paf.id_sequence are completely obsolete, unused, and bypassed.
-- ============================================================================

BEGIN;

-- 1. Drop compatibility view first
DROP VIEW IF EXISTS paf.id_sequence CASCADE;

-- 2. Drop base table
DROP TABLE IF EXISTS paf.paf_id_sequence CASCADE;

-- 3. Verification block
DO $$
DECLARE
  v_view_exists BOOLEAN;
  v_table_exists BOOLEAN;
BEGIN
  SELECT EXISTS(
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'paf' AND table_name = 'id_sequence'
  ) INTO v_view_exists;

  SELECT EXISTS(
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'paf' AND table_name = 'paf_id_sequence'
  ) INTO v_table_exists;

  IF v_view_exists THEN
    RAISE EXCEPTION 'M68 failed: view paf.id_sequence still exists';
  END IF;

  IF v_table_exists THEN
    RAISE EXCEPTION 'M68 failed: table paf.paf_id_sequence still exists';
  END IF;

  RAISE NOTICE 'M68 verified: paf.id_sequence and paf.paf_id_sequence successfully removed';
END $$;

COMMIT;
