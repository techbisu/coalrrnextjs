-- MIGRATION M115: SIMPLIFY appoint_nominee() — ATOMIC APPOINTMENT DELEGATION
-- Phase 16 Plan 16.04 — Employment Module (M10) Production Readiness
--
-- Purpose:
--   Strip redundant inline 8-gate SQL checks from employment.appoint_nominee()
--   (gates now executed fail-closed in WorkflowSpineEngine.route() + CheckApplicationGatesUseCase).
--   Validate v_app.state = 'WEBSITE_PUBLICATION' (Part B2 predecessor of APPOINTED, NOT PROPOSAL_DRAFTED!).
--   Write appointment_data JSONB (post_title, unit_cd, joining_date) — NOT application.state
--     (Spine owns application.state as single writer).
--   Remove EXCEPTION WHEN OTHERS exception swallow — let PostgreSQL raise errors
--     so WorkflowSpineEngine.route() can roll back the transaction cleanly.
--   Return tuple: (out_success BOOLEAN, out_serial_code VARCHAR, out_sequence INTEGER,
--                  out_ledger_id UUID, out_message TEXT)
--
-- Delivery: Manual execution per DEC-1. After execution:
--   npx prisma db pull && npx prisma generate
--   npx tsc --noEmit (verify zero TypeScript errors)
--
-- Depends on: M114 (chk_app_state with WEBSITE_PUBLICATION/APPOINTED,
--             uq_entitlement_ledger_job_consumed_pan partial unique index)

BEGIN;

-- ═════════════════════════════════════════════════════════════════════════════════════
-- SECTION 1: PRE-FLIGHT INVARIANT CHECKS
-- ═════════════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_app_count INT;
  v_pool_count INT;
BEGIN
  -- Check 1: Verify WEBSITE_PUBLICATION state exists in chk_app_state
  SELECT COUNT(*) INTO v_app_count
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE con.conname = 'chk_app_state'
    AND nsp.nspname = 'employment'
    AND rel.relname = 'application'
    AND pg_get_constraintdef(con.oid) LIKE '%WEBSITE_PUBLICATION%';

  IF v_app_count = 0 THEN
    RAISE EXCEPTION 'M115 pre-flight: chk_app_state on employment.application missing WEBSITE_PUBLICATION — run M114 first';
  END IF;

  -- Check 2: Verify uq_entitlement_ledger_job_consumed_pan partial unique index exists
  SELECT COUNT(*) INTO v_pool_count
  FROM pg_indexes
  WHERE indexname = 'uq_entitlement_ledger_job_consumed_pan';

  IF v_pool_count = 0 THEN
    RAISE EXCEPTION 'M115 pre-flight: uq_entitlement_ledger_job_consumed_pan index missing — run M114 first';
  END IF;

  RAISE NOTICE 'M115 pre-flight checks passed';
END $$;

-- ═════════════════════════════════════════════════════════════════════════════════════
-- SECTION 2: SIMPLIFY employment.appoint_nominee()
-- ═════════════════════════════════════════════════════════════════════════════════════

-- Drop existing function first — CREATE OR REPLACE cannot change return type
-- (old: (success, out_serial_code, error_code, error_message)
--  new: (out_success, out_serial_code, out_sequence, out_ledger_id, out_message))
DROP FUNCTION IF EXISTS employment.appoint_nominee(UUID, VARCHAR, VARCHAR, VARCHAR, DATE);

CREATE OR REPLACE FUNCTION employment.appoint_nominee(
  p_application_id UUID,
  p_actor          VARCHAR(64),
  p_post_title     VARCHAR(100),
  p_unit_cd        VARCHAR(30),
  p_joining_date   DATE
)
RETURNS TABLE (
  out_success      BOOLEAN,
  out_serial_code  VARCHAR(40),
  out_sequence     INTEGER,
  out_ledger_id    UUID,
  out_message      TEXT
) AS $$
DECLARE
  v_app           employment.application%ROWTYPE;
  v_pool          employment.nominee_pool%ROWTYPE;
  v_proj_sanc     INT;
  v_proj_consumed INT;
  v_remaining     INT;
  v_next_serial   INT;
  v_serial_code   VARCHAR(40);
  v_ledger_id     UUID;
