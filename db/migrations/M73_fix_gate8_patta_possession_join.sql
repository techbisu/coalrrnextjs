-- ══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M73: Fix Gate 8 Patta Possession Join in employment.appoint_nominee
-- ══════════════════════════════════════════════════════════════════════════════
-- Author: Antigravity Agent
-- Date: 2026-10-14
-- Classification: Bugfix / Invariant Restoration (BR-9, BR-19, BR-21)
--
-- MOTIVATION:
-- In M40 (`employment.appoint_nominee`), Gate 8 checked physical possession of
-- patta plots using:
--   JOIN acquisition.plot_schedule ps ON ps.plot_no = sr.plot_no
-- However, `claims.share_register` (sr) does NOT possess a `plot_no` column.
-- Its canonical foreign key to `acquisition.plot_schedule` is `schedule_id`.
-- This missing column caused runtime SQLSTATE 42703 (undefined_column), breaking
-- M10 Gate 8 atomic appointments.
--
-- This migration updates `employment.appoint_nominee` to join on:
--   ps.schedule_id = sr.schedule_id
-- ══════════════════════════════════════════════════════════════════════════════

-- ── 1. PRE-ASSERTIONS ──
DO $$
BEGIN
  -- Verify employment schema exists
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.schemata WHERE schema_name = 'employment'
  ) THEN
    RAISE EXCEPTION 'Pre-assertion failed: schema "employment" does not exist';
  END IF;

  -- Verify claims.share_register table and schedule_id column exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'claims' AND table_name = 'share_register' AND column_name = 'schedule_id'
  ) THEN
    RAISE EXCEPTION 'Pre-assertion failed: claims.share_register.schedule_id column missing';
  END IF;

  -- Verify acquisition.plot_schedule table and schedule_id column exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'plot_schedule' AND column_name = 'schedule_id'
  ) THEN
    RAISE EXCEPTION 'Pre-assertion failed: acquisition.plot_schedule.schedule_id column missing';
  END IF;
END $$;

-- ── 2. PATCH FUNCTION: employment.appoint_nominee ──
CREATE OR REPLACE FUNCTION employment.appoint_nominee(
  p_application_id UUID,
  p_actor          VARCHAR(64),
  p_post_title     VARCHAR(100),
  p_unit_cd        VARCHAR(30),
  p_joining_date   DATE
)
RETURNS TABLE (
  success         BOOLEAN,
  out_serial_code VARCHAR(40),
  error_code      TEXT,
  error_message   TEXT
) AS $$
DECLARE
  v_app           employment.application%ROWTYPE;
  v_pool          employment.nominee_pool%ROWTYPE;
  v_proj_sanc     INT;
  v_proj_consumed INT;
  v_remaining     INT;
  v_next_serial   INT;
  v_serial_code   VARCHAR(40);
