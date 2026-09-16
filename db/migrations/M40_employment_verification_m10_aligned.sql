-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M40: M10 EMPLOYMENT VERIFICATION & NOMINEE POOL SCHEMA EVOLUTION
-- (ALIGNED VERSION: aligned table name `nominee_pool_contribution` & `proj_cd`)
--
-- Depends on:
--   M32 (M2): master.project, master.proj_aprv, acquisition.plot_schedule
--   M33 (M3): claims.share_register, claims.form_i_claim, citizen.account
--   M35 (M5): possession.record
--   M38 (M8): disbursement.entitlement_ledger, disbursement.workflow_freeze
--   M47/M48 (M9): employment.nominee_pool, employment.nominee_pool_contribution
--
-- Addresses 6 review corrections:
--   C1: Removed nominee_aadhaar_hash — PAN is the sole identity key
--   C2: No UPDATE master.project.total_emp_completed — quota DERIVED from
--       entitlement_ledger COUNT(JOB_CONSUMED) only, no stored counter
--   C3: Added nomination_source (PORTAL/ASSISTED/INTERNAL) on nominee_pool_contribution
--   C4: Added FK references on share_reg_id and form_i_claim_id
--   C5: Added CHECK constraint on application.state (9 states)
--   C6: Migrates old public.* tables and creates compatibility views
--
-- Alignment Fixes:
--   - Aligned table name: employment.nominee_pool_contribution (not orphan pool_contribution)
--   - Aligned column name: proj_cd on employment.nominee_pool (not project_id)
--   - Allocated application & job serial sequences and stored procedures
--   - Atomic appoint_nominee with row-lock on master.project (PK = proj_cd)
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 1: SCHEMA
-- ════════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS employment;

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 2: disbursement.entitlement_ledger — Add M10 job serial columns
-- ════════════════════════════════════════════════════════════════════════

ALTER TABLE disbursement.entitlement_ledger
  ADD COLUMN IF NOT EXISTS job_serial_no   INT,
  ADD COLUMN IF NOT EXISTS job_serial_code VARCHAR(40);

COMMENT ON COLUMN disbursement.entitlement_ledger.job_serial_no IS
  'Allocated job serial number (M10). NULL for non-employment entries.';
COMMENT ON COLUMN disbursement.entitlement_ledger.job_serial_code IS
  'Human-readable serial code: JOB/projCd/NNNN. NULL for non-employment entries.';

CREATE INDEX IF NOT EXISTS idx_el_job_serial
  ON disbursement.entitlement_ledger(proj_cd, job_serial_no)
  WHERE job_serial_no IS NOT NULL;

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 3: SEQUENCE TABLES
-- ════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS employment.application_sequence (
  project_id VARCHAR(30) PRIMARY KEY,
  last_seq   INT         NOT NULL DEFAULT 0,
  updt_ts    BIGINT      NOT NULL DEFAULT date_part('epoch', now())
);

CREATE TABLE IF NOT EXISTS employment.job_serial_sequence (
  project_id  VARCHAR(30) PRIMARY KEY,
  last_serial INT         NOT NULL DEFAULT 0,
  updt_ts     BIGINT      NOT NULL DEFAULT date_part('epoch', now())
);

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 4: employment.nominee_pool
-- C1: PAN-keyed only — NO nominee_aadhaar_hash
-- ALIGNED: Uses `proj_cd` referencing master.project(proj_cd)
-- ════════════════════════════════════════════════════════════════════════

-- In case an older unaligned draft created `project_id` on employment.nominee_pool:
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'project_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'proj_cd'
  ) THEN
    ALTER TABLE employment.nominee_pool RENAME COLUMN project_id TO proj_cd;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS employment.nominee_pool (
  pool_id                     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  nominee_pan_hash            CHAR(64)      NOT NULL,
  proj_cd                     VARCHAR(30)   NOT NULL REFERENCES master.project(proj_cd),
  nominee_name                VARCHAR(255)  NOT NULL,
  pooled_acreage              NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  status                      VARCHAR(20)   NOT NULL DEFAULT 'FORMING',
  threshold_met               BOOLEAN       NOT NULL DEFAULT FALSE,
  apply_button_unlocked       BOOLEAN       NOT NULL DEFAULT FALSE,
  consumed_ts                 BIGINT,
  threshold_met_ts            BIGINT,
  nominee_pan_last4           VARCHAR(4),
  relationship_with_landloser VARCHAR(100),
  owner_id                    VARCHAR(64),
  entry_by                    VARCHAR(64)   NOT NULL,
  updt_by                     VARCHAR(64),
  entry_ts                    BIGINT        NOT NULL DEFAULT date_part('epoch', now()),
  updt_ts                     BIGINT        NOT NULL DEFAULT date_part('epoch', now()),
  CONSTRAINT chk_pool_status CHECK (
    status IN ('FORMING','THRESHOLD_MET','CONSUMED','CANCELLED')
  ),
  CONSTRAINT uq_nominee_pool_pan_project UNIQUE (nominee_pan_hash, proj_cd)
);

