-- =========================================================================================
-- COALRR MIGRATION M114: EMPLOYMENT MODULE (M9/M10) PRODUCTION-READINESS DDL FOUNDATION
-- =========================================================================================
-- Migration File : db/migrations/M114_employment_production_readiness_ddl.sql
-- Modules        : M9 (Nominee Pooling), M10 (Employment Application), M8 (Entitlement Ledger)
-- Invariant Targets: BR-1, BR-10, BR-58, BR-60, DEC-1, DEC-6, DEC-7, DEC-40
--
-- Purpose:
--   1. Fail-closed preflight invariant assertions (no POOLING/THRESHOLD_MET legacy app rows,
--      no duplicate active applications per pool_id, no duplicate JOB_CONSUMED PANs).
--   2. Widen employment.nominee_pool.status from VARCHAR(20) to VARCHAR(32) (preserving
--      public.nominee_pool view, uq_nominee_pool_proj_pan_active, and
--      trg_nominee_candidate_not_appointed — 'APPLICATION_SUBMITTED' is 21 chars) and update
--      chk_pool_status to allow 'APPLICATION_SUBMITTED'.
--   3. Replace employment.fn_update_pool_progress() (preserving M49 trg_pool_progress math
--      and chk_threshold_met invariant) so 'APPLICATION_SUBMITTED', 'CONSUMED', and
--      'CANCELLED' pool statuses are never overwritten back to 'THRESHOLD_MET' or 'FORMING'.
--   4. Ensure employment.application has proposal_details JSONB & appointment_data JSONB,
--      align state DEFAULT to 'FORM_V_SUBMITTED', and update chk_app_state to canonical
--      Part B2 states ('FORM_V_SUBMITTED', 'ACCEPTED', 'UNIT_VERIFICATION',
--      'PROPOSAL_DRAFTED', 'AREA_VERIFICATION', 'HQ_SCREENING', 'WEBSITE_PUBLICATION',
--      'APPOINTED', 'REJECTED').
--   5. Create partial unique indexes uq_emp_app_pool_active and
--      uq_entitlement_ledger_job_consumed_pan.
--
-- Execution Policy (AGENTS.md / DEC-1):
--   - DO NOT run via prisma migrate dev. Review and execute manually against PostgreSQL,
--     then run: npx prisma db pull && npx prisma generate
--   - Safe to re-run (transaction-wrapped and 100% idempotent).
-- =========================================================================================

BEGIN;

