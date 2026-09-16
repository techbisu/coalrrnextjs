-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M43: PHYSICAL POSSESSION (M5) WORKFLOW TRANSITIONS & STATE REMEDIATION
--
-- Remediates workflow transitions and state descriptions for Module 5 (POSSESSION):
-- 1. Updates description of state DISPATCHED in public.workflow_states to:
--    'Field officer sent to the plot; Form-II verified from M3'
-- 2. Seeds the canonical workflow transitions for workflow_code = 'POSSESSION'
--    into public.workflow_transitions:
--    - dispatch_field_team (AWAITING_DISPATCH -> DISPATCHED)
--    - sync_offline_capture (DISPATCHED -> CAPTURED)
--    - verify_geotag (CAPTURED -> GEOTAG_VERIFIED)
--    - lock_possession (GEOTAG_VERIFIED -> SIGNED_LOCKED)
--    - flag_incomplete (CAPTURED -> INCOMPLETE)
--    - reject_capture (CAPTURED -> REJECTED)
--    - re_dispatch (INCOMPLETE -> DISPATCHED)
--    - re_dispatch_rejected (REJECTED -> DISPATCHED)
--    - follow_up_cleared (INCOMPLETE -> GEOTAG_VERIFIED)
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 1: WORKFLOW STATE DESCRIPTION UPDATE
-- ───────────────────────────────────────────────────────────────────────────

UPDATE public.workflow_states
SET description = 'Field officer sent to the plot; Form-II verified from M3'
WHERE workflow_code = 'POSSESSION' AND state_code = 'DISPATCHED';

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 2: SEED CANONICAL WORKFLOW TRANSITIONS FOR POSSESSION
-- ───────────────────────────────────────────────────────────────────────────

DELETE FROM public.workflow_transitions WHERE workflow_code = 'POSSESSION';

INSERT INTO public.workflow_transitions (
  transition_id, workflow_code, transition_name, label, from_state, to_state,
  required_role, guard_key, is_active, sort_order, entry_by, updt_by,
  routing_type, allow_self, max_recipients, require_justification, allow_recommendations
) VALUES
  -- 1. Dispatch Field Team (requires Form-II verified)
  (gen_random_uuid()::text, 'POSSESSION', 'dispatch_field_team',
   'Dispatch Field Team (Form-II Wizard)', 'AWAITING_DISPATCH', 'DISPATCHED',
   'surveyor', 'FormIiVerifiedGuard', true, 10, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 2. Sync Offline Mobile Capture (requires registered device + valid Ed25519 signature)
  (gen_random_uuid()::text, 'POSSESSION', 'sync_offline_capture',
   'Sync Offline Mobile Capture', 'DISPATCHED', 'CAPTURED',
   'surveyor', 'DeviceSignatureGuard', true, 20, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 3. Verify Boundary Geofence (requires valid GPS trace inside project boundary polygon)
  (gen_random_uuid()::text, 'POSSESSION', 'verify_geotag',
   'Verify Boundary Geofence', 'CAPTURED', 'GEOTAG_VERIFIED',
   'surveyor', 'GeofenceValidGuard', true, 30, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 4. Sign & Lock (Mine Manager digital sign + Collector paper return / Seller ack + zero standing structures)
  (gen_random_uuid()::text, 'POSSESSION', 'lock_possession',
   'Sign & Lock (Execute Form-IV)', 'GEOTAG_VERIFIED', 'SIGNED_LOCKED',
   'mine_manager', 'DualSignoffGuard', true, 40, 'system', 'system',
   'FORCED', false, 1, false, true),

  -- 5. Flag Incomplete (PAF structures standing or families not vacated)
  (gen_random_uuid()::text, 'POSSESSION', 'flag_incomplete',
   'Flag Incomplete (Structures Standing / Unvacated)', 'CAPTURED', 'INCOMPLETE',
   'surveyor', NULL, true, 50, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 6. Reject Capture (GPS coordinates fall outside project boundary)
  (gen_random_uuid()::text, 'POSSESSION', 'reject_capture',
   'Reject Capture (Boundary Violation)', 'CAPTURED', 'REJECTED',
   'surveyor', NULL, true, 60, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 7. Re-dispatch from Incomplete
  (gen_random_uuid()::text, 'POSSESSION', 're_dispatch',
   'Re-dispatch Field Team from Incomplete', 'INCOMPLETE', 'DISPATCHED',
   'area_office', NULL, true, 70, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 8. Re-dispatch from Rejection
  (gen_random_uuid()::text, 'POSSESSION', 're_dispatch_rejected',
   'Re-dispatch Field Team from Rejection', 'REJECTED', 'DISPATCHED',
   'area_office', NULL, true, 80, 'system', 'system',
   'FORCED', false, 1, true, true),

  -- 9. Mark Follow-up Cleared (advance directly to GEOTAG_VERIFIED once structures vacated)
  (gen_random_uuid()::text, 'POSSESSION', 'follow_up_cleared',
   'Clear Follow-up & Advance to Geotag Verified', 'INCOMPLETE', 'GEOTAG_VERIFIED',
   'surveyor', 'StructureClearedGuard', true, 90, 'system', 'system',
   'FORCED', false, 1, false, true);

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 3: VERIFICATION
-- ───────────────────────────────────────────────────────────────────────────

DO $$ DECLARE
  v_transition_count INT;
  v_dispatched_desc TEXT;
BEGIN
  SELECT COUNT(*) INTO v_transition_count
  FROM public.workflow_transitions
  WHERE workflow_code = 'POSSESSION';

  IF v_transition_count < 8 THEN
    RAISE WARNING 'M43 verification: expected at least 8 transitions for POSSESSION, found %', v_transition_count;
  ELSE
    RAISE NOTICE '✅ M43 verification: % transitions successfully seeded for POSSESSION', v_transition_count;
  END IF;

  SELECT description INTO v_dispatched_desc
  FROM public.workflow_states
  WHERE workflow_code = 'POSSESSION' AND state_code = 'DISPATCHED';

  IF v_dispatched_desc = 'Field officer sent to the plot; Form-II verified from M3' THEN
    RAISE NOTICE '✅ M43 verification: DISPATCHED state description correctly updated';
  ELSE
    RAISE WARNING 'M43 verification: DISPATCHED description does not match expected: %', v_dispatched_desc;
  END IF;
END $$;
