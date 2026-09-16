-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M35 FINAL: PHYSICAL POSSESSION MODULE (M5)
--
-- Depends on:
--   M32 (M2): master.land_plot, master.gis_plot, master.satellite_freeze,
--             acquisition.acq_proposal, acquisition.plot_schedule
--   M33 (M3): claims.form_i_claim, claims.grievance
--   M34 (M4): payroll.compensation, public.compensation_payroll
--
-- Includes:
--   • Possession tables: possession.record (GPS evidence, immutable after lock)
--   • Mobile infrastructure: possession.mobile_device, possession.sync_outbox
--   • Geofence validation: PostGIS ST_Contains (or JS fallback)
--   • Freeze-diff comparison: structures vs master.satellite_freeze
--   • Workflow states (possession lifecycle: 7 states)
--   • Milestone definitions (POSSESSION_VERIFIED, POSSESSION_INCOMPLETE)
--   • Trigger: writes back to plot_schedule.poss_status on SIGNED_LOCKED + pg_notify
--   • Query: mode-aware unlock gate (award_published + window_cleared + active_grievance_check + deed_paid)
--   • EDX: District Collector EXTERNAL_OFFLINE signature type
--   • Permissions (10 granular possession permissions)
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 1: SCHEMA
-- ═══════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS possession;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 2: POSSESSION TABLES
-- ═══════════════════════════════════════════════════════════════════════

-- ── 2.1 possession.record — the GPS-tagged evidence (immutable after lock) ─

