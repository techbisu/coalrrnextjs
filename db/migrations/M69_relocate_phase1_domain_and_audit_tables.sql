-- ============================================================================
-- Migration M69: Relocate Domain and Audit Tables to Canonical Schemas (Phase 1)
--
-- Domain Alignment:
--   1. public.proposal_snapshot   -> acquisition.proposal_snapshot
--   2. public.captcha_audit_log   -> audit.captcha_audit_log
--   3. public.signed_url_log      -> audit.signed_url_log
--
-- Preserves all primary keys, indexes, table columns, constraints, and rows.
-- ============================================================================

BEGIN;

-- 1. Ensure target schemas exist
CREATE SCHEMA IF NOT EXISTS acquisition;
CREATE SCHEMA IF NOT EXISTS audit;

-- 2. Move proposal_snapshot to acquisition schema
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'proposal_snapshot'
  ) THEN
    ALTER TABLE public.proposal_snapshot SET SCHEMA acquisition;
    RAISE NOTICE 'Moved proposal_snapshot to acquisition schema.';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'acquisition' AND table_name = 'proposal_snapshot'
  ) THEN
    RAISE NOTICE 'proposal_snapshot already in acquisition schema.';
  END IF;
END $$;

-- 3. Move captcha_audit_log to audit schema
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'captcha_audit_log'
  ) THEN
    ALTER TABLE public.captcha_audit_log SET SCHEMA audit;
    RAISE NOTICE 'Moved captcha_audit_log to audit schema.';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'audit' AND table_name = 'captcha_audit_log'
  ) THEN
    RAISE NOTICE 'captcha_audit_log already in audit schema.';
  END IF;
END $$;

-- 4. Move signed_url_log to audit schema
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'signed_url_log'
  ) THEN
    ALTER TABLE public.signed_url_log SET SCHEMA audit;
    RAISE NOTICE 'Moved signed_url_log to audit schema.';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'audit' AND table_name = 'signed_url_log'
  ) THEN
    RAISE NOTICE 'signed_url_log already in audit schema.';
  END IF;
END $$;

-- 5. Verification block
DO $$
DECLARE
  v_wrong_count INT;
BEGIN
  SELECT count(*) INTO v_wrong_count
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name IN ('proposal_snapshot', 'captcha_audit_log', 'signed_url_log');

  IF v_wrong_count > 0 THEN
    RAISE EXCEPTION 'M69 failed: % tables still present in public schema.', v_wrong_count;
  END IF;

  RAISE NOTICE 'M69 verified: all 3 tables successfully relocated to canonical schemas.';
END $$;

COMMIT;
