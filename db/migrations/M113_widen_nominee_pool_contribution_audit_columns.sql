-- COALRR MIGRATION: M113 — Widen employment.nominee_pool_contribution Audit Columns
--
-- Root Cause:
--   M47 created employment.nominee_pool_contribution with entry_by VARCHAR(10) and
--   updt_by VARCHAR(10), whereas employment.nominee_pool uses VARCHAR(64) and
--   citizen.account.id / auth actor IDs are 36-char UUIDs.
--   POST /api/claims/nomination-form-a passes the 36-char actorId into
--   tx.employment_nominee_pool_contribution.upsert() (create.entry_by / update.updt_by),
--   causing PostgreSQL SQLSTATE 22001 / Prisma P2000 ("value too long for column's type").
--   Truncating entry_by in app code is NOT safe because GET/PATCH authorization checks
--   compare contribution.entry_by === citizen.id.
--
-- Complication:
--   public.nominee_pool_contribution is a compatibility view selecting entry_by and updt_by
--   from employment.nominee_pool_contribution; PostgreSQL forbids ALTER COLUMN TYPE while
--   a view depends on those columns, so the view is dropped and recreated verbatim inside
--   the same transaction (mirroring M43_fix_audit_by_columns.sql).
--
-- Execution Policy: Execute manually against PostgreSQL, then run:
--   npx prisma db pull && npx prisma generate

BEGIN;

DO $$
DECLARE
  v_entry_len INT;
  v_updt_len  INT;
BEGIN
  SELECT character_maximum_length INTO v_entry_len
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool_contribution'
    AND column_name = 'entry_by';

  SELECT character_maximum_length INTO v_updt_len
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool_contribution'
    AND column_name = 'updt_by';

  IF COALESCE(v_entry_len, 64) < 64 OR COALESCE(v_updt_len, 64) < 64 THEN
    DROP VIEW IF EXISTS public.nominee_pool_contribution;

    IF COALESCE(v_entry_len, 64) < 64 THEN
      ALTER TABLE employment.nominee_pool_contribution
        ALTER COLUMN entry_by TYPE VARCHAR(64);
    END IF;

    IF COALESCE(v_updt_len, 64) < 64 THEN
      ALTER TABLE employment.nominee_pool_contribution
        ALTER COLUMN updt_by TYPE VARCHAR(64);
    END IF;

    CREATE OR REPLACE VIEW public.nominee_pool_contribution AS
      SELECT
        (id)::text AS id,
        (pool_id)::text AS pool_id,
        form_i_claim_id,
        share_reg_id,
        share_acres,
        nomination_source,
        status,
        entry_by,
        updt_by,
        to_timestamp((entry_ts)::double precision) AS entry_ts,
        to_timestamp((updt_ts)::double precision) AS updt_ts
      FROM employment.nominee_pool_contribution;

    COMMENT ON VIEW public.nominee_pool_contribution IS
      'Compatibility shim -> employment.nominee_pool_contribution.
   DO NOT write to this view. Remove once application code is updated.';
  END IF;
END $$;

-- Fail-visible verification
DO $$
DECLARE
  v_entry_len INT;
  v_updt_len  INT;
  v_view_cnt  INT;
BEGIN
  SELECT character_maximum_length INTO v_entry_len
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool_contribution'
    AND column_name = 'entry_by';

  SELECT character_maximum_length INTO v_updt_len
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool_contribution'
    AND column_name = 'updt_by';

  SELECT COUNT(*) INTO v_view_cnt
  FROM information_schema.views
  WHERE table_schema = 'public'
    AND table_name = 'nominee_pool_contribution';

  IF v_entry_len IS DISTINCT FROM 64 OR v_updt_len IS DISTINCT FROM 64 THEN
    RAISE EXCEPTION 'M113 Verification Failed: expected VARCHAR(64) for entry_by/updt_by, got entry_by=%, updt_by=%',
      v_entry_len, v_updt_len;
  END IF;

  IF v_view_cnt <> 1 THEN
    RAISE EXCEPTION 'M113 Verification Failed: compatibility view public.nominee_pool_contribution missing';
  END IF;

  RAISE NOTICE 'M113 VERIFICATION SUCCESSFUL: employment.nominee_pool_contribution.entry_by and updt_by widened to VARCHAR(64).';
END $$;

COMMIT;