-- Align column name if existing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'proj_cd'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'project_id'
    ) THEN
      ALTER TABLE employment.nominee_pool RENAME COLUMN project_id TO proj_cd;
    ELSE
      ALTER TABLE employment.nominee_pool ADD COLUMN proj_cd VARCHAR(30) REFERENCES master.project(proj_cd);
    END IF;
  END IF;
  
  -- Drop nominee_aadhaar_hash if legacy column exists (C1)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'nominee_aadhaar_hash'
  ) THEN
    ALTER TABLE employment.nominee_pool DROP COLUMN nominee_aadhaar_hash CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_nominee_pool_pan
  ON employment.nominee_pool(nominee_pan_hash);
CREATE INDEX IF NOT EXISTS idx_nominee_pool_proj_status
  ON employment.nominee_pool(proj_cd, status);

COMMENT ON TABLE employment.nominee_pool IS
  'M9-owned pool. One pool per nominee PAN per project.
   C1: PAN is the sole identity key — no Aadhaar column.
   Threshold >=2.00ac is read from employmentConfig.minPoolAcreage,
   never hardcoded here.';

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 5: employment.nominee_pool_contribution
-- ALIGNED: Table name is employment.nominee_pool_contribution
-- C3: nomination_source (PORTAL/ASSISTED/INTERNAL)
-- C4: FKs on share_reg_id and form_i_claim_id
-- ════════════════════════════════════════════════════════════════════════

-- Rename orphan pool_contribution table if previously created
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'employment' AND table_name = 'pool_contribution'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool_contribution'
  ) THEN
    ALTER TABLE employment.pool_contribution RENAME TO nominee_pool_contribution;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS employment.nominee_pool_contribution (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id              UUID          NOT NULL
    REFERENCES employment.nominee_pool(pool_id) ON DELETE CASCADE,
  -- C4: FK to claims.share_register
  share_reg_id         TEXT
    REFERENCES claims.share_register(share_reg_id),
  -- C4: FK to public.form_i_claim (PK = id TEXT)
  form_i_claim_id      TEXT
    REFERENCES public.form_i_claim(id),
  contributor_pan_hash CHAR(64),
  share_acres          NUMERIC(10,4) NOT NULL DEFAULT 0.0000,
  -- C3: nomination path
  nomination_source    VARCHAR(15)   NOT NULL DEFAULT 'PORTAL',
  status               VARCHAR(20)   NOT NULL DEFAULT 'ACTIVE',
  owner_id             TEXT,
  plot_id              TEXT,
  revoked_reason       VARCHAR(100),
  revoked_at           BIGINT,
  consumed_ts          BIGINT,
  xor_checked          BOOLEAN       NOT NULL DEFAULT FALSE,
  form_i_claim_plot_id TEXT,
  entry_by             VARCHAR(64),
  updt_by              VARCHAR(64),
  entry_ts             BIGINT        NOT NULL DEFAULT date_part('epoch', now()),
  updt_ts              BIGINT        NOT NULL DEFAULT date_part('epoch', now()),
  CONSTRAINT chk_contrib_status CHECK (
    status IN ('ACTIVE','REVOKED','CONSUMED')
  ),
  CONSTRAINT chk_contrib_nom_src CHECK (
    nomination_source IN ('PORTAL','ASSISTED','INTERNAL')
  ),
  CONSTRAINT chk_contrib_source_set CHECK (
    share_reg_id IS NOT NULL OR form_i_claim_id IS NOT NULL
  )
);

-- Ensure nomination_source and other C3/C4 columns exist if table was already created
ALTER TABLE employment.nominee_pool_contribution
  ADD COLUMN IF NOT EXISTS nomination_source VARCHAR(15) NOT NULL DEFAULT 'PORTAL',
  ADD COLUMN IF NOT EXISTS share_reg_id      TEXT,
  ADD COLUMN IF NOT EXISTS form_i_claim_id   TEXT,
  ADD COLUMN IF NOT EXISTS consumed_ts       BIGINT,
  ADD COLUMN IF NOT EXISTS xor_checked       BOOLEAN NOT NULL DEFAULT FALSE;

-- Ensure foreign key references are added if missing (C4)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool_contribution'
      AND con.contype = 'f' AND pg_get_constraintdef(con.oid) LIKE '%claims.share_register%'
  ) THEN
    ALTER TABLE employment.nominee_pool_contribution
      ADD CONSTRAINT fk_contribution_share_reg
      FOREIGN KEY (share_reg_id) REFERENCES claims.share_register(share_reg_id)
      ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool_contribution'
      AND con.contype = 'f' AND pg_get_constraintdef(con.oid) LIKE '%public.form_i_claim%'
  ) THEN
    ALTER TABLE employment.nominee_pool_contribution
      ADD CONSTRAINT fk_contribution_form_i_claim
      FOREIGN KEY (form_i_claim_id) REFERENCES public.form_i_claim(id)
      ON UPDATE CASCADE ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pool_contrib_pool
  ON employment.nominee_pool_contribution(pool_id, status);