-- -----------------------------------------------------------------------------------------
-- 1. PREFLIGHT INVARIANT ASSERTIONS (FAIL-CLOSED)
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_cnt INT;
BEGIN
  -- Check 1a: No legacy POOLING / THRESHOLD_MET rows in employment.application
  SELECT COUNT(*) INTO v_cnt
  FROM employment.application
  WHERE state IN ('POOLING', 'THRESHOLD_MET');

  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'M114 Preflight Failed: % row(s) in employment.application still have legacy state POOLING/THRESHOLD_MET — remediate before updating chk_app_state', v_cnt;
  END IF;

  -- Check 1b: All existing employment.application rows conform to the canonical 9-state set
  SELECT COUNT(*) INTO v_cnt
  FROM employment.application
  WHERE state IS NULL
     OR state NOT IN (
       'FORM_V_SUBMITTED',
       'ACCEPTED',
       'UNIT_VERIFICATION',
       'PROPOSAL_DRAFTED',
       'AREA_VERIFICATION',
       'HQ_SCREENING',
       'WEBSITE_PUBLICATION',
       'APPOINTED',
       'REJECTED'
     );

  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'M114 Preflight Failed: % row(s) in employment.application have non-canonical state outside Part B2 target set', v_cnt;
  END IF;

  -- Check 2: Zero duplicate active (non-REJECTED) applications per pool_id
  SELECT COUNT(*) INTO v_cnt
  FROM (
    SELECT pool_id
    FROM employment.application
    WHERE state NOT IN ('REJECTED')
    GROUP BY pool_id
    HAVING COUNT(*) > 1
  ) dup_pools;

  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'M114 Preflight Failed: % pool_id(s) have multiple active (non-REJECTED) rows in employment.application — resolve before creating uq_emp_app_pool_active', v_cnt;
  END IF;

  -- Check 3: Zero duplicate JOB_CONSUMED PAN rows in disbursement.entitlement_ledger
  SELECT COUNT(*) INTO v_cnt
  FROM (
    SELECT payee_pan_hash
    FROM disbursement.entitlement_ledger
    WHERE delta_type = 'JOB_CONSUMED'
      AND payee_pan_hash IS NOT NULL
    GROUP BY payee_pan_hash
    HAVING COUNT(*) > 1
  ) dup_pans;

  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'M114 Preflight Failed: % payee_pan_hash value(s) have duplicate JOB_CONSUMED entries in disbursement.entitlement_ledger — resolve before creating uq_entitlement_ledger_job_consumed_pan', v_cnt;
  END IF;

  -- Check 4: All existing employment.nominee_pool rows conform to target chk_pool_status
  SELECT COUNT(*) INTO v_cnt
  FROM employment.nominee_pool
  WHERE status IS NULL
     OR status NOT IN ('FORMING', 'THRESHOLD_MET', 'APPLICATION_SUBMITTED', 'CONSUMED', 'CANCELLED');

  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'M114 Preflight Failed: % row(s) in employment.nominee_pool have unexpected status outside chk_pool_status target set', v_cnt;
  END IF;

  RAISE NOTICE 'M114 Preflight Passed: all invariants satisfied (0 legacy app states, 0 duplicate active pool apps, 0 duplicate JOB_CONSUMED PANs)';
END $$;

-- -----------------------------------------------------------------------------------------
-- 2. EMPLOYMENT NOMINEE POOL: WIDEN status & UPDATE chk_pool_status
-- -----------------------------------------------------------------------------------------
-- Drop existing status check constraint(s) safely (preserving chk_threshold_met and
-- chk_nominee_pool_acreage_non_negative).
ALTER TABLE employment.nominee_pool
  DROP CONSTRAINT IF EXISTS chk_pool_status;

DO $$
DECLARE
  v_con_name TEXT;
BEGIN
  FOR v_con_name IN
    SELECT con.conname::text
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment'
      AND c.relname = 'nominee_pool'
      AND con.contype = 'c'
      AND EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = c.oid
          AND a.attnum = ANY(con.conkey)
          AND a.attname = 'status'
      )
  LOOP
    EXECUTE format('ALTER TABLE employment.nominee_pool DROP CONSTRAINT IF EXISTS %I', v_con_name);
    RAISE NOTICE 'M114: dropped nominee_pool status check constraint %', v_con_name;
  END LOOP;
END $$;

-- 'APPLICATION_SUBMITTED' is 21 characters; live column is VARCHAR(20).
-- Widen to VARCHAR(32) safely by dropping & recreating dependent view, partial index,
-- and column-list trigger inside the same transaction (DEC-8 / M113 pattern).
DO $$
DECLARE
  v_status_len INT;