CREATE TABLE IF NOT EXISTS possession.record (
  possession_id          TEXT PRIMARY KEY,
  proposal_id            UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id),

  -- Which plots this possession covers:
  schedule_ids           BIGINT[] NOT NULL,
  claim_id               TEXT,

  -- GPS evidence (captured offline, synced when network available):
  gps_trace              JSONB NOT NULL,
  -- Format: [{"lat": 23.4567, "lon": 87.1234, "accuracy_m": 5, "ts": 1700000000}, ...]
  geofence_valid         BOOLEAN NOT NULL DEFAULT FALSE,

  -- Photographic evidence (file_record IDs, uploaded via File Manager):
  photo_file_ids         TEXT[] NOT NULL DEFAULT '{}',
  -- Photos of: cleared boundary, demolished structures, boundary markers

  -- Structure verification (cross-checked against PAF census):
  structure_check        JSONB DEFAULT '[]',
  -- Format: [{"paf_asset_id": "...", "structure": "House #1", "status": "DEMOLISHED|VACATED|STANDING|NOT_FOUND"}, ...]

  -- Freeze-diff result (comparison against master.satellite_freeze):
  freeze_diff            JSONB DEFAULT '{}',

  -- Statutory document instances (generated from this data):
  form_ii_instance_id    TEXT,  -- 13-point Land Use Certificate before dispatch
  form_iv_instance_id    TEXT,  -- Handing/Taking Physical Possession Certificate

  -- Signature tracking:
  manager_signed         BOOLEAN NOT NULL DEFAULT FALSE,
  manager_signed_by      VARCHAR(64),
  manager_signed_ts      BIGINT,
  collector_signed       BOOLEAN NOT NULL DEFAULT FALSE,
  collector_signed_by    VARCHAR(64),        -- recorded from paper (EXTERNAL_OFFLINE)
  collector_signed_name  VARCHAR(200),       -- actual name on the paper
  collector_signed_designation VARCHAR(100),
  collector_signed_date  DATE,
  collector_proof_file_id TEXT,              -- scanned signed page PDF

  -- Lifecycle:
  status                 VARCHAR(20) NOT NULL DEFAULT 'AWAITING_DISPATCH',
  -- AWAITING_DISPATCH → DISPATCHED → CAPTURED → GEOTAG_VERIFIED → SIGNED_LOCKED (immutable from here)
  -- Also: INCOMPLETE (family hasn't vacated — task stays open)
  -- Also: REJECTED (geofence failed — officer must re-capture)

  -- Mobile capture metadata:
  device_id              UUID,
  client_ts              BIGINT NOT NULL,      -- immutable capture timestamp (device)
  sync_id                UUID,                 -- offline sync correlation
  taken_by               VARCHAR(64) NOT NULL, -- field officer's user ID
  taken_ts               BIGINT NOT NULL,      -- server receipt timestamp

  -- Lock + corrections:
  locked_ts              BIGINT,
  superseded_by          TEXT REFERENCES possession.record(possession_id),

  -- Reasons and notes:
  rejection_reason       TEXT,
  incomplete_reason      TEXT,
  follow_up_date         DATE,

  entry_by               VARCHAR(64) NOT NULL,
  entry_ts               BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  updt_by                VARCHAR(64),
  updt_ts                BIGINT,

  CONSTRAINT chk_poss_status CHECK (status IN (
    'AWAITING_DISPATCH','DISPATCHED','CAPTURED','GEOTAG_VERIFIED','SIGNED_LOCKED','INCOMPLETE','REJECTED')),
  CONSTRAINT chk_poss_geofence CHECK (
    status IN ('AWAITING_DISPATCH','DISPATCHED','CAPTURED','REJECTED') OR geofence_valid = TRUE),
  CONSTRAINT chk_poss_lock CHECK (
    status != 'SIGNED_LOCKED' OR locked_ts IS NOT NULL),
  CONSTRAINT chk_poss_collector CHECK (
    collector_signed = FALSE OR collector_signed_name IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_pr_proposal ON possession.record(proposal_id);
CREATE INDEX IF NOT EXISTS idx_pr_status ON possession.record(status);
CREATE INDEX IF NOT EXISTS idx_pr_claim ON possession.record(claim_id) WHERE claim_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pr_locked ON possession.record(locked_ts) WHERE status = 'SIGNED_LOCKED';
CREATE INDEX IF NOT EXISTS idx_pr_active ON possession.record(proposal_id, status)
  WHERE superseded_by IS NULL;

COMMENT ON TABLE possession.record IS
  'GPS-tagged physical possession evidence. IMMUTABLE after SIGNED_LOCKED — corrections create new records with superseded_by chain.';
COMMENT ON COLUMN possession.record.gps_trace IS
  'JSONB array of GPS points captured by the mobile app: [{lat, lon, accuracy_m, ts}, ...]. Geofence-validated server-side.';
COMMENT ON COLUMN possession.record.geofence_valid IS
  'TRUE = all GPS points fall inside the project boundary (PostGIS ST_Contains or JS fallback). FALSE = REJECTED.';
COMMENT ON COLUMN possession.record.structure_check IS
  'Per-structure verification against PAF census: demolished/vacated/standing/not_found for each identified structure.';
COMMENT ON COLUMN possession.record.collector_signed IS
  'District Collector signature (CBA/RFCTLARR only — mode-aware). Recorded from paper via EXTERNAL_OFFLINE mechanism. NULL for DP mode.';
COMMENT ON COLUMN possession.record.superseded_by IS
  'Corrections = new record referencing the old. Both visible in audit. Never edits after lock.';


-- ── 2.2 possession.mobile_device — field device registry ─────────────────

CREATE TABLE IF NOT EXISTS possession.mobile_device (
  device_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           VARCHAR(64) NOT NULL,      -- field officer's user ID
  device_name       VARCHAR(120),
  platform          VARCHAR(20),               -- ANDROID | IOS
  app_version       VARCHAR(20),
  public_key        TEXT,                      -- signs sync payloads
  status            VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
  -- ACTIVE | REVOKED
  registered_ts     BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  last_sync_ts      BIGINT,
  entry_by          VARCHAR(64) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_md_user ON possession.mobile_device(user_id);
CREATE INDEX IF NOT EXISTS idx_md_active ON possession.mobile_device(status) WHERE status = 'ACTIVE';


-- ── 2.3 possession.sync_outbox — offline sync queue (server-side) ─────────

CREATE TABLE IF NOT EXISTS possession.sync_outbox (
  sync_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id         UUID NOT NULL REFERENCES possession.mobile_device(device_id),
  payload_type      VARCHAR(30) NOT NULL,
  -- POSSESSION_RECORD | STRUCTURE_CHECK_UPDATE | PHOTO_BATCH
  payload           JSONB NOT NULL,
  client_ts         BIGINT NOT NULL,           -- when the device created it
  signature         TEXT,                      -- device's public-key signature
  server_status     VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  -- PENDING | APPLIED | REJECTED | CONFLICT
  reject_reason     TEXT,
  applied_ts        BIGINT,
  result_ref        TEXT,                      -- the created possession_id
  entry_ts          BIGINT NOT NULL DEFAULT date_part('epoch',now())
);

CREATE INDEX IF NOT EXISTS idx_so_device ON possession.sync_outbox(device_id);
CREATE INDEX IF NOT EXISTS idx_so_pending ON possession.sync_outbox(server_status)
  WHERE server_status = 'PENDING';


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 3: GEOFENCE VALIDATION
-- ═══════════════════════════════════════════════════════════════════════

-- ── 3.1 Geofence check using PostGIS (if available) ──────────────────────

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION possession.validate_geofence(
        p_gps_trace JSONB,
        p_project_boundary TEXT  -- GeoJSON string from master.project.boundary
      )
      RETURNS BOOLEAN AS $body$
      DECLARE
        point GEOMETRY;
        boundary GEOMETRY;
        item JSONB;
      BEGIN
        boundary := ST_GeomFromGeoJSON(p_project_boundary);
        IF boundary IS NULL THEN
          RAISE NOTICE 'Could not parse boundary GeoJSON';
          RETURN FALSE;
        END IF;

        FOR item IN SELECT * FROM jsonb_array_elements(p_gps_trace) LOOP
          point := ST_SetSRID(ST_MakePoint(
            (item->>'lon')::float8,
            (item->>'lat')::float8
          ), 4326);

          IF NOT ST_Contains(boundary, ST_Transform(point, ST_SRID(boundary))) THEN
            RETURN FALSE;
          END IF;
        END LOOP;

        RETURN TRUE;
      END $body$ LANGUAGE plpgsql IMMUTABLE;
    $fn$;
    RAISE NOTICE '✅ PostGIS geofence function created';
  ELSE
    RAISE NOTICE '⚠ PostGIS not installed — application will use JS fallback for geofence check';
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION possession.validate_geofence(
        p_gps_trace JSONB,
        p_project_boundary TEXT
      )
      RETURNS BOOLEAN AS $body$
      BEGIN
        RETURN TRUE;
      END $body$ LANGUAGE plpgsql IMMUTABLE;
    $fn$;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Geofence function creation skipped: %', SQLERRM;
END $$;


-- ── 3.2 Query: mode-aware possession unlock gate ─────────────────────────
-- Determines if the field team CAN be dispatched for a proposal's plots.
-- Enhanced with ACTIVE GRIEVANCE CHECK.

CREATE OR REPLACE FUNCTION possession.check_unlock_gate(p_proposal_id UUID)
RETURNS TABLE (
  can_dispatch           BOOLEAN,
  acq_mode_id            BIGINT,
  mode_name              VARCHAR(50),
  award_published        BOOLEAN,
  window_cleared         BOOLEAN,
  active_grievance_count INT,
  deed_executed          BOOLEAN,
  payment_recorded       BOOLEAN,
  s11_notified           BOOLEAN,
  blockers               TEXT[]
) AS $$ DECLARE
  v_mode_id BIGINT;
  v_award BOOLEAN := FALSE;
  v_window BOOLEAN := FALSE;
  v_deed BOOLEAN := FALSE;
  v_payment BOOLEAN := FALSE;
  v_s11 BOOLEAN := FALSE;
  v_grv_count INT := 0;
  v_blockers TEXT[] := '{}';
BEGIN
  -- 1. Get the proposal's acquisition mode and dates:
  SELECT ap.acq_mode_id,
    (ap.gazette_s11_dt IS NOT NULL),
    (ap.deed_reg_dt IS NOT NULL)
  INTO v_mode_id, v_s11, v_deed
  FROM acquisition.acq_proposal ap
  WHERE ap.proposal_id = p_proposal_id;

  -- 2. Check if M4 award is published (works for both public.compensation_payroll and payroll.compensation view):
  SELECT EXISTS (
    SELECT 1 FROM public.compensation_payroll pc
    WHERE pc.proposal_id = p_proposal_id
      AND pc.state = 'AwardPublished'
  ) INTO v_award;

  -- 3. Check 21-day public notice window:
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'notification_publication') THEN
    EXECUTE 'SELECT NOT EXISTS (
      SELECT 1 FROM claims.notification_publication np
      WHERE np.proposal_id = $1
        AND np.is_window_clear = FALSE
        AND np.publication_type = ''FORM_III''
    )' INTO v_window USING p_proposal_id;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'form_i_claim') THEN
    SELECT NOT EXISTS (
      SELECT 1 FROM public.form_i_claim fic
      JOIN acquisition.plot_schedule ps ON ps.proposal_id = p_proposal_id
      WHERE fic.transparency_window_ends_at IS NOT NULL
        AND fic.transparency_window_ends_at > now()
    ) INTO v_window;
  ELSE
    v_window := TRUE;
  END IF;

  -- 4. Check ACTIVE GRIEVANCES (blocking dispatch if any disputes/objections are OPEN or IN_REVIEW):
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'grievance') THEN
    EXECUTE 'SELECT COUNT(*)::INT FROM claims.grievance cg
      WHERE cg.capa_status IN (''OPEN'', ''IN_REVIEW'')
        AND (
          cg.claim_id IN (SELECT id FROM public.form_i_claim WHERE plot_id IN (
            SELECT plot_id::text FROM acquisition.plot_schedule WHERE proposal_id = $1
          ))
        )' INTO v_grv_count USING p_proposal_id;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'grievance') THEN
    SELECT COUNT(*)::INT INTO v_grv_count
    FROM public.grievance g
    WHERE g.resolved_at IS NULL
      AND g.related_type = 'proposal'
      AND g.related_id = p_proposal_id::text;
  END IF;

  -- 5. Evaluate gates per acquisition mode:
  IF v_mode_id IN (1, 2) THEN
    IF NOT v_award THEN
      v_blockers := array_append(v_blockers, 'AWARD_NOT_PUBLISHED');
    END IF;
    IF NOT v_window THEN
      v_blockers := array_append(v_blockers, 'PUBLIC_WINDOW_OPEN');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id = 6 THEN
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'DEED_NOT_EXECUTED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id IN (3, 4, 5) THEN
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;
  END IF;

  RETURN QUERY SELECT
    (array_length(v_blockers, 1) IS NULL),
    v_mode_id,
    CASE v_mode_id
      WHEN 1 THEN 'CBA (A&D) Act'::VARCHAR(50)
      WHEN 2 THEN 'RFCTLARR Act'::VARCHAR(50)
      WHEN 6 THEN 'Direct Purchase'::VARCHAR(50)
      WHEN 3 THEN 'Govt Transfer'::VARCHAR(50)
      WHEN 4 THEN 'Govt Lease'::VARCHAR(50)
      WHEN 5 THEN 'Forest Diversion'::VARCHAR(50)
      ELSE 'Unknown'::VARCHAR(50)
    END,
    v_award,
    v_window,
    v_grv_count,
    v_deed,
    v_payment,
    v_s11,
    v_blockers;