CREATE INDEX IF NOT EXISTS idx_pool_contrib_share
  ON employment.nominee_pool_contribution(share_reg_id) WHERE share_reg_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pool_contrib_claim
  ON employment.nominee_pool_contribution(form_i_claim_id) WHERE form_i_claim_id IS NOT NULL;

COMMENT ON COLUMN employment.nominee_pool_contribution.nomination_source IS
  'PORTAL: citizen self-served Form-A.
   ASSISTED: clerk submitted on behalf of citizen.
   INTERNAL: ECL officer added from share register without Form-I.';
COMMENT ON COLUMN employment.nominee_pool_contribution.revoked_reason IS
  'Populated if status=REVOKED. E.g., XOR_BURN, CLAIM_DISPUTED.';

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 6: employment.application
-- C5: CHECK constraint on all 9 states
-- Dropped is_female_counselled — JSONB presence is the check
-- Added nominee bio-data columns
-- ════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS employment.application (
  application_id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  application_code           VARCHAR(50)  NOT NULL UNIQUE,
  project_id                 VARCHAR(30)  NOT NULL REFERENCES master.project(proj_cd),
  nominee_pool_id            UUID         NOT NULL
    REFERENCES employment.nominee_pool(pool_id),
  nominee_pan_hash           CHAR(64)     NOT NULL,
  nominee_owner_id           UUID,
  -- Nominee profile + bio-data for HR onboarding
  nominee_name               VARCHAR(255) NOT NULL,
  nominee_gender             CHAR(1)      NOT NULL DEFAULT 'M',
  nominee_category           VARCHAR(20)  DEFAULT 'General',
  nominee_dob                DATE,
  nominee_education          VARCHAR(100),
  nominee_address            TEXT,
  nominee_phone              VARCHAR(15),
  -- C5: CHECK constraint on 9 states
  state                      VARCHAR(40)  NOT NULL DEFAULT 'POOLING',
  -- Structured payload columns
  form_v_data                JSONB,
  form_vi_data               JSONB,
  form_c_data                JSONB,
  screening_data             JSONB,
  -- Gate 5: IS NOT NULL is the check (dropped is_female_counselled boolean)
  female_counselling_data    JSONB,
  publication_data           JSONB,
  -- Materialized for efficient sweep job queries
  publication_expires_ts     BIGINT,
  appointment_data           JSONB,
  -- Set atomically on appointment
  job_serial_no              INT          UNIQUE,
  job_serial_code            VARCHAR(40)  UNIQUE,
  quota_total_at_appointment INT,
  -- Standard enterprise audit fields
  entry_by                   VARCHAR(64)  NOT NULL,
  updt_by                    VARCHAR(64),
  entry_ts                   BIGINT       NOT NULL DEFAULT date_part('epoch', now()),
  updt_ts                    BIGINT       NOT NULL DEFAULT date_part('epoch', now()),
  CONSTRAINT chk_app_gender CHECK (nominee_gender IN ('M','F','T')),
  CONSTRAINT chk_app_state CHECK (state IN (
    'POOLING','THRESHOLD_MET','FORM_V_SUBMITTED','UNIT_VERIFICATION',
    'AREA_VERIFICATION','HQ_SCREENING','WEBSITE_PUBLICATION',
    'APPOINTED','REJECTED'
  )),
  CONSTRAINT uq_emp_app_pan_proj UNIQUE (nominee_pan_hash, project_id)
);

-- Drop is_female_counselled boolean column if legacy version created it
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'application' AND column_name = 'is_female_counselled'
  ) THEN
    ALTER TABLE employment.application DROP COLUMN is_female_counselled CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_emp_app_proj_state
  ON employment.application(project_id, state);
CREATE INDEX IF NOT EXISTS idx_emp_app_pan
  ON employment.application(nominee_pan_hash);
CREATE INDEX IF NOT EXISTS idx_emp_app_pool
  ON employment.application(nominee_pool_id);
CREATE INDEX IF NOT EXISTS idx_emp_app_pub_sweep
  ON employment.application(publication_expires_ts)
  WHERE state = 'WEBSITE_PUBLICATION';

COMMENT ON COLUMN employment.application.female_counselling_data IS
  'Gate 5 check: IS NOT NULL is the gate (no redundant is_female_counselled boolean).
   Store Form-XXIII signed PDF via public.file_attachment.';
COMMENT ON COLUMN employment.application.job_serial_code IS
  'Format: JOB/projCd/NNNN. Set atomically inside appoint_nominee().
   UNIQUE — one serial per appointment, enforced at DB level.';

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 7: STORED PROCEDURES (ALLOCATORS)
-- ════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION employment.allocate_application_code(
  p_proj_cd VARCHAR(30)
)
RETURNS VARCHAR(50) AS $$
DECLARE
  v_seq INT;
