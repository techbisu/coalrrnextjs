-- M44 (Cross) - dead-table cleanup. Applied 2026-09-15; recorded for reproducibility.
-- Drops only objects with 0 rows, 0 code refs, 0 DB-object refs, 0 FK children, no M1-M10 need.
BEGIN;
DROP TABLE IF EXISTS public.mst_mouza;
DROP TABLE IF EXISTS public.download_log;
DROP TABLE IF EXISTS public.audit_download;
DROP TABLE IF EXISTS public.paf_census_record;
DO $$
DECLARE v_left INT;
BEGIN
  SELECT COUNT(*) INTO v_left FROM information_schema.tables
   WHERE table_schema = 'public'
     AND table_name IN ('mst_mouza','download_log','audit_download','paf_census_record');
  IF v_left <> 0 THEN
    RAISE EXCEPTION 'M44: % dead table(s) still present', v_left;
  END IF;
  RAISE NOTICE 'M44 verified: 4 dead tables absent';
END $$;
COMMIT;