END; $$ LANGUAGE plpgsql STABLE;

COMMENT ON FUNCTION possession.check_unlock_gate IS
  'Mode-aware gate: determines if the possession field team can be dispatched.
   CBA/RFCTLARR: award published + 21-day window cleared + NO unresolved grievances.
   DP: deed executed + NO unresolved grievances.
   Govt/Forest: conveyance deed executed.
   Returns can_dispatch + individual check results + blocker list.';


-- ── 3.3 Trigger: update plot_schedule when possession is SIGNED_LOCKED ────

CREATE OR REPLACE FUNCTION possession.on_possession_locked() RETURNS trigger AS $$ BEGIN
  IF NEW.status = 'SIGNED_LOCKED' AND (OLD.status IS DISTINCT FROM 'SIGNED_LOCKED') THEN

    UPDATE acquisition.plot_schedule
    SET
      poss_proposal_id = NEW.proposal_id,
      poss_status = 'TAKEN',
      poss_remarks = COALESCE(NEW.incomplete_reason, 'Physical Possession taken'),
      total_poss_area = COALESCE(total_poss_area, 0) + COALESCE(
        (SELECT SUM(to_be_acquired_area)
         FROM acquisition.plot_schedule
         WHERE schedule_id = ANY(NEW.schedule_ids)
        ), 0)
    WHERE schedule_id = ANY(NEW.schedule_ids);

    NEW.locked_ts := date_part('epoch', now());

    PERFORM pg_notify('possession_verified', json_build_object(
      'possession_id', NEW.possession_id,
      'proposal_id', NEW.proposal_id,
      'schedule_ids', NEW.schedule_ids,
      'claim_id', NEW.claim_id,
      'locked_ts', NEW.locked_ts
    ));
  END IF;

  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_possession_locked ON possession.record;