BEGIN
  -- ── Structural pre-state validation ──
  -- Validate WEBSITE_PUBLICATION (Part B2 predecessor of APPOINTED, NOT PROPOSAL_DRAFTED!)
  SELECT * INTO v_app
  FROM employment.application
  WHERE application_id = p_application_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'appoint_nominee: application % not found', p_application_id
      USING ERRCODE = 'P0001';
  END IF;

  IF v_app.state <> 'WEBSITE_PUBLICATION' THEN
    RAISE EXCEPTION 'appoint_nominee: expected state WEBSITE_PUBLICATION, actual %', v_app.state
      USING ERRCODE = 'P0001';
  END IF;

  -- ── Structural project lock (single-writer quota serialization) ──
  SELECT total_emp_sanctioned INTO v_proj_sanc
  FROM master.project
  WHERE proj_cd = v_app.project_id
  FOR UPDATE;

  -- Quota DERIVED from entitlement_ledger (no stored counter — C2)
  SELECT COUNT(*)::INT INTO v_proj_consumed
  FROM disbursement.entitlement_ledger
  WHERE proj_cd = v_app.project_id
    AND delta_type = 'JOB_CONSUMED';

  v_remaining := COALESCE(v_proj_sanc, 0) - v_proj_consumed;

  IF v_remaining < 1 THEN
    RAISE EXCEPTION 'appoint_nominee: quota exhausted (sanctioned=%s consumed=%s)',
      COALESCE(v_proj_sanc, 0), v_proj_consumed
      USING ERRCODE = 'P0001';
  END IF;

  -- ── Fetch pool ──
  SELECT * INTO v_pool
  FROM employment.nominee_pool
  WHERE pool_id = v_app.nominee_pool_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'appoint_nominee: nominee pool % not found for application %',
      v_app.nominee_pool_id, p_application_id
      USING ERRCODE = 'P0001';
  END IF;

  -- ── Atomic serial allocation ──
  INSERT INTO employment.job_serial_sequence (project_id, last_serial, updt_ts)
  VALUES (v_app.project_id, 1, date_part('epoch', now()))
  ON CONFLICT (project_id) DO UPDATE
    SET last_serial = employment.job_serial_sequence.last_serial + 1,
        updt_ts     = date_part('epoch', now())
  RETURNING last_serial INTO v_next_serial;

  v_serial_code := 'JOB/' || v_app.project_id || '/' || LPAD(v_next_serial::TEXT, 4, '0');

  -- ── AREA_CONSUMED ledger entry ──
  v_ledger_id := gen_random_uuid()::UUID;

  INSERT INTO disbursement.entitlement_ledger (
    entry_id, proj_cd, delta_type,
    owner_id, payee_pan_hash, nominee_pool_id, employment_app_id,
    area_delta_acres, job_serial_no, job_serial_code,
    reason, entry_by
  ) VALUES (
    v_ledger_id::TEXT,
    v_app.project_id, 'AREA_CONSUMED',
    v_app.nominee_owner_id, v_app.nominee_pan_hash,
    v_app.nominee_pool_id::TEXT, v_app.application_id::TEXT,
    v_pool.pooled_acreage, v_next_serial, v_serial_code,
    format('Pool acreage consumed for employment appointment — serial %s', v_serial_code),
    p_actor
  );

  -- ── JOB_CONSUMED ledger entry (trigger chk_no_duplicate_job is the DB backstop) ──
  INSERT INTO disbursement.entitlement_ledger (
    entry_id, proj_cd, delta_type,
    owner_id, payee_pan_hash, nominee_pool_id, employment_app_id,
    job_delta, job_serial_no, job_serial_code,
    reason, entry_by
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_app.project_id, 'JOB_CONSUMED',
    v_app.nominee_owner_id, v_app.nominee_pan_hash,
    v_app.nominee_pool_id::TEXT, v_app.application_id::TEXT,
    1, v_next_serial, v_serial_code,
    format('Job serial %s consumed from project quota', v_serial_code),
    p_actor
  );

  -- ── Pool → CONSUMED (irreversible) ──
  UPDATE employment.nominee_pool
  SET status                = 'CONSUMED',
      apply_button_unlocked = FALSE,
      consumed_ts           = date_part('epoch', now()),
      updt_ts               = date_part('epoch', now()),
      updt_by               = p_actor
  WHERE pool_id = v_app.nominee_pool_id;

  -- ── Active contributions → CONSUMED ──
  UPDATE employment.nominee_pool_contribution
  SET status      = 'CONSUMED',
      consumed_ts = date_part('epoch', now()),
      updt_ts     = date_part('epoch', now()),
      updt_by     = p_actor
  WHERE pool_id = v_app.nominee_pool_id
    AND status  = 'ACTIVE';

  -- ── appointment_data JSONB (post_title, unit_cd, joining_date) ──
  -- NOTE: application.state is NOT written here — Spine owns state as single writer.
  UPDATE employment.application
  SET appointment_data = jsonb_build_object(
    'appointed_ts',         date_part('epoch', now()),
    'appointed_by',         p_actor,
    'post_title',           p_post_title,
    'unit_cd',              p_unit_cd,
    'joining_date',         p_joining_date,
    'job_serial_no',        v_next_serial,
    'job_serial_code',      v_serial_code,
    'quota_total',          v_proj_sanc,
    'quota_remaining_at_appointment', v_remaining - 1,
    'quota_position',       v_next_serial::TEXT || ' of ' || v_proj_sanc::TEXT
  ),
  updt_by  = p_actor,
  updt_ts  = date_part('epoch', now())
  WHERE application_id = p_application_id;

  -- ── Return success tuple ──
  out_success    := TRUE;
  out_serial_code := v_serial_code;
  out_sequence   := v_next_serial;
  out_ledger_id  := v_ledger_id;
  out_message    := NULL;

  RETURN;