BEGIN
  SELECT character_maximum_length INTO v_status_len
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool'
    AND column_name = 'status';

  IF COALESCE(v_status_len, 32) < 32 THEN
    DROP VIEW IF EXISTS public.nominee_pool;
    DROP INDEX IF EXISTS employment.uq_nominee_pool_proj_pan_active;
    DROP TRIGGER IF EXISTS trg_nominee_candidate_not_appointed ON employment.nominee_pool;

    ALTER TABLE employment.nominee_pool
      ALTER COLUMN status TYPE VARCHAR(32);

    CREATE UNIQUE INDEX IF NOT EXISTS uq_nominee_pool_proj_pan_active
      ON employment.nominee_pool (proj_cd, nominee_pan_hash)
      WHERE ((status)::text <> 'REVOKED'::text);

    IF EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'employment'
        AND p.proname = 'chk_nominee_not_previously_appointed'
    ) THEN
      CREATE TRIGGER trg_nominee_candidate_not_appointed
        BEFORE INSERT OR UPDATE OF nominee_pan_hash, status
        ON employment.nominee_pool
        FOR EACH ROW
        EXECUTE FUNCTION employment.chk_nominee_not_previously_appointed();
    END IF;

    CREATE OR REPLACE VIEW public.nominee_pool AS
      SELECT
        (pool_id)::text                         AS id,
        nominee_pan_hash                        AS nominee_aadhaar_hash,
        nominee_name,
        proj_cd                                 AS project_id,
        pooled_acreage,
        status,
        threshold_met,
        apply_button_unlocked,
        entry_by,
        updt_by,
        to_timestamp((entry_ts)::double precision) AS entry_ts,
        to_timestamp((updt_ts)::double precision)  AS updt_ts
      FROM employment.nominee_pool;

    COMMENT ON VIEW public.nominee_pool IS
      'Compatibility shim -> employment.nominee_pool.
   DO NOT write to this view. Remove once application code is updated.';

    RAISE NOTICE 'M114: widened employment.nominee_pool.status from VARCHAR(%) to VARCHAR(32)', v_status_len;
  ELSE
    RAISE NOTICE 'M114: employment.nominee_pool.status already VARCHAR(%) >= 32 — skipping widen', v_status_len;
  END IF;
END $$;

ALTER TABLE employment.nominee_pool
  ADD CONSTRAINT chk_pool_status CHECK (
    status IN ('FORMING', 'THRESHOLD_MET', 'APPLICATION_SUBMITTED', 'CONSUMED', 'CANCELLED')
  );

-- -----------------------------------------------------------------------------------------
-- 3. REPLACE employment.fn_update_pool_progress() (M49 PRESERVATION + APPLICATION_SUBMITTED)
-- -----------------------------------------------------------------------------------------
-- Preserves live M49 behavior (pooled_acreage math, chk_threshold_met consistency,
-- apply_button_unlocked) while guaranteeing that 'APPLICATION_SUBMITTED', 'CONSUMED', and
-- 'CANCELLED' statuses are NEVER overwritten back to 'FORMING' or 'THRESHOLD_MET'.
CREATE OR REPLACE FUNCTION employment.fn_update_pool_progress()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_pool_id        UUID;
  v_total          NUMERIC(10,4);
  v_threshold      NUMERIC(10,4) := 2.0000; -- mirrors employmentConfig.minPoolAcreage
  v_current_status VARCHAR(32);
BEGIN
  v_pool_id := COALESCE(NEW.pool_id, OLD.pool_id);

  SELECT status
    INTO v_current_status
    FROM employment.nominee_pool
   WHERE pool_id = v_pool_id;

  -- Terminal pools are immutable with respect to contribution progress.
  -- Preserves pooled_acreage/threshold_met snapshot when appoint_nominee marks
  -- contributions CONSUMED, and never re-unlocks CONSUMED or CANCELLED pools.
  IF NOT FOUND OR v_current_status IN ('CONSUMED', 'CANCELLED') THEN
    RETURN NULL;
  END IF;

  -- Sum ACTIVE contributions only. REVOKED and CONSUMED do not count.
  SELECT COALESCE(SUM(share_acres), 0.0000)
    INTO v_total
    FROM employment.nominee_pool_contribution
   WHERE pool_id = v_pool_id
     AND status = 'ACTIVE';

  -- Update pool:
  --  - Recomputes pooled_acreage and threshold_met (satisfies chk_threshold_met)
  --  - Preserves 'APPLICATION_SUBMITTED' (and terminal 'CONSUMED'/'CANCELLED')
  --  - Keeps apply_button_unlocked FALSE once APPLICATION_SUBMITTED/CONSUMED/CANCELLED
  UPDATE employment.nominee_pool
     SET pooled_acreage        = v_total,
         threshold_met         = (v_total >= v_threshold),
         apply_button_unlocked = CASE
           WHEN status IN ('CONSUMED', 'CANCELLED', 'APPLICATION_SUBMITTED') THEN FALSE
           ELSE (v_total >= v_threshold)
         END,
         status                = CASE
           WHEN status IN ('CONSUMED', 'CANCELLED', 'APPLICATION_SUBMITTED') THEN status
           WHEN v_total >= v_threshold THEN 'THRESHOLD_MET'
           ELSE 'FORMING'
         END,
         updt_ts               = date_part('epoch', now())
   WHERE pool_id = v_pool_id
     AND status NOT IN ('CONSUMED', 'CANCELLED');

  RETURN NULL; -- AFTER trigger, return value ignored