BEGIN
  INSERT INTO employment.application_sequence (project_id, last_seq, updt_ts)
  VALUES (p_proj_cd, 1, date_part('epoch', now()))
  ON CONFLICT (project_id) DO UPDATE
    SET last_seq = employment.application_sequence.last_seq + 1,
        updt_ts  = date_part('epoch', now())
  RETURNING last_seq INTO v_seq;

  RETURN 'EMP/' || p_proj_cd || '/' || LPAD(v_seq::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION employment.allocate_application_code IS
  'Atomic upsert-based application code allocator. Thread-safe.
   Usage: SELECT employment.allocate_application_code(projCd);';

CREATE OR REPLACE FUNCTION employment.allocate_job_serial(
  p_proj_cd VARCHAR(30)
)
RETURNS TABLE (
  serial_no   INT,
  serial_code VARCHAR(40)
) AS $$
DECLARE
  v_serial INT;
BEGIN
  INSERT INTO employment.job_serial_sequence (project_id, last_serial, updt_ts)
  VALUES (p_proj_cd, 1, date_part('epoch', now()))
  ON CONFLICT (project_id) DO UPDATE
    SET last_serial = employment.job_serial_sequence.last_serial + 1,
        updt_ts     = date_part('epoch', now())
  RETURNING last_serial INTO v_serial;

  RETURN QUERY SELECT v_serial, ('JOB/' || p_proj_cd || '/' || LPAD(v_serial::TEXT, 4, '0'))::VARCHAR(40);
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION employment.allocate_job_serial IS
  'Atomic upsert-based job serial code allocator. Thread-safe.
   Usage: SELECT * FROM employment.allocate_job_serial(projCd);';

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 8: APPOINT NOMINEE FUNCTION
-- CORRECTED: row-lock on master.project (PK proj_cd, NOT master.proj_aprv)
-- CORRECTED: quota = total_emp_sanctioned - COUNT(JOB_CONSUMED)
-- CORRECTED: female_counselling_data IS NOT NULL is Gate 5
-- ALIGNED: references employment.nominee_pool_contribution
-- ════════════════════════════════════════════════════════════════════════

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

  -- Gate 2: no revoked contributions (ALIGNED table name)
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
  -- CRITICAL: NOT master.proj_aprv — that is keyed on aprv_cd and has
  -- multiple rows per project (approval revision history). Locking by
  -- proj_cd on proj_aprv is ambiguous and can deadlock. Lock the project row.
  SELECT total_emp_sanctioned INTO v_proj_sanc
  FROM master.project
  WHERE proj_cd = v_app.project_id
  FOR UPDATE;

  -- Quota DERIVED from entitlement_ledger (no stored counter — C2)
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

  -- Gate 8: patta possession (dynamic — only if possession schema exists)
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
          WHERE ps.plot_no      = sr.plot_no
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

  -- JOB_CONSUMED entry (trigger chk_no_duplicate_job is the DB backstop)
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

  -- Active contributions -> CONSUMED (ALIGNED table name)
  UPDATE employment.nominee_pool_contribution
  SET status      = 'CONSUMED',
      consumed_ts = date_part('epoch', now()),
      updt_ts     = date_part('epoch', now()),
      updt_by     = p_actor
  WHERE pool_id = v_app.nominee_pool_id
    AND status  = 'ACTIVE';

  -- Application -> APPOINTED
  -- C2: master.project.total_emp_completed is NOT updated here.
  -- Quota remaining must always be derived:
  --   SELECT total_emp_sanctioned - COUNT(*)
  --   FROM disbursement.entitlement_ledger
  --   WHERE proj_cd = :proj_cd AND delta_type = 'JOB_CONSUMED'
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
        'quota_position',  v_next_serial::TEXT || ' of ' || v_proj_sanc::TEXT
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
   Returns (success, out_serial_code, error_code, error_message).
   Must be called inside a Prisma $transaction.';

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 9: MIGRATE OLD public.* TABLES & COMPATIBILITY VIEWS (C6)
-- ════════════════════════════════════════════════════════════════════════

DO $$
BEGIN
  -- 9a. Migrate public.nominee_pool
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'nominee_pool'
      AND c.relkind = 'r'
  ) THEN
    INSERT INTO employment.nominee_pool (
      pool_id, nominee_pan_hash, proj_cd, nominee_name,
      pooled_acreage, apply_button_unlocked, status,
      entry_by, entry_ts, updt_ts
    )
    SELECT
      md5(id)::UUID,
      COALESCE(nominee_aadhaar_hash, 'MIGRATED_REKEY_' || id),
      COALESCE((SELECT proj_cd FROM master.project LIMIT 1), '19410141030001'),
      nominee_name,
      pooled_acreage,
      apply_button_unlocked,
      CASE WHEN apply_button_unlocked THEN 'THRESHOLD_MET' ELSE 'FORMING' END,
      COALESCE(entry_by, 'M40_MIGRATION'),
      COALESCE(EXTRACT(EPOCH FROM entry_ts)::BIGINT, date_part('epoch', now())),
      COALESCE(EXTRACT(EPOCH FROM updt_ts)::BIGINT,  date_part('epoch', now()))
    FROM public.nominee_pool
    WHERE NOT EXISTS (
      SELECT 1 FROM employment.nominee_pool np
      WHERE np.pool_id = md5(public.nominee_pool.id)::UUID
    );

    IF NOT EXISTS (
      SELECT 1 FROM pg_class c2
      JOIN pg_namespace n2 ON n2.oid = c2.relnamespace
      WHERE n2.nspname = 'public'
        AND c2.relname = 'nominee_pool_legacy'
        AND c2.relkind = 'r'
    ) THEN
      ALTER TABLE public.nominee_pool RENAME TO nominee_pool_legacy;
      RAISE NOTICE 'public.nominee_pool migrated -> nominee_pool_legacy';
    ELSE
      DROP TABLE public.nominee_pool CASCADE;
      RAISE NOTICE 'public.nominee_pool migrated and dropped';
    END IF;
  END IF;

  -- 9b. Migrate public.nominee_pool_contribution
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'nominee_pool_contribution'
      AND c.relkind = 'r'
  ) THEN
    INSERT INTO employment.nominee_pool_contribution (
      id, pool_id, form_i_claim_id, share_acres,
      nomination_source, status, entry_by, entry_ts, updt_ts
    )
    SELECT
      md5(id)::UUID,
      md5(pool_id)::UUID,
      form_i_claim_id,
      share_acres,
      'PORTAL',
      'ACTIVE',
      COALESCE(entry_by, 'M40_MIGRATION'),
      COALESCE(EXTRACT(EPOCH FROM entry_ts)::BIGINT, date_part('epoch', now())),
      COALESCE(EXTRACT(EPOCH FROM updt_ts)::BIGINT,  date_part('epoch', now()))
    FROM public.nominee_pool_contribution
    WHERE NOT EXISTS (
      SELECT 1 FROM employment.nominee_pool_contribution pc
      WHERE pc.id = md5(public.nominee_pool_contribution.id)::UUID
    );

    IF NOT EXISTS (
      SELECT 1 FROM pg_class c2
      JOIN pg_namespace n2 ON n2.oid = c2.relnamespace
      WHERE n2.nspname = 'public'
        AND c2.relname = 'nominee_pool_contribution_legacy'
        AND c2.relkind = 'r'
    ) THEN
      ALTER TABLE public.nominee_pool_contribution
        RENAME TO nominee_pool_contribution_legacy;
      RAISE NOTICE 'public.nominee_pool_contribution migrated -> _legacy';
    ELSE
      DROP TABLE public.nominee_pool_contribution CASCADE;
      RAISE NOTICE 'public.nominee_pool_contribution migrated and dropped';
    END IF;
  END IF;

  -- 9c. public.employment_application migration
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'employment_application'
      AND c.relkind = 'r'
  ) THEN
    INSERT INTO employment.application (
      application_id, application_code, project_id, nominee_pool_id,
      nominee_pan_hash, nominee_name, nominee_gender, nominee_category,
      state, entry_by, entry_ts, updt_ts
    )
    SELECT
      md5(ea.id)::UUID,
      ea.application_code,
      COALESCE(
        (SELECT proj_cd FROM master.project WHERE proj_cd = ea.project_id),
        (SELECT proj_cd FROM master.project LIMIT 1),
        '19410141030001'
      ),
      md5(ea.nominee_pool_id)::UUID,
      COALESCE(
        (SELECT nominee_pan_hash FROM employment.nominee_pool WHERE pool_id = md5(ea.nominee_pool_id)::UUID),
        'MIGRATED_PAN_HASH_' || md5(ea.id)
      ),
      COALESCE(
        (SELECT nominee_name FROM employment.nominee_pool WHERE pool_id = md5(ea.nominee_pool_id)::UUID),
        'Migrated Candidate'
      ),
      'M',
      'General',
      CASE 
        WHEN ea.state IN ('Cl4Checklist', 'Drafting', 'Submitted') THEN 'FORM_V_SUBMITTED'
        WHEN ea.state IN ('MathVerification', 'UNIT_VERIFICATION') THEN 'UNIT_VERIFICATION'
        WHEN ea.state IN ('AwaitingHQ', 'HQ_SCREENING') THEN 'HQ_SCREENING'
        WHEN ea.state = 'TransparencyWindow' THEN 'WEBSITE_PUBLICATION'
        WHEN ea.state = 'Completed' THEN 'APPOINTED'
        ELSE 'FORM_V_SUBMITTED'
      END,
      COALESCE(ea.entry_by, 'M40_MIGRATION'),
      COALESCE(EXTRACT(EPOCH FROM ea.entry_ts)::BIGINT, date_part('epoch', now())),
      COALESCE(EXTRACT(EPOCH FROM ea.updt_ts)::BIGINT,  date_part('epoch', now()))
    FROM public.employment_application ea
    WHERE NOT EXISTS (
      SELECT 1 FROM employment.application a
      WHERE a.application_id = md5(ea.id)::UUID
    );

    IF NOT EXISTS (
      SELECT 1 FROM pg_class c2
      JOIN pg_namespace n2 ON n2.oid = c2.relnamespace
      WHERE n2.nspname = 'public'
        AND c2.relname = 'employment_application_legacy'
        AND c2.relkind = 'r'
    ) THEN
      ALTER TABLE public.employment_application
        RENAME TO employment_application_legacy;
      RAISE NOTICE 'public.employment_application migrated -> _legacy';
    ELSE
      DROP TABLE public.employment_application CASCADE;
      RAISE NOTICE 'public.employment_application migrated and dropped';
    END IF;
  END IF;