EXCEPTION
  WHEN OTHERS THEN
    -- RAISE EXCEPTION propagates to WorkflowSpineEngine.route() for transaction rollback.
    -- Do NOT swallow — fail closed.
    RAISE;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION employment.appoint_nominee IS
  'Atomic appointment delegate for M10 (single-writer Spine architecture).
   Validates v_app.state = WEBSITE_PUBLICATION (Part B2 predecessor of APPOINTED).
   Keeps: project row-lock, quota derivation, serial allocation,
          AREA_CONSUMED + JOB_CONSUMED ledger inserts, pool/contribution CONSUMED updates,
          appointment_data JSONB write.
   Removes: duplicate inline 8-gate SQL checks (now in Spine guards),
             application.state write (Spine owns state),
             EXCEPTION WHEN OTHERS swallow (fail closed via RAISE).
   Returns (out_success, out_serial_code, out_sequence, out_ledger_id, out_message).';

-- ═════════════════════════════════════════════════════════════════════════════════════
-- SECTION 3: POST-DDL ASSERTIONS
-- ═════════════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_proc_exists BOOLEAN;
  v_has_when_others BOOLEAN;
  v_has_state_write BOOLEAN;
  v_has_appointment_data BOOLEAN;
BEGIN
  -- Verify function exists
  SELECT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'employment' AND p.proname = 'appoint_nominee'
  ) INTO v_proc_exists;

  IF NOT v_proc_exists THEN
    RAISE EXCEPTION 'M115 post-DDL: employment.appoint_nominee function missing';
  END IF;

  -- Verify no EXCEPTION WHEN OTHERS swallow remains (fail-closed requirement).
  -- EXCEPTION WHEN OTHERS THEN RAISE is OK — it propagates to Spine for rollback.
  -- EXCEPTION WHEN OTHERS THEN RETURN is NOT OK — it swallows the error.
  SELECT pg_get_functiondef(p.oid) LIKE '%WHEN OTHERS THEN RETURN%' INTO v_has_when_others
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'employment' AND p.proname = 'appoint_nominee';

  IF v_has_when_others THEN
    RAISE EXCEPTION 'M115 post-DDL: appoint_nominee still contains EXCEPTION WHEN OTHERS — fail-closed violation';
  END IF;

  -- Verify appointment_data is written
  SELECT pg_get_functiondef(p.oid) LIKE '%appointment_data%' INTO v_has_appointment_data
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'employment' AND p.proname = 'appoint_nominee';

  IF NOT v_has_appointment_data THEN
    RAISE EXCEPTION 'M115 post-DDL: appoint_nominee does not write appointment_data';
  END IF;

  -- Verify application.state is NOT written inside the proc
  SELECT pg_get_functiondef(p.oid) LIKE '%state = %APPOINTED%' INTO v_has_state_write
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'employment' AND p.proname = 'appoint_nominee';

  IF v_has_state_write THEN
    RAISE EXCEPTION 'M115 post-DDL: appoint_nominee still writes application.state — single-writer violation';
  END IF;

  RAISE NOTICE 'M115 post-DDL assertions passed';
END $$;

COMMIT;