END;
$$;

-- Ensure trg_pool_progress remains bound to employment.nominee_pool_contribution (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment'
      AND c.relname = 'nominee_pool_contribution'
      AND t.tgname = 'trg_pool_progress'
      AND NOT t.tgisinternal
  ) THEN
    CREATE TRIGGER trg_pool_progress
      AFTER INSERT OR UPDATE OR DELETE
      ON employment.nominee_pool_contribution
      FOR EACH ROW
      EXECUTE FUNCTION employment.fn_update_pool_progress();
    RAISE NOTICE 'M114: attached trg_pool_progress to employment.nominee_pool_contribution';
  END IF;
END $$;

-- -----------------------------------------------------------------------------------------
-- 4. EMPLOYMENT APPLICATION: JSONB COLUMNS, DEFAULT & CANONICAL chk_app_state
-- -----------------------------------------------------------------------------------------
ALTER TABLE employment.application
  ADD COLUMN IF NOT EXISTS proposal_details JSONB;

ALTER TABLE employment.application
  ADD COLUMN IF NOT EXISTS appointment_data JSONB;

COMMENT ON COLUMN employment.application.proposal_details IS
  'Unit advisory posting proposal captured at PROPOSAL_DRAFTED (recommended_unit_cd, recommended_post_title, proposal_notes). Distinct from final GM_LRE appointment_data.';

-- Drop existing state check constraint(s) dynamically (preserving chk_app_gender)
ALTER TABLE employment.application
  DROP CONSTRAINT IF EXISTS chk_app_state;

ALTER TABLE employment.application
  DROP CONSTRAINT IF EXISTS application_state_check;

DO $$
DECLARE
  v_con_name TEXT;