END $$;

-- Compatibility views
CREATE OR REPLACE VIEW public.nominee_pool AS
  SELECT
    pool_id::text         AS id,
    nominee_pan_hash      AS nominee_aadhaar_hash,
    nominee_name,
    proj_cd               AS project_id,
    pooled_acreage,
    status,
    threshold_met,
    apply_button_unlocked,
    entry_by,
    updt_by,
    to_timestamp(entry_ts) AS entry_ts,
    to_timestamp(updt_ts) AS updt_ts
  FROM employment.nominee_pool;

COMMENT ON VIEW public.nominee_pool IS
  'Compatibility shim -> employment.nominee_pool.
   DO NOT write to this view. Remove once application code is updated.';

CREATE OR REPLACE VIEW public.nominee_pool_contribution AS
  SELECT
    id::text              AS id,
    pool_id::text         AS pool_id,
    form_i_claim_id,
    share_reg_id,
    share_acres,
    nomination_source,
    status,
    entry_by,
    updt_by,
    to_timestamp(entry_ts) AS entry_ts,
    to_timestamp(updt_ts) AS updt_ts
  FROM employment.nominee_pool_contribution;

COMMENT ON VIEW public.nominee_pool_contribution IS
  'Compatibility shim -> employment.nominee_pool_contribution.
   DO NOT write to this view. Remove once application code is updated.';

