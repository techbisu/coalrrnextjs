-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M45: PHYSICAL POSSESSION (M5) IMMUTABILITY & GATE REMEDIATION
--
-- Remediates critical M5 findings:
-- 1. Trigger Immutability (Finding #15):
--    In possession.on_possession_locked(), if OLD.status = 'SIGNED_LOCKED' AND NEW.superseded_by IS NULL,
--    raise an exception to guarantee complete immutability of signed/locked records.
-- 2. Freeze-Diff Comparison (Finding #12):
--    In possession.check_freeze_diff(p_proposal_id UUID, p_structure_geometries JSONB),
--    compares structure built_ts / entry_ts (or paf.asset entry_ts) against master.satellite_freeze.captured_ts
--    and baseline geometry (if PostGIS is available), marking post-freeze speculative structures as 'FLAGGED'
--    with reason 'Structure detected post-notification satellite freeze'.
-- 3. Direct Purchase M8 Payment Check (Finding #4):
--    In possession.check_unlock_gate, strictly queries disbursement.order
--    for paid status ('EXECUTED', 'RECONCILED', 'PAID') and blocks with 'DISBURSEMENT_NOT_RECORDED' if not paid.
-- 4. Forest Diversion Stage-II Check (Finding #5):
--    In possession.check_unlock_gate, checks edx.exchange for FCA_STAGE_II / FOREST_STAGE2
--    with outcome_code = 'APPROVED' and blocks with 'STAGE_II_FOREST_CLEARANCE_PENDING' if not found.
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 1: SEED MISSING EDX EXCHANGE TYPES FOR FOREST STAGE-II
-- ───────────────────────────────────────────────────────────────────────────

INSERT INTO master.external_exchange_type (
  exchange_type,
  description,
  expected_days,
  is_blocking,
  outcome_schema
) VALUES
  (
    'FCA_STAGE_II',
    'Forest Conservation Act Stage-II Final Clearance',
    180,
    TRUE,
    '{"type":"object","properties":{"outcome":{"type":"string","enum":["APPROVED","REJECTED"]},"order_no":{"type":"string"},"approval_date":{"type":"string"},"cleared_area_ha":{"type":"number"},"moefcc_ref":{"type":"string"},"conditions":{"type":"string"}},"required":["order_no","approval_date"]}'::jsonb
  ),
  (
    'FOREST_STAGE2',
    'Forest Stage-II Final Clearance (MOEFCC)',
    180,
    TRUE,
    '{"type":"object","properties":{"outcome":{"type":"string","enum":["APPROVED","REJECTED"]},"order_no":{"type":"string"},"approval_date":{"type":"string"},"cleared_area_ha":{"type":"number"},"moefcc_ref":{"type":"string"},"conditions":{"type":"string"}},"required":["order_no","approval_date"]}'::jsonb
  )
ON CONFLICT (exchange_type) DO UPDATE
SET description = EXCLUDED.description,
    expected_days = EXCLUDED.expected_days,
    is_blocking = EXCLUDED.is_blocking,
    outcome_schema = EXCLUDED.outcome_schema;


-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 2: TRIGGER IMMUTABILITY (Finding #15)
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION possession.on_possession_locked() RETURNS trigger AS $$ BEGIN
  -- Finding #15: Enforce strict immutability for SIGNED_LOCKED records unless superseding
  IF TG_OP = 'UPDATE' AND OLD.status = 'SIGNED_LOCKED' AND NEW.superseded_by IS NULL THEN
    RAISE EXCEPTION 'Possession record % is SIGNED_LOCKED and immutable. Modifications are forbidden unless creating a superseding record.', OLD.possession_id;
  END IF;

  IF NEW.status = 'SIGNED_LOCKED' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'SIGNED_LOCKED') THEN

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


-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 3: FREEZE-DIFF COMPARISON (Finding #12)
-- ───────────────────────────────────────────────────────────────────────────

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
  v_freeze_ts BIGINT;
  v_result JSONB := '[]'::jsonb;
  v_matched INT := 0;
  v_flagged INT := 0;
  v_total INT := 0;
  v_item JSONB;
  v_built_ts BIGINT;
  v_asset_ts BIGINT;
  v_status TEXT;
  v_reason TEXT;
  v_has_postgis BOOLEAN := FALSE;
  v_freeze_geom TEXT := NULL;
  v_geom_contained BOOLEAN := TRUE;
BEGIN
  SELECT freeze_id, captured_ts INTO v_freeze_id, v_freeze_ts
  FROM master.satellite_freeze
  WHERE proposal_id = p_proposal_id
  ORDER BY captured_ts DESC
  LIMIT 1;

  IF v_freeze_id IS NULL THEN
    RETURN QUERY SELECT 0, 0, 0, '{"status": "NO_FREEZE", "note": "Satellite freeze not found — all structures EXEMPT"}'::jsonb;
    RETURN;
  END IF;

  -- Check if PostGIS extension exists
  SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') INTO v_has_postgis;

  -- If PostGIS is available, attempt to load project boundary geometry for baseline containment check
  IF v_has_postgis THEN
    BEGIN
      SELECT p.boundary::text INTO v_freeze_geom
      FROM master.project p
      JOIN acquisition.acq_proposal ap ON ap.proj_cd = p.proj_cd
      WHERE ap.proposal_id = p_proposal_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_freeze_geom := NULL;
    END;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_structure_geometries, '[]'::jsonb)) LOOP
    v_total := v_total + 1;
    v_built_ts := NULL;
    v_asset_ts := NULL;
    v_geom_contained := TRUE;

    -- Lookup entry_ts from paf.asset if asset_id is provided
    IF v_item ? 'asset_id' AND (v_item->>'asset_id') IS NOT NULL AND (v_item->>'asset_id') <> '' THEN
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'paf' AND table_name = 'asset') THEN
          EXECUTE 'SELECT entry_ts FROM paf.asset WHERE asset_id::text = $1 LIMIT 1' INTO v_asset_ts USING (v_item->>'asset_id');
        ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'paf' AND table_name = 'paf_asset') THEN
          EXECUTE 'SELECT entry_ts FROM paf.paf_asset WHERE asset_id::text = $1 LIMIT 1' INTO v_asset_ts USING (v_item->>'asset_id');
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_asset_ts := NULL;
      END;
    END IF;

    -- COALESCE: (v_item->>'built_ts')::bigint, (v_item->>'entry_ts')::bigint, (SELECT entry_ts FROM paf.asset WHERE asset_id = (v_item->>'asset_id')::uuid)
    v_built_ts := COALESCE(
      CASE WHEN (v_item->>'built_ts') IS NOT NULL AND (v_item->>'built_ts') <> '' THEN (v_item->>'built_ts')::BIGINT ELSE NULL END,
      CASE WHEN (v_item->>'entry_ts') IS NOT NULL AND (v_item->>'entry_ts') <> '' THEN (v_item->>'entry_ts')::BIGINT ELSE NULL END,
      v_asset_ts
    );

    -- PostGIS geometry containment check if geometry is provided and PostGIS is enabled
    IF v_has_postgis AND v_freeze_geom IS NOT NULL AND (v_item ? 'geometry') AND (v_item->>'geometry') IS NOT NULL AND (v_item->>'geometry') <> '' THEN
      BEGIN
        EXECUTE 'SELECT ST_Contains(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326), ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))'
          INTO v_geom_contained
          USING v_freeze_geom, (v_item->>'geometry');
      EXCEPTION WHEN OTHERS THEN
        v_geom_contained := TRUE;
      END;
    END IF;

    -- Finding #12: Structures built after satellite freeze date or outside the baseline are flagged as post-freeze / speculative
    IF (v_built_ts IS NOT NULL AND v_built_ts > v_freeze_ts) OR (NOT v_geom_contained) THEN
      v_flagged := v_flagged + 1;
      v_status := 'FLAGGED';
      v_reason := 'Structure detected post-notification satellite freeze';
    ELSE
      v_matched := v_matched + 1;
      v_status := 'MATCH';
      v_reason := NULL;
    END IF;

    v_result := v_result || jsonb_build_object(
      'structure_ref', COALESCE(v_item->>'ref', v_item->>'id', v_item->>'paf_code', v_item->>'asset_id'),
      'status', v_status,
      'reason', v_reason,
      'built_ts', v_built_ts,
      'freeze_ts', v_freeze_ts,
      'freeze_id', v_freeze_id
    );
  END LOOP;

  RETURN QUERY SELECT v_total, v_matched, v_flagged, v_result;
END; $$ LANGUAGE plpgsql;


-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 4: UNLOCK GATE REMEDIATION (Findings #4 & #5)
-- ───────────────────────────────────────────────────────────────────────────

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
  v_forest_stage2 BOOLEAN := FALSE;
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

  -- 2. Check if M4 award is published (works for both payroll.compensation_payroll and payroll.compensation view):
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation_payroll') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation_payroll pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'payroll' AND table_name = 'compensation') THEN
    SELECT EXISTS (
      SELECT 1 FROM payroll.compensation pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'compensation_payroll') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.compensation_payroll pc
      WHERE pc.proposal_id = p_proposal_id
        AND pc.state = 'AwardPublished'
    ) INTO v_award;
  ELSE
    v_award := FALSE;
  END IF;

  -- 3. Check 21-day public notice window:
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'notification_publication') THEN
    EXECUTE 'SELECT NOT EXISTS (
      SELECT 1 FROM claims.notification_publication np
      WHERE np.proposal_id = $1
        AND np.is_window_clear = FALSE
        AND np.publication_type = ''FORM_III''
    )' INTO v_window USING p_proposal_id;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'claims' AND table_name = 'form_i_claim') THEN
    SELECT NOT EXISTS (
      SELECT 1 FROM claims.form_i_claim fic
      WHERE fic.proposal_id = p_proposal_id
        AND fic.transparency_window_ends_at IS NOT NULL
        AND fic.transparency_window_ends_at > now()
    ) INTO v_window;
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
          cg.claim_id IN (SELECT id FROM claims.form_i_claim WHERE proposal_id = $1)
          OR cg.related_id = $1::text
        )' INTO v_grv_count USING p_proposal_id;
  ELSIF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'grievance') THEN
    SELECT COUNT(*)::INT INTO v_grv_count
    FROM public.grievance g
    WHERE g.resolved_at IS NULL
      AND g.related_type = 'proposal'
      AND g.related_id = p_proposal_id::text;
  END IF;

  -- 5. Finding #4: Check M8 payment strictly in disbursement.order
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'disbursement' AND table_name = 'order') THEN
    SELECT EXISTS (
      SELECT 1 FROM disbursement.order do_tbl
      WHERE do_tbl.proposal_id = p_proposal_id
        AND do_tbl.status IN ('EXECUTED', 'RECONCILED', 'PAID')
    ) INTO v_payment;
  END IF;

  -- 6. Finding #5: Check Stage-II Forest Clearance in edx.exchange
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'edx' AND table_name = 'exchange') THEN
    SELECT EXISTS (
      SELECT 1 FROM edx.exchange ex
      WHERE ex.entity_id = p_proposal_id::text
        AND ex.exchange_type IN ('FCA_STAGE_II', 'FOREST_STAGE2')
        AND ex.outcome_code = 'APPROVED'
    ) INTO v_forest_stage2;
  END IF;

  -- 7. Evaluate gates per acquisition mode:
  IF v_mode_id IN (1, 2) THEN
    -- CBA / RFCTLARR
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
    -- Direct Purchase (Finding #4: check deed AND disbursement order paid)
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'DEED_NOT_EXECUTED');
    END IF;
    IF NOT v_payment THEN
      v_blockers := array_append(v_blockers, 'DISBURSEMENT_NOT_RECORDED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id IN (3, 4) THEN
    -- Govt Transfer (3) / Govt Lease (4)
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF v_grv_count > 0 THEN
      v_blockers := array_append(v_blockers, 'ACTIVE_GRIEVANCE_PENDING');
    END IF;

  ELSIF v_mode_id = 5 THEN
    -- Forest Diversion (Finding #5: check conveyance deed AND Stage-II clearance)
    IF NOT v_deed THEN
      v_blockers := array_append(v_blockers, 'CONVEYANCE_NOT_EXECUTED');
    END IF;
    IF NOT v_forest_stage2 THEN
      v_blockers := array_append(v_blockers, 'STAGE_II_FOREST_CLEARANCE_PENDING');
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
  'Mode-aware gate with Findings #4 and #5 remediation:
   - CBA/RFCTLARR (1/2): Award published + 21-day public notice window clear + 0 active grievances.
   - Direct Purchase (6): Registered deed + disbursement payment executed/reconciled (Finding #4) + 0 active grievances.
   - Govt Transfer/Lease (3/4): Conveyance deed executed + 0 active grievances.
   - Forest Diversion (5): Conveyance deed executed + Stage-II Forest Clearance approved (Finding #5) + 0 active grievances.';