BEGIN
  FOR v_con_name IN
    SELECT con.conname::text
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment'
      AND c.relname = 'application'
      AND con.contype = 'c'
      AND (
        con.conname IN ('chk_app_state', 'application_state_check')
        OR EXISTS (
          SELECT 1
          FROM pg_attribute a
          WHERE a.attrelid = c.oid
            AND a.attnum = ANY(con.conkey)
            AND a.attname = 'state'
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE employment.application DROP CONSTRAINT IF EXISTS %I', v_con_name);
    RAISE NOTICE 'M114: dropped application state constraint %', v_con_name;
  END LOOP;
END $$;

-- Align default from obsolete 'POOLING' to canonical initial state 'FORM_V_SUBMITTED'
ALTER TABLE employment.application
  ALTER COLUMN state SET DEFAULT 'FORM_V_SUBMITTED';

ALTER TABLE employment.application
  ADD CONSTRAINT chk_app_state CHECK (
    state IN (
      'FORM_V_SUBMITTED',
      'ACCEPTED',
      'UNIT_VERIFICATION',
      'PROPOSAL_DRAFTED',
      'AREA_VERIFICATION',
      'HQ_SCREENING',
      'WEBSITE_PUBLICATION',
      'APPOINTED',
      'REJECTED'
    )
  );

-- -----------------------------------------------------------------------------------------
-- 5. PARTIAL UNIQUE INDEXES FOR CONCURRENCY & LIFETIME BR-1 INTEGRITY
-- -----------------------------------------------------------------------------------------
-- Prevent concurrent double-submission of active applications against the same nominee pool
-- while allowing re-submission only if prior application was REJECTED.
CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_app_pool_active
  ON employment.application (pool_id)
  WHERE state NOT IN ('REJECTED');

-- Prevent duplicate cross-project lifetime employment per PAN in entitlement_ledger (BR-1)
CREATE UNIQUE INDEX IF NOT EXISTS uq_entitlement_ledger_job_consumed_pan
  ON disbursement.entitlement_ledger (payee_pan_hash)
  WHERE delta_type = 'JOB_CONSUMED' AND payee_pan_hash IS NOT NULL;

-- -----------------------------------------------------------------------------------------
-- 6. POST-DDL FAIL-VISIBLE VERIFICATION BLOCK
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_pool_status_def  TEXT;
  v_app_state_def    TEXT;
  v_fn_def           TEXT;
  v_status_len       INT;
  v_col_count        INT;
  v_idx_count        INT;
  v_trg_count        INT;
  v_view_count       INT;
  v_thresh_chk_count INT;
  v_app_default      TEXT;
BEGIN
  -- Verify widened nominee_pool.status column & public.nominee_pool view
  SELECT character_maximum_length INTO v_status_len
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'nominee_pool'
    AND column_name = 'status';
  IF COALESCE(v_status_len, 0) < 32 THEN
    RAISE EXCEPTION 'M114 Verification Failed: employment.nominee_pool.status length is %, expected >= 32', v_status_len;
  END IF;

  SELECT COUNT(*) INTO v_view_count
  FROM information_schema.views
  WHERE table_schema = 'public'
    AND table_name = 'nominee_pool';
  IF v_view_count <> 1 THEN
    RAISE EXCEPTION 'M114 Verification Failed: compatibility view public.nominee_pool missing';
  END IF;

  -- Verify chk_pool_status and preserved chk_threshold_met
  SELECT pg_get_constraintdef(con.oid) INTO v_pool_status_def
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'employment'
    AND c.relname = 'nominee_pool'
    AND con.conname = 'chk_pool_status';
  IF v_pool_status_def IS NULL OR v_pool_status_def NOT LIKE '%APPLICATION_SUBMITTED%' THEN
    RAISE EXCEPTION 'M114 Verification Failed: chk_pool_status missing APPLICATION_SUBMITTED (%)', v_pool_status_def;
  END IF;

  SELECT COUNT(*) INTO v_thresh_chk_count
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'employment'
    AND c.relname = 'nominee_pool'
    AND con.conname = 'chk_threshold_met';
  IF v_thresh_chk_count <> 1 THEN
    RAISE EXCEPTION 'M114 Verification Failed: chk_threshold_met missing on employment.nominee_pool';
  END IF;

  -- Verify fn_update_pool_progress & trg_pool_progress binding
  SELECT pg_get_functiondef('employment.fn_update_pool_progress()'::regprocedure) INTO v_fn_def;
  IF v_fn_def IS NULL
     OR v_fn_def NOT LIKE '%APPLICATION_SUBMITTED%'
     OR v_fn_def NOT LIKE '%CANCELLED%' THEN
    RAISE EXCEPTION 'M114 Verification Failed: fn_update_pool_progress() does not preserve APPLICATION_SUBMITTED/CANCELLED';
  END IF;

  SELECT COUNT(DISTINCT trigger_name) INTO v_trg_count
  FROM information_schema.triggers
  WHERE event_object_schema = 'employment'
    AND event_object_table = 'nominee_pool_contribution'
    AND trigger_name = 'trg_pool_progress';
  IF v_trg_count <> 1 THEN
    RAISE EXCEPTION 'M114 Verification Failed: trg_pool_progress missing on employment.nominee_pool_contribution';
  END IF;

  -- Verify employment.application columns, default & chk_app_state
  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'application'
    AND column_name IN ('proposal_details', 'appointment_data')
    AND data_type = 'jsonb';
  IF v_col_count <> 2 THEN
    RAISE EXCEPTION 'M114 Verification Failed: expected 2 jsonb columns (proposal_details, appointment_data), found %', v_col_count;
  END IF;

  SELECT column_default INTO v_app_default
  FROM information_schema.columns
  WHERE table_schema = 'employment'
    AND table_name = 'application'
    AND column_name = 'state';
  IF v_app_default IS NULL OR v_app_default NOT LIKE '%FORM_V_SUBMITTED%' THEN
    RAISE EXCEPTION 'M114 Verification Failed: employment.application.state default is %, expected FORM_V_SUBMITTED', v_app_default;
  END IF;

  SELECT pg_get_constraintdef(con.oid) INTO v_app_state_def
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'employment'
    AND c.relname = 'application'
    AND con.conname = 'chk_app_state';
  IF v_app_state_def IS NULL
     OR v_app_state_def NOT LIKE '%ACCEPTED%'
     OR v_app_state_def NOT LIKE '%PROPOSAL_DRAFTED%'
     OR v_app_state_def LIKE '%POOLING%'
     OR v_app_state_def LIKE '%THRESHOLD_MET%' THEN
    RAISE EXCEPTION 'M114 Verification Failed: chk_app_state definition unexpected: %', v_app_state_def;
  END IF;

  -- Verify partial unique indexes (plus preserved uq_nominee_pool_proj_pan_active)
  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE (schemaname = 'employment' AND tablename = 'application' AND indexname = 'uq_emp_app_pool_active')
     OR (schemaname = 'disbursement' AND tablename = 'entitlement_ledger' AND indexname = 'uq_entitlement_ledger_job_consumed_pan')
     OR (schemaname = 'employment' AND tablename = 'nominee_pool' AND indexname = 'uq_nominee_pool_proj_pan_active');
  IF v_idx_count <> 3 THEN
    RAISE EXCEPTION 'M114 Verification Failed: expected 3 unique indexes, found %', v_idx_count;
  END IF;

  RAISE NOTICE 'M114 VERIFICATION SUCCESSFUL: chk_pool_status, fn_update_pool_progress, chk_app_state, proposal_details/appointment_data, uq_emp_app_pool_active, uq_entitlement_ledger_job_consumed_pan verified.';
END $$;

COMMIT;

-- =========================================================================================
-- READ-ONLY VERIFICATION QUERIES (run after COMMIT in pgAdmin / psql)
-- =========================================================================================
-- 1. Verify employment.nominee_pool status width & CHECK constraints:
-- SELECT column_name, data_type, character_maximum_length, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'status';
--
-- SELECT con.conname, pg_get_constraintdef(con.oid) AS definition
-- FROM pg_constraint con
-- JOIN pg_class c ON c.oid = con.conrelid
-- JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'employment' AND c.relname IN ('nominee_pool', 'application') AND con.contype = 'c'
-- ORDER BY c.relname, con.conname;
--
-- 2. Verify employment.application columns (proposal_details, appointment_data, state default):
-- SELECT column_name, data_type, is_nullable, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'employment' AND table_name = 'application'
--   AND column_name IN ('state', 'proposal_details', 'appointment_data')
-- ORDER BY ordinal_position;
--
-- 3. Verify partial unique indexes on employment.application & disbursement.entitlement_ledger:
-- SELECT schemaname, tablename, indexname, indexdef
-- FROM pg_indexes
-- WHERE indexname IN (
--   'uq_emp_app_pool_active',
--   'uq_entitlement_ledger_job_consumed_pan',
--   'uq_nominee_pool_proj_pan_active'
-- )
-- ORDER BY schemaname, tablename, indexname;
--
-- 4. Verify updated pool progress trigger function & binding:
-- SELECT pg_get_functiondef('employment.fn_update_pool_progress()'::regprocedure);
-- SELECT trigger_name, event_manipulation, action_timing
-- FROM information_schema.triggers
-- WHERE event_object_schema = 'employment' AND event_object_table = 'nominee_pool_contribution';