CREATE OR REPLACE VIEW public.employment_application AS
  SELECT
    application_id::text      AS id,
    application_code,
    project_id,
    nominee_pool_id::text     AS nominee_pool_id,
    COALESCE((SELECT pooled_acreage FROM employment.nominee_pool WHERE pool_id = ea.nominee_pool_id), 0.0000) AS form_ix_balance_acres,
    1 AS form_x_balance_jobs,
    state,
    screening_data::text      AS exception_flags,
    to_timestamp(entry_ts)    AS entry_ts,
    to_timestamp(updt_ts)     AS updt_ts,
    entry_by,
    updt_by
  FROM employment.application ea;

COMMENT ON VIEW public.employment_application IS
  'Compatibility shim -> employment.application.
   DO NOT write to this view. Remove once application code is updated.';

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 10: MODULE REGISTRATION
-- ════════════════════════════════════════════════════════════════════════

INSERT INTO master.app_modules
  (module_code, name, description, is_active, entry_by)
VALUES
  ('EMPLOYMENT_APP',
   'Employment Verification (M10)',
   'Nominee pool management, 8-gate appointment, job serial, Form-IX/X.',
   TRUE, 'system')
ON CONFLICT (module_code) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 11: WORKFLOW STATES (9 states for EMPLOYMENT_APP)
-- ════════════════════════════════════════════════════════════════════════

INSERT INTO public.workflow_states
  (state_id, workflow_code, state_code, step_order,
   label, description, is_terminal)
SELECT
  gen_random_uuid()::TEXT,
  'EMPLOYMENT_APP',
  s.state_code, s.step_order, s.label, s.description, s.is_terminal
FROM (VALUES
  ('POOLING',             1,
   'Pooling',
   'Waiting for pool to reach 2.00-acre threshold', FALSE),
  ('THRESHOLD_MET',       2,
   'Threshold Met',
   'Pool >=2.00 ac — Form-V/VI unlocked for nominee', FALSE),
  ('FORM_V_SUBMITTED',    3,
   'Form-V Submitted',
   'Nominee submitted biodata and employment declarations', FALSE),
  ('UNIT_VERIFICATION',   4,
   'Unit Verification',
   'Unit Personnel Officer reviewing documents and family relationship', FALSE),
  ('AREA_VERIFICATION',   5,
   'Area Verification',
   'Area HR verifying contributions and local residence', FALSE),
  ('HQ_SCREENING',        6,
   'HQ Screening',
   'HQ Screening Committee Form-VIII recommendation', FALSE),
  ('WEBSITE_PUBLICATION', 7,
   'Website Publication',
   '21-day statutory public notice — objection window', FALSE),
  ('APPOINTED',           8,
   'Appointed (Terminal)',
   'Job serial allocated — nominee permanently employed, quota consumed', TRUE),
  ('REJECTED',            9,
   'Rejected (Terminal)',
   'Application rejected at a gate — quota not consumed', TRUE)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'EMPLOYMENT_APP'
    AND ws.state_code    = s.state_code
);

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 12: MILESTONE DEFINITIONS
-- ════════════════════════════════════════════════════════════════════════

INSERT INTO public.milestone_definition
  (id, module_code, entity_type, milestone_code, name, description)