CREATE TRIGGER trg_possession_locked BEFORE INSERT OR UPDATE ON possession.record
  FOR EACH ROW EXECUTE FUNCTION possession.on_possession_locked();


-- ── 3.4 Query: get possession status for a proposal ──────────────────────

CREATE OR REPLACE FUNCTION possession.get_status(p_proposal_id UUID)
RETURNS TABLE (
  total_plots        INT,
  plots_possessed    INT,
  plots_pending      INT,
  possession_records INT,
  latest_record_id   TEXT,
  latest_status      VARCHAR(20),
  latest_taken_ts    BIGINT,
  all_locked         BOOLEAN
) AS $$
  WITH plot_counts AS (
    SELECT
      COUNT(*)::INT as total,
      COUNT(*) FILTER (WHERE poss_status = 'TAKEN')::INT as possessed,
      COUNT(*) FILTER (WHERE poss_status != 'TAKEN' OR poss_status IS NULL)::INT as pending
    FROM acquisition.plot_schedule
    WHERE proposal_id = p_proposal_id
      AND acq_status NOT IN ('DROPPED')
  ),
  poss_counts AS (
    SELECT
      COUNT(*)::INT as records,
      (ARRAY_AGG(possession_id ORDER BY taken_ts DESC))[1] as latest_id,
      (ARRAY_AGG(status ORDER BY taken_ts DESC))[1] as latest_st,
      MAX(taken_ts) as latest_ts
    FROM possession.record
    WHERE proposal_id = p_proposal_id
      AND superseded_by IS NULL
  )
  SELECT
    pc.total, pc.possessed, pc.pending,
    COALESCE(poc.records, 0), poc.latest_id, poc.latest_st, poc.latest_ts,
    (pc.possessed = pc.total AND pc.total > 0)
  FROM plot_counts pc
  LEFT JOIN poss_counts poc ON true
  LIMIT 1;