BEGIN

  -- Fetch application
  SELECT * INTO v_app
  FROM employment.application
  WHERE application_id = p_application_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'APP_NOT_FOUND'::TEXT,
      format('Application %s not found', p_application_id);
    RETURN;
  END IF;

  -- Gate 3: state
  IF v_app.state != 'WEBSITE_PUBLICATION' THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'INVALID_STATE'::TEXT,
      format('Expected WEBSITE_PUBLICATION; actual: %s', v_app.state);
    RETURN;
  END IF;

  -- Gate 4: 21-day publication window cleared
  IF EXISTS (
    SELECT 1 FROM disbursement.workflow_freeze
    WHERE entity_type = 'employment_application'
      AND entity_id   = p_application_id::TEXT
      AND status      = 'ACTIVE'
  ) THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'PUB_WINDOW_ACTIVE'::TEXT,
      '21-day statutory publication window still active';
    RETURN;
  END IF;

  -- Gate 5: female counselling — JSONB presence IS the check
  IF v_app.nominee_gender = 'F' AND v_app.female_counselling_data IS NULL THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'FEMALE_COUNSELLING_MISSING'::TEXT,
      'female_counselling_data IS NULL for female nominee — Form-XXIII required';
    RETURN;
  END IF;

  -- Gate 6: cross-project PAN not already employed
  IF EXISTS (
    SELECT 1 FROM disbursement.entitlement_ledger
    WHERE delta_type     = 'JOB_CONSUMED'
      AND payee_pan_hash = v_app.nominee_pan_hash
  ) THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'ENT_ALREADY_EMPLOYED'::TEXT,
      'Nominee PAN already has JOB_CONSUMED in entitlement_ledger (cross-project)';
    RETURN;
  END IF;

  -- Fetch pool
  SELECT * INTO v_pool
  FROM employment.nominee_pool
  WHERE pool_id = v_app.nominee_pool_id;

  -- Gate 1: pool threshold
  IF v_pool.status != 'THRESHOLD_MET' THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'POOL_NOT_THRESHOLD_MET'::TEXT,
      format('Pool status: %s', v_pool.status);
    RETURN;
  END IF;

  -- Gate 2: no revoked contributions
  IF EXISTS (
    SELECT 1 FROM employment.nominee_pool_contribution
    WHERE pool_id = v_app.nominee_pool_id
      AND status  = 'REVOKED'
  ) THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'CONTRIBUTION_REVOKED'::TEXT,
      'One or more pool contributions are REVOKED';
    RETURN;
  END IF;

  -- Gate 7: SERIALIZE on master.project (PK = proj_cd)
  SELECT total_emp_sanctioned INTO v_proj_sanc
  FROM master.project
  WHERE proj_cd = v_app.project_id
  FOR UPDATE;

  -- Quota DERIVED from entitlement_ledger (no stored counter)
  SELECT COUNT(*)::INT INTO v_proj_consumed
  FROM disbursement.entitlement_ledger
  WHERE proj_cd    = v_app.project_id
    AND delta_type = 'JOB_CONSUMED';

  v_remaining := COALESCE(v_proj_sanc, 0) - v_proj_consumed;

  IF v_remaining < 1 THEN
    RETURN QUERY SELECT
      FALSE, NULL::VARCHAR(40),
      'ENT_QUOTA_EXHAUSTED'::TEXT,
      format('Quota exhausted: sanctioned=%s consumed=%s',
             COALESCE(v_proj_sanc,0), v_proj_consumed);
    RETURN;
  END IF;

  -- Gate 8: patta possession (dynamic — verified under master.project row lock)
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'possession' AND table_name = 'record'
  ) THEN
    IF EXISTS (
      SELECT 1
      FROM employment.nominee_pool_contribution pc
      JOIN claims.share_register sr ON sr.share_reg_id = pc.share_reg_id
      WHERE pc.pool_id = v_app.nominee_pool_id
        AND pc.status  = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM acquisition.plot_schedule ps
          WHERE ps.schedule_id  = sr.schedule_id
            AND ps.poss_status != 'TAKEN'
        )
    ) THEN
      RETURN QUERY SELECT
        FALSE, NULL::VARCHAR(40),
        'PATTA_POSSESSION_NOT_PROVEN'::TEXT,
        'Patta land contribution: possession not TAKEN in plot_schedule';
      RETURN;
    END IF;
  END IF;

  -- ALL 8 GATES PASSED — execute atomic appointment

  -- Allocate serial (inside the project row-lock acquired above)
  SELECT s.serial_no, s.serial_code
  INTO v_next_serial, v_serial_code
  FROM employment.allocate_job_serial(v_app.project_id) s;

  -- AREA_CONSUMED entry
  INSERT INTO disbursement.entitlement_ledger (
    entry_id, proj_cd, delta_type,
    owner_id, payee_pan_hash, nominee_pool_id, employment_app_id,
    area_delta_acres, job_serial_no, job_serial_code,
    reason, entry_by
  ) VALUES (
    gen_random_uuid()::TEXT,
    v_app.project_id, 'AREA_CONSUMED',
    v_app.nominee_owner_id, v_app.nominee_pan_hash,
    v_app.nominee_pool_id::TEXT, v_app.application_id::TEXT,
    v_pool.pooled_acreage, v_next_serial, v_serial_code,
    'Pool acreage consumed for employment appointment — serial ' || v_serial_code,
    p_actor
  );

  -- JOB_CONSUMED entry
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
    'Job serial ' || v_serial_code || ' consumed from project quota',
    p_actor
  );

  -- Pool -> CONSUMED (irreversible)
  UPDATE employment.nominee_pool
  SET status                = 'CONSUMED',
      apply_button_unlocked = FALSE,
      consumed_ts           = date_part('epoch', now()),
      updt_ts               = date_part('epoch', now()),
      updt_by               = p_actor
  WHERE pool_id = v_app.nominee_pool_id;

  -- Active contributions -> CONSUMED
  UPDATE employment.nominee_pool_contribution
  SET status      = 'CONSUMED',
      consumed_ts = date_part('epoch', now()),
      updt_ts     = date_part('epoch', now()),
      updt_by     = p_actor
  WHERE pool_id = v_app.nominee_pool_id
    AND status  = 'ACTIVE';

  -- Application -> APPOINTED
  UPDATE employment.application
  SET state                      = 'APPOINTED',
      job_serial_no              = v_next_serial,
      job_serial_code            = v_serial_code,
      quota_total_at_appointment = v_proj_sanc,
      appointment_data = jsonb_build_object(
        'appointed_ts',                    date_part('epoch', now()),
        'appointed_by',                    p_actor,
        'post_title',                      p_post_title,
        'unit_cd',                         p_unit_cd,
        'joining_date',                    p_joining_date,
        'job_serial_no',                   v_next_serial,
        'job_serial_code',                 v_serial_code,
        'quota_total',                     v_proj_sanc,
        'quota_remaining_at_appointment',  v_remaining - 1,
        'quota_position',                  v_next_serial::TEXT || ' of ' || v_proj_sanc::TEXT
      ),
      updt_by  = p_actor,
      updt_ts  = date_part('epoch', now())
  WHERE application_id = p_application_id;

  RETURN QUERY SELECT TRUE, v_serial_code, NULL::TEXT, NULL::TEXT;

EXCEPTION WHEN OTHERS THEN
  RETURN QUERY SELECT FALSE, NULL::VARCHAR(40), SQLSTATE, SQLERRM;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION employment.appoint_nominee IS
  'Atomic 8-gate appointment for M10.
   Row-locks master.project (PK proj_cd) — NOT master.proj_aprv.
   Quota = total_emp_sanctioned - COUNT(JOB_CONSUMED) — no stored counter.
   Patta possession verified on ps.schedule_id = sr.schedule_id (M73 fix).
   Returns (success, out_serial_code, error_code, error_message).
   Must be called inside a Prisma $transaction.';

-- ── 3. POST-ASSERTIONS ──
DO $$
DECLARE
  v_src text;
BEGIN
  SELECT pg_get_functiondef('employment.appoint_nominee(uuid,varchar,varchar,varchar,date)'::regprocedure)
  INTO v_src;

  IF v_src NOT LIKE '%ps.schedule_id%sr.schedule_id%' THEN
    RAISE EXCEPTION 'Post-assertion failed: appoint_nominee does not contain ps.schedule_id = sr.schedule_id';
  END IF;

  IF v_src LIKE '%ps.plot_no%sr.plot_no%' THEN
    RAISE EXCEPTION 'Post-assertion failed: appoint_nominee still contains invalid join ps.plot_no = sr.plot_no';
  END IF;
END $$;