SELECT
  gen_random_uuid(),
  'EMPLOYMENT_APP',
  'employment_application',
  m.code, m.name, m.descr
FROM (VALUES
  ('POOL_THRESHOLD_MET',
   'Pool Threshold Met',
   'Nominee pool reached >=2.00 acres'),
  ('FORM_V_VI_SUBMITTED',
   'Form-V/VI Submitted',
   'Nominee biodata and declarations submitted'),
  ('UNIT_VERIFIED',
   'Unit Verification Done',
   'Unit Personnel Officer sign-off complete'),
  ('AREA_VERIFIED',
   'Area Verification Done',
   'Area HR verification complete'),
  ('HQ_SCREENED',
   'HQ Screening Complete',
   'HQ Screening Committee Form-VIII issued'),
  ('PUBLICATION_STARTED',
   'Publication Started',
   '21-day statutory public notice window opened'),
  ('PUBLICATION_CLEARED',
   'Publication Cleared',
   '21-day window expired with no valid objections'),
  ('APPOINTED',
   'Appointed',
   'Job serial allocated — appointment confirmed'),
  ('FORM_IX_GENERATED',
   'Form-IX Generated',
   'Land area deduction report generated'),
  ('FORM_X_GENERATED',
   'Form-X Generated',
   'Job quota deduction report with serial generated')
) AS m(code, name, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_definition md
  WHERE md.milestone_code = m.code
    AND md.module_code    = 'EMPLOYMENT_APP'
);

INSERT INTO public.milestone_dependency
  (id, milestone_id, required_milestone_id, is_required, condition_type)
SELECT
  gen_random_uuid(),
  (SELECT id FROM public.milestone_definition
   WHERE milestone_code = d.dep AND module_code = 'EMPLOYMENT_APP'),
  (SELECT id FROM public.milestone_definition
   WHERE milestone_code = d.pre AND module_code = 'EMPLOYMENT_APP'),
  TRUE, 'REQUIRED'
FROM (VALUES
  ('FORM_V_VI_SUBMITTED', 'POOL_THRESHOLD_MET'),
  ('UNIT_VERIFIED',       'FORM_V_VI_SUBMITTED'),
  ('AREA_VERIFIED',       'UNIT_VERIFIED'),
  ('HQ_SCREENED',         'AREA_VERIFIED'),
  ('PUBLICATION_STARTED', 'HQ_SCREENED'),
  ('PUBLICATION_CLEARED', 'PUBLICATION_STARTED'),
  ('APPOINTED',           'PUBLICATION_CLEARED'),
  ('FORM_IX_GENERATED',   'APPOINTED'),
  ('FORM_X_GENERATED',    'APPOINTED')
) AS d(dep, pre)
WHERE
  (SELECT id FROM public.milestone_definition
   WHERE milestone_code = d.dep AND module_code = 'EMPLOYMENT_APP') IS NOT NULL
  AND
  (SELECT id FROM public.milestone_definition
   WHERE milestone_code = d.pre AND module_code = 'EMPLOYMENT_APP') IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.milestone_dependency md2
    WHERE md2.milestone_id =
      (SELECT id FROM public.milestone_definition
       WHERE milestone_code = d.dep AND module_code = 'EMPLOYMENT_APP')
      AND md2.required_milestone_id =
      (SELECT id FROM public.milestone_definition
       WHERE milestone_code = d.pre AND module_code = 'EMPLOYMENT_APP')
  );

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 13: DOCUMENT TEMPLATES (FORM_V, FORM_VI, FORM_VIII, FORM_XXIII)
-- ════════════════════════════════════════════════════════════════════════

INSERT INTO public.document_template
  (id, template_code, template_name, description,
   storage_path, config, is_active, entry_by)
SELECT
  gen_random_uuid(), t.code, t.tname, t.descr,
  t.spath, t.cfg::JSON, TRUE, 'system'
FROM (VALUES
  ('FORM_V',
   'Form-V: Employment Application (Nominee Biodata)',
   'Statutory employment application — nominee qualifications, skills, DOB, category, medical fitness.',
   'employment/Form-V-Biodata.docx',
   '{"category":"APPLICATION","module_code":"EMPLOYMENT_APP","version":"1.0","requires_nominee_signature":true}'
  ),
  ('FORM_VI',
   'Form-VI: Nominee Declaration',
   'Relationship declaration, never-employed undertaking, and XOR acknowledgment.',
   'employment/Form-VI-Declaration.docx',
   '{"category":"DECLARATION","module_code":"EMPLOYMENT_APP","version":"1.0","requires_nominee_signature":true}'
  ),
  ('FORM_VIII',
   'Form-VIII: HQ Screening Committee Recommendation',
   'HQ Screening Committee Form-VIII — all verifications passed, appointment recommended.',
   'employment/Form-VIII-HQ-Screening.docx',
   '{"category":"RECOMMENDATION","module_code":"EMPLOYMENT_APP","version":"1.0","committee_sign_required":true}'
  ),
  ('FORM_XXIII',
   'Form-XXIII: Female Nominee Counselling Record',
   'Mandatory counselling record for female nominees — employment conditions and welfare explained.',
   'employment/Form-XXIII-Female-Counselling.docx',
   '{"category":"COUNSELLING","module_code":"EMPLOYMENT_APP","version":"1.0","applies_to_gender":"F","gate":5}'
  )
) AS t(code, tname, descr, spath, cfg)
WHERE NOT EXISTS (
  SELECT 1 FROM public.document_template dt
  WHERE dt.template_code = t.code
);

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 14: PERMISSIONS
-- ════════════════════════════════════════════════════════════════════════