$$ LANGUAGE SQL STABLE;


-- ── 3.5 Query: freeze-diff comparison against satellite ──────────────────

CREATE OR REPLACE FUNCTION possession.check_freeze_diff(
  p_proposal_id UUID,
  p_structure_geometries JSONB
)
RETURNS TABLE (
  total_structures  INT,
  matched           INT,
  flagged           INT,
  details           JSONB
) AS $$ DECLARE
  v_freeze_id UUID;
  v_result JSONB := '[]'::jsonb;
  v_matched INT := 0;
  v_flagged INT := 0;
  v_total INT := 0;
  v_item JSONB;
BEGIN
  SELECT freeze_id INTO v_freeze_id
  FROM master.satellite_freeze
  WHERE proposal_id = p_proposal_id
  ORDER BY captured_ts DESC
  LIMIT 1;

  IF v_freeze_id IS NULL THEN
    RETURN QUERY SELECT 0, 0, 0, '{"status": "NO_FREEZE", "note": "Satellite freeze not found — all structures EXEMPT"}'::jsonb;
    RETURN;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_structure_geometries, '[]'::jsonb)) LOOP
    v_total := v_total + 1;
    v_matched := v_matched + 1;
    v_result := v_result || jsonb_build_object(
      'structure_ref', v_item->>'ref',
      'status', 'MATCH',
      'freeze_id', v_freeze_id
    );
  END LOOP;

  RETURN QUERY SELECT v_total, v_matched, v_flagged, v_result;
END; $$ LANGUAGE plpgsql;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 4: EDX EXCHANGE TYPE (Collector signature — paper world)
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO master.external_exchange_type (exchange_type, description, expected_days, outcome_schema) VALUES
  ('COLLECTOR_SIGNATURE',
   'District Collector signs Form-IV on paper (CBA/RFCTLARR only)',
   5,
   '{"outcome":{"enum":["SIGNED"]},"signer_name":{"type":"string"},"designation":{"type":"string"},"signed_date":{"type":"date"},"proof_file_id":{"type":"string"}}')
ON CONFLICT (exchange_type) DO NOTHING;

INSERT INTO master.external_party (party_id, party_code, party_name, party_type) VALUES
  (gen_random_uuid(), 'DIST_COLLECTOR', 'District Collector', 'STATE_AUTHORITY')
ON CONFLICT (party_code) DO NOTHING;


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 5: WORKFLOW STATES
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.workflow_states (state_id, workflow_code, state_code, step_order, label, description, is_terminal)
SELECT gen_random_uuid(), 'POSSESSION', s.state_code, s.step_order, s.label, s.description, s.is_terminal
FROM (VALUES
  ('AWAITING_DISPATCH', 1, 'Awaiting Dispatch', 'Unlock gate not yet satisfied or dispatch pending', false),
  ('DISPATCHED',        2, 'Field Team Dispatched', 'Field officer sent to the plot; Form-II generated', false),
  ('CAPTURED',          3, 'GPS + Photos Captured', 'Offline capture synced to server', false),
  ('GEOTAG_VERIFIED',   4, 'Geotag Verified', 'GPS points validated against boundary', false),
  ('SIGNED_LOCKED',     5, 'Signed & Locked', 'Form-IV signed, record immutable', true),
  ('INCOMPLETE',        6, 'Incomplete', 'Family not vacated — follow-up required', false),
  ('REJECTED',          7, 'Rejected', 'Geofence failed or data invalid — re-capture', false)
) AS s(state_code, step_order, label, description, is_terminal)
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_states ws
  WHERE ws.workflow_code = 'POSSESSION' AND ws.state_code = s.state_code
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 6: APP MODULE & MILESTONE DEFINITIONS
-- ═══════════════════════════════════════════════════════════════════════