INSERT INTO public.permission
  (id, name, guard_name, module, entry_ts, updt_ts)
SELECT gen_random_uuid()::TEXT, p.pname, 'web', 'EMPLOYMENT_APP', now(), now()
FROM (VALUES
  ('employment.view'),
  ('employment.apply'),
  ('employment.form_v.submit'),
  ('employment.unit_verify'),
  ('employment.area_verify'),
  ('employment.hq_screen'),
  ('employment.publish'),
  ('employment.appoint'),
  ('employment.reject'),
  ('employment.approve'),
  ('employment.pool.view'),
  ('employment.pool.create'),
  ('employment.serial.view'),
  ('employment.file.workspace.view'),
  ('employment.file.workspace.upload')
) AS p(pname)
WHERE NOT EXISTS (
  SELECT 1 FROM public.permission x WHERE x.name = p.pname
);

-- ════════════════════════════════════════════════════════════════════════
-- SECTION 15: VERIFICATION
-- ════════════════════════════════════════════════════════════════════════

DO $$ DECLARE
  v_count    INT;
  v_warnings TEXT := '';
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_namespace WHERE nspname = 'employment'
  ) THEN
    v_warnings := v_warnings || 'CRITICAL: employment schema not created; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool'
  ) THEN
    v_warnings := v_warnings || 'employment.nominee_pool missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'proj_cd'
  ) THEN
    v_warnings := v_warnings || 'employment.nominee_pool.proj_cd missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool_contribution'
  ) THEN
    v_warnings := v_warnings || 'employment.nominee_pool_contribution missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'employment' AND table_name = 'application'
  ) THEN
    v_warnings := v_warnings || 'employment.application missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'disbursement'
      AND table_name   = 'entitlement_ledger'
      AND column_name  = 'job_serial_no'
  ) THEN
    v_warnings := v_warnings || 'CRITICAL: entitlement_ledger.job_serial_no missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'disbursement'
      AND table_name   = 'entitlement_ledger'
      AND column_name  = 'job_serial_code'
  ) THEN
    v_warnings := v_warnings || 'CRITICAL: entitlement_ledger.job_serial_code missing; ';
  END IF;

  -- Verify aadhaar_hash is absent (C1)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment'
      AND table_name   = 'nominee_pool'
      AND column_name  = 'nominee_aadhaar_hash'
  ) THEN
    v_warnings := v_warnings || 'nominee_aadhaar_hash still exists (should be absent); ';
  END IF;

  -- Verify allocators and appoint_nominee function
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname       = 'allocate_application_code'
      AND pronamespace  = 'employment'::regnamespace
  ) THEN
    v_warnings := v_warnings || 'employment.allocate_application_code missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname       = 'allocate_job_serial'
      AND pronamespace  = 'employment'::regnamespace
  ) THEN
    v_warnings := v_warnings || 'employment.allocate_job_serial missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname       = 'appoint_nominee'
      AND pronamespace  = 'employment'::regnamespace
  ) THEN
    v_warnings := v_warnings || 'employment.appoint_nominee missing; ';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.workflow_states WHERE workflow_code = 'EMPLOYMENT_APP';
  IF v_count < 9 THEN
    v_warnings := v_warnings || format(
      'workflow_states EMPLOYMENT_APP has %s rows (expected 9); ', v_count);
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.document_template
  WHERE template_code IN ('FORM_V','FORM_VI','FORM_VIII','FORM_XXIII');
  IF v_count < 4 THEN
    v_warnings := v_warnings || format(
      'document_template: %s/4 employment templates seeded; ', v_count);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM master.app_modules WHERE module_code = 'EMPLOYMENT_APP'
  ) THEN
    v_warnings := v_warnings || 'EMPLOYMENT_APP missing in master.app_modules; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_views
    WHERE schemaname = 'public' AND viewname = 'nominee_pool'
  ) THEN
    v_warnings := v_warnings || 'public.nominee_pool compatibility view missing; ';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_views
    WHERE schemaname = 'public' AND viewname = 'nominee_pool_contribution'
  ) THEN
    v_warnings := v_warnings || 'public.nominee_pool_contribution compatibility view missing; ';
  END IF;

  IF v_warnings = '' THEN
    RAISE NOTICE 'M40 Aligned: All verification checks passed — employment schema ready';
  ELSE
    RAISE WARNING 'M40 Aligned verification: %', v_warnings;
  END IF;
END $$;