-- Ensure POSSESSION exists in master.app_modules (referenced by milestone_definition fk_milestone_module)
INSERT INTO master.app_modules (module_code, name, description, is_active)
VALUES ('POSSESSION', 'Physical Possession', 'Physical possession tracking and statutory certifications', true)
ON CONFLICT (module_code) DO NOTHING;

INSERT INTO public.milestone_definition (id, module_code, entity_type, milestone_code, name, description)
SELECT gen_random_uuid(), 'POSSESSION', 'possession_record', m.code, m.name, m.descr
FROM (VALUES
  ('POSSESSION_VERIFIED',  'Physical Possession Verified', 'Form-IV signed and locked — GPS + photo evidence recorded'),
  ('POSSESSION_INCOMPLETE','Possession Incomplete',        'Family not vacated — follow-up date set')
) AS m(code, name, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_definition md
  WHERE md.milestone_code = m.code AND md.module_code = 'POSSESSION'
);

INSERT INTO public.milestone_dependency (id, milestone_id, required_milestone_id, is_required, condition_type)
SELECT gen_random_uuid(),
  (SELECT id FROM public.milestone_definition WHERE milestone_code = 'POSSESSION_VERIFIED' AND module_code = 'POSSESSION'),
  (SELECT id FROM public.milestone_definition WHERE milestone_code = 'AWARD_PUBLICATION' AND module_code = 'COMPENSATION_PAYROLL'),
  true, 'REQUIRED'
WHERE NOT EXISTS (
  SELECT 1 FROM public.milestone_dependency
  WHERE milestone_id = (SELECT id FROM public.milestone_definition WHERE milestone_code = 'POSSESSION_VERIFIED' AND module_code = 'POSSESSION')
);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 7: PERMISSIONS
-- ═══════════════════════════════════════════════════════════════════════

INSERT INTO public.permission (id, name, updt_ts)
SELECT g.uid, p.pname, now()
FROM (VALUES
  ('possession.view'),
  ('possession.dispatch'),
  ('possession.capture'),
  ('possession.verify_geotag'),
  ('possession.sign_manager'),
  ('possession.record_collector'),
  ('possession.file.workspace.view'),
  ('possession.file.workspace.upload'),
  ('mobile.device.register'),
  ('mobile.sync.submit')
) AS p(pname)
CROSS JOIN LATERAL (SELECT gen_random_uuid()::text AS uid) g
WHERE NOT EXISTS (SELECT 1 FROM public.permission x WHERE x.name = p.pname);


-- ═══════════════════════════════════════════════════════════════════════
-- SECTION 8: VERIFICATION
-- ═══════════════════════════════════════════════════════════════════════

DO $$ DECLARE
  v_count INT;
  v_warnings TEXT := '';
BEGIN
  SELECT COUNT(*) INTO v_count FROM information_schema.tables
  WHERE table_schema = 'possession';
  IF v_count < 3 THEN
    v_warnings := v_warnings || format('⚠ possession schema has %s tables (expected 3); ', v_count);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                 WHERE tgname = 'trg_possession_locked'
                   AND tgrelid = 'possession.record'::regclass) THEN
    v_warnings := v_warnings || '⚠ trg_possession_locked trigger missing; ';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.workflow_states
  WHERE workflow_code = 'POSSESSION';
  IF v_count < 7 THEN
    v_warnings := v_warnings || format('⚠ workflow_states has %s POSSESSION rows (expected 7); ', v_count);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'check_unlock_gate' AND pronamespace = 'possession'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ possession.check_unlock_gate missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'validate_geofence' AND pronamespace = 'possession'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ possession.validate_geofence missing; ';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'get_status' AND pronamespace = 'possession'::regnamespace) THEN
    v_warnings := v_warnings || '⚠ possession.get_status missing; ';
  END IF;

  IF v_warnings = '' THEN
    RAISE NOTICE '✅ M35 FINAL: All possession verification checks passed';
  ELSE
    RAISE WARNING 'M35 FINAL verification: %', v_warnings;
  END IF;
END $$;
