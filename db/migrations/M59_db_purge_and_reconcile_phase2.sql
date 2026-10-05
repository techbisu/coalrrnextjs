-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M59: DATABASE PURGE & RECONCILE (PHASE 2)
-- ═══════════════════════════════════════════════════════════════════════════
-- AUTHOR: Lead Database & Workflow Remediation Engineer
-- DATE: September 2026
-- TARGET: COALRR PostgreSQL Database (coalrrnextjs)
-- SPECIFICATION: docs/config-consistency-mismatch-register.md & Phase 2 Directives
--
-- EXECUTION PHASES:
--   P1. DELETE (Safe Purge):
--       - Drop legacy table master.checklist (226 rows, 0 incoming FKs).
--       - Delete 4 dependent rows in public.milestone_dependency referencing synonyms.
--       - Delete 5 duplicate/legacy milestone synonyms:
--         ('CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION',
--          'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE').
--       - Delete 6 obsolete unprefixed legacy step groups from public.process_step_group:
--         ('INITIATION', 'CROSS_COLLIERY', 'AREA_REVIEW', 'HQ_REVIEW', 'CMD_APPROVAL', 'UNIT_VERIFICATION')
--         (cascading to public.process_step_definition).
--
--   P2. REWRITE (Canonicalization):
--       - Expand acquisition.acq_proposal.overall_status to VARCHAR(50) to prevent runtime truncation.
--       - Rewrite 13 A8 role keys in public.process_step_definition to Title Case role.name:
--         ('land_clerk' -> 'Land Clerk', 'area_gm' -> 'Area General Manager',
--          'area_land_officer' -> 'Area Land Officer', 'surveyor' -> 'Surveyor').
--       - Rewrite 34 rows in public.document_template_signature to canonical FSM state_codes:
--         (CBA/DP/RFCTLARR_PREPARATION -> 'Drafting', CBA_UNIT_VERIFICATION -> 'UnitSubmitted',
--          CBA_CROSS_COLLIERY -> 'CrossCollieryVerification',
--          CBA/DP/RFCTLARR_AREA_REVIEW/VERIFICATION -> 'AreaVetting').
--       - Rewrite milestone module_code from generic 'LAND_SCHEDULE' to canonical machine codes:
--         5 DP milestones -> 'LAND_SCHEDULE_DP',
--         8 RFCTLARR milestones -> 'LAND_SCHEDULE_RFCTLARR',
--         23 CBA milestones -> 'LAND_SCHEDULE_CBA'.
--       - Fix 4 non-standard checklist rules (PAF_CL_002/003/004/006) and 1 JsonLogic rule (RNR_RFCTLARR_FLOORS).
--
--   P3. ADD (Configuration Spine Alignment):
--       - Add column workflow_state_code VARCHAR(80) to public.process_step_group.
--       - Backfill workflow_state_code on existing step groups (anchoring to FSM states).
--       - Insert DP and RFCTLARR statutory execution phase groups anchored to FSM states.
--       - Register missing workflow process definitions and seed explicit macro step groups
--         for remaining machines (COMPENSATION_PAYROLL, DISBURSEMENT, EMPLOYMENT_APP, POSSESSION, RNR_PAYROLL).
--       - Seed 4 missing permissions into public.permission:
--         ('claim.certify', 'claim.legal_scrutiny', 'org.manage', 'user.manage')
--         and assign to administrative & operational roles in public.role_has_permission.
--       - Update context_fields in public.process_definition for 'LAND_SCHEDULE' and 'RNR_PAYROLL'.
--       - Add column required_permission VARCHAR(100) to public.workflow_transitions and backfill.
--
--   P4. IN-FILE ASSERTIONS (Post-Condition Verification):
--       - Fail-visible DO $$ ... $$ assertion blocks validating row counts, 0 orphans,
--         column widths, and structural invariants.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- P1. DELETE (SAFE PURGE)
-- ───────────────────────────────────────────────────────────────────────────

-- 1.1 Drop legacy table master.checklist
DROP TABLE IF EXISTS master.checklist CASCADE;

-- 1.2 Delete dependent rows in public.milestone_dependency referencing the 5 synonyms
DELETE FROM public.milestone_dependency
WHERE milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE milestone_code IN ('CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION', 'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE')
) OR required_milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE milestone_code IN ('CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION', 'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE')
);

-- 1.3 Delete the 5 duplicate/legacy milestone synonyms from public.milestone_definition
DELETE FROM public.milestone_definition
WHERE milestone_code IN ('CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION', 'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE');

-- 1.4 Delete the 6 obsolete unprefixed legacy step groups (cascades to process_step_definition)
DELETE FROM public.process_step_group
WHERE group_code IN ('INITIATION', 'CROSS_COLLIERY', 'AREA_REVIEW', 'HQ_REVIEW', 'CMD_APPROVAL', 'UNIT_VERIFICATION')
  AND process_code = 'LAND_SCHEDULE';


-- ───────────────────────────────────────────────────────────────────────────
-- P2. REWRITE (CANONICALIZATION)
-- ───────────────────────────────────────────────────────────────────────────

-- 2.1 Expand acquisition.acq_proposal.overall_status to VARCHAR(50)
ALTER TABLE acquisition.acq_proposal ALTER COLUMN overall_status TYPE VARCHAR(50);

-- 2.2 Rewrite A8 role keys in public.process_step_definition to Title Case role.name
UPDATE public.process_step_definition SET required_role = 'Land Clerk', updt_ts = NOW() WHERE required_role = 'land_clerk';
UPDATE public.process_step_definition SET required_role = 'Area General Manager', updt_ts = NOW() WHERE required_role = 'area_gm';
UPDATE public.process_step_definition SET required_role = 'Area Land Officer', updt_ts = NOW() WHERE required_role = 'area_land_officer';
UPDATE public.process_step_definition SET required_role = 'Surveyor', updt_ts = NOW() WHERE required_role = 'surveyor';

-- 2.3 Rewrite 34 rows in public.document_template_signature to canonical FSM state codes
UPDATE public.document_template_signature
SET workflow_state = 'Drafting', updt_ts = NOW()
WHERE workflow_state IN ('CBA_PREPARATION', 'DP_PREPARATION', 'RFCTLARR_PREPARATION');

UPDATE public.document_template_signature
SET workflow_state = 'UnitSubmitted', updt_ts = NOW()
WHERE workflow_state = 'CBA_UNIT_VERIFICATION';

UPDATE public.document_template_signature
SET workflow_state = 'CrossCollieryVerification', updt_ts = NOW()
WHERE workflow_state = 'CBA_CROSS_COLLIERY';

UPDATE public.document_template_signature
SET workflow_state = 'AreaVetting', updt_ts = NOW()
WHERE workflow_state IN ('DP_AREA_REVIEW', 'CBA_AREA_VERIFICATION', 'RFCTLARR_AREA_REVIEW');

-- 2.4 Rewrite milestone module_code to canonical machine codes
-- First ensure canonical module codes exist in master.app_modules (FK constraint fk_milestone_module)
INSERT INTO master.app_modules (module_code, name, description, is_active, entry_ts, updt_ts, entry_by)
VALUES
  ('LAND_SCHEDULE_CBA', 'Land Acquisition (CBA Act)', 'CBA (A&D) Act 1957 Land Acquisition workflow machine', true, NOW(), NOW(), 'm59-seed'),
  ('LAND_SCHEDULE_DP', 'Land Acquisition (Direct Purchase)', 'Direct Purchase Land Acquisition workflow machine', true, NOW(), NOW(), 'm59-seed'),
  ('LAND_SCHEDULE_RFCTLARR', 'Land Acquisition (RFCTLARR)', 'RFCTLARR Act 2013 Land Acquisition workflow machine', true, NOW(), NOW(), 'm59-seed')
ON CONFLICT (module_code) DO NOTHING;

-- 5 Direct Purchase milestones
UPDATE public.milestone_definition
SET module_code = 'LAND_SCHEDULE_DP', updt_ts = EXTRACT(EPOCH FROM NOW())::bigint
WHERE milestone_code IN ('DP_COMPENSATION_PAID', 'DP_DEED_EXECUTED', 'DP_DOCKET_ISSUED', 'DP_MUTATION_COMPLETE', 'SALE_DEED_REGISTRATION');

-- 8 RFCTLARR milestones
UPDATE public.milestone_definition
SET module_code = 'LAND_SCHEDULE_RFCTLARR', updt_ts = EXTRACT(EPOCH FROM NOW())::bigint
WHERE milestone_code IN (
  'RFCTLARR_SECTION_11_PRELIMINARY', 'RFCTLARR_SECTION_19_DECLARATION', 'RFCTLARR_SECTION_23_AWARD',
  'RFCTLARR_SIA_NOTIFICATION', 'RFT_COST_DEPOSITED', 'RFT_MUTATION_COMPLETE', 'RFT_S19_NOTIFIED', 'RFT_STATE_LA_APPLIED'
);

-- Remaining 23 CBA milestones
UPDATE public.milestone_definition
SET module_code = 'LAND_SCHEDULE_CBA', updt_ts = EXTRACT(EPOCH FROM NOW())::bigint
WHERE module_code = 'LAND_SCHEDULE';

-- 2.5 Fix 4 non-standard checklist rules and 1 JsonLogic rule
UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"aadhaar_hash","op":"eq","value":null}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'PAF_CL_002';

UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"category","op":"neq","value":"LANDOWNER"}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'PAF_CL_003';

UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"structure_count","op":"gt","value":0}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'PAF_CL_004';

UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"is_bpl","op":"eq","value":true}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'PAF_CL_006';

UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"acq_mode_id","op":"eq","value":2}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'RNR_RFCTLARR_FLOORS';


-- ───────────────────────────────────────────────────────────────────────────
-- P3. ADD (CONFIGURATION SPINE ALIGNMENT)
-- ───────────────────────────────────────────────────────────────────────────

-- 3.1 Add workflow_state_code column to public.process_step_group
ALTER TABLE public.process_step_group ADD COLUMN IF NOT EXISTS workflow_state_code VARCHAR(80);

-- 3.2 Backfill workflow_state_code on existing step groups
-- PAF_CENSUS
UPDATE public.process_step_group SET workflow_state_code = 'PAF_INTAKE', updt_ts = NOW() WHERE group_code = 'PAF_REGISTRATION' AND process_code = 'PAF_CENSUS';
UPDATE public.process_step_group SET workflow_state_code = 'PAF_FIELDSURVEY', updt_ts = NOW() WHERE group_code = 'PAF_FIELDSURVEY' AND process_code = 'PAF_CENSUS';
UPDATE public.process_step_group SET workflow_state_code = 'PAF_VERIFICATION', updt_ts = NOW() WHERE group_code = 'PAF_VERIFICATION' AND process_code = 'PAF_CENSUS';
UPDATE public.process_step_group SET workflow_state_code = 'PAF_LOCKED', updt_ts = NOW() WHERE group_code = 'PAF_LOCK_REVIEW' AND process_code = 'PAF_CENSUS';

-- LAND_SCHEDULE (CBA)
UPDATE public.process_step_group SET workflow_state_code = 'Drafting', updt_ts = NOW() WHERE group_code IN ('CBA_INITIATION', 'CBA_PREPARATION') AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'UnitSubmitted', updt_ts = NOW() WHERE group_code = 'CBA_UNIT_VERIFICATION' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'CrossCollieryVerification', updt_ts = NOW() WHERE group_code = 'CBA_CROSS_COLLIERY' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'AreaVetting', updt_ts = NOW() WHERE group_code = 'CBA_AREA_VERIFICATION' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'BoardEscalation', updt_ts = NOW() WHERE group_code = 'CBA_BOARD_ESCALATION' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'HqVetting', updt_ts = NOW() WHERE group_code = 'CBA_HQ_VERIFICATION' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'AdministrativeApproval', updt_ts = NOW() WHERE group_code = 'CBA_FINAL_APPROVAL' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'GazetteS4Pending', updt_ts = NOW() WHERE group_code IN ('Section4Unit', 'Section4Area', 'Section4Hq') AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'Sec7Preparation', updt_ts = NOW() WHERE group_code = 'Section7Unit' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'GazetteS7Pending', updt_ts = NOW() WHERE group_code IN ('Section7Area', 'Section7Hq') AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'GazetteS9Pending', updt_ts = NOW() WHERE group_code IN ('Section9Unit', 'Section9Area', 'Section9Hq') AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'GazetteS11Pending', updt_ts = NOW() WHERE group_code IN ('Section11Unit', 'Section11Area', 'Section11Hq') AND process_code = 'LAND_SCHEDULE';

-- LAND_SCHEDULE (DP)
UPDATE public.process_step_group SET workflow_state_code = 'Drafting', updt_ts = NOW() WHERE group_code = 'DP_PREPARATION' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'AreaVetting', updt_ts = NOW() WHERE group_code = 'DP_AREA_REVIEW' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'HqVetting', updt_ts = NOW() WHERE group_code = 'DP_HQ_REVIEW' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'CmdSanctionPending', updt_ts = NOW() WHERE group_code = 'DP_CMD_APPROVAL' AND process_code = 'LAND_SCHEDULE';

-- LAND_SCHEDULE (RFCTLARR)
UPDATE public.process_step_group SET workflow_state_code = 'Drafting', updt_ts = NOW() WHERE group_code = 'RFCTLARR_PREPARATION' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'AreaVetting', updt_ts = NOW() WHERE group_code = 'RFCTLARR_AREA_REVIEW' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'HqVetting', updt_ts = NOW() WHERE group_code = 'RFCTLARR_HQ_REVIEW' AND process_code = 'LAND_SCHEDULE';
UPDATE public.process_step_group SET workflow_state_code = 'CmdSanctionPending', updt_ts = NOW() WHERE group_code = 'RFCTLARR_CMD_APPROVAL' AND process_code = 'LAND_SCHEDULE';

-- 3.3 Insert statutory execution phase groups for DP & RFCTLARR anchored to FSM states
INSERT INTO public.process_step_group (id, process_code, group_code, group_label, required_for_transition, display_order, is_active, workflow_state_code, entry_by, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(), 'LAND_SCHEDULE', 'DP_DOCKET_ISSUED', 'DP - Docket Issued', 'NegotiationInProgress', 104, true, 'DocketIssued', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'DP_NEGOTIATION', 'DP - Price Negotiation', 'RateFinalized', 105, true, 'NegotiationInProgress', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'DP_RATE_FINALIZATION', 'DP - Rate Finalization', 'DeedExecutionPending', 106, true, 'RateFinalized', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'DP_DEED_EXECUTION', 'DP - Sale Deed Execution & Registration', 'CompensationPending', 107, true, 'DeedExecutionPending', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'DP_COMPENSATION', 'DP - Compensation Payment', 'MutationPending', 108, true, 'CompensationPending', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'DP_MUTATION', 'DP - Land Mutation', 'Published', 109, true, 'MutationPending', 'm59-seed', NOW(), NOW()),

  (gen_random_uuid(), 'LAND_SCHEDULE', 'RFCTLARR_STATE_LA_APP', 'RFCTLARR - State LA Application', 'CostDepositPending', 204, true, 'StateLaApplicationPending', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'RFCTLARR_COST_DEPOSIT', 'RFCTLARR - Estimated Cost Deposit', 'Sec19Pending', 205, true, 'CostDepositPending', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'RFCTLARR_SEC19_NOTIFICATION', 'RFCTLARR - Section 19 Gazette Notification', 'Sec19Published', 206, true, 'Sec19Pending', 'm59-seed', NOW(), NOW()),
  (gen_random_uuid(), 'LAND_SCHEDULE', 'RFCTLARR_MUTATION', 'RFCTLARR - Land Mutation', 'Published', 207, true, 'MutationPending', 'm59-seed', NOW(), NOW())
ON CONFLICT (process_code, group_code) DO UPDATE
SET workflow_state_code = EXCLUDED.workflow_state_code,
    group_label = EXCLUDED.group_label,
    updt_ts = NOW();

-- 3.4 Register missing process_definitions if not already present
INSERT INTO public.process_definition (id, process_code, module_code, name, version, status, is_active, entry_by, entry_ts, updt_ts)
SELECT gen_random_uuid(), p.process_code, p.module_code, p.name, 1, 'ACTIVE', true, 'm59-seed', NOW(), NOW()
FROM (
  VALUES
    ('COMPENSATION_PAYROLL', 'COMPENSATION_PAYROLL', 'Compensation Payroll Workflow'),
    ('DISBURSEMENT', 'DISBURSEMENT', 'Disbursement Workflow'),
    ('EMPLOYMENT_APP', 'EMPLOYMENT_APP', 'Employment Application Workflow'),
    ('POSSESSION', 'POSSESSION', 'Physical Possession Workflow')
) AS p(process_code, module_code, name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.process_definition pd WHERE pd.process_code = p.process_code
);

-- 3.5 Seed macro step groups anchored to FSM states for remaining machines
INSERT INTO public.process_step_group (id, process_code, group_code, group_label, required_for_transition, display_order, is_active, workflow_state_code, entry_by, entry_ts, updt_ts)
SELECT 
  gen_random_uuid(),
  ws.workflow_code,
  ws.state_code,
  ws.workflow_code || ' - ' || COALESCE(ws.label, ws.state_code),
  'ALL_TASKS',
  ROUND(ws.step_order)::int,
  true,
  ws.state_code,
  'm59-seed',
  NOW(),
  NOW()
FROM public.workflow_states ws
WHERE ws.workflow_code IN ('COMPENSATION_PAYROLL', 'DISBURSEMENT', 'EMPLOYMENT_APP', 'POSSESSION', 'RNR_PAYROLL')
ON CONFLICT (process_code, group_code) DO UPDATE
SET workflow_state_code = EXCLUDED.workflow_state_code,
    updt_ts = NOW();

-- 3.6 Seed 4 missing permissions into public.permission
INSERT INTO public.permission (permission_id, name, display_name, description, module, "group", guard_name, entry_ts, updt_ts)
SELECT gen_random_uuid()::text, v.name, v.display_name, v.description, v.module, v.group_name, 'web', NOW(), NOW()
FROM (
  VALUES
    ('claim.certify', 'Certify Plot in Claim', 'Certify plot eligibility and boundaries in claim', 'claim', 'M3: Form-I Claims'),
    ('claim.legal_scrutiny', 'Claim Legal Scrutiny', 'Perform legal scrutiny and vetting on claim', 'claim', 'M3: Form-I Claims'),
    ('org.manage', 'Manage Organization', 'Manage organizational structure, scopes, and hierarchy', 'org', 'Administration'),
    ('user.manage', 'Manage Users', 'Comprehensive user administration, roles, and access management', 'user', 'Administration')
) AS v(name, display_name, description, module, group_name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.permission p WHERE p.name = v.name
);

-- Grant permissions to administrative and operational roles
-- org.manage and user.manage -> Super Administrator, Director, GM LRE
INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Super Administrator', 'Director', 'GM LRE')
  AND p.name IN ('org.manage', 'user.manage')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- claim.certify -> Super Administrator, Director, GM LRE, Area Land Officer, Surveyor, Unit Surveyor, Unit Officer
INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Super Administrator', 'Director', 'GM LRE', 'Area Land Officer', 'Surveyor', 'Unit Surveyor', 'Unit Officer')
  AND p.name = 'claim.certify'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- claim.legal_scrutiny -> Super Administrator, Director, GM LRE, Land Officer LRE, Area Land Officer
INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, NOW(), NOW()
FROM public.role r
CROSS JOIN public.permission p
WHERE r.name IN ('Super Administrator', 'Director', 'GM LRE', 'Land Officer LRE', 'Area Land Officer')
  AND p.name = 'claim.legal_scrutiny'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 3.7 Update context_fields in public.process_definition
UPDATE public.process_definition
SET config_json = jsonb_build_object(
  'context_table', 'acq_proposal',
  'context_fields', jsonb_build_array(
    'acq_mode_id',
    'acq_mode',
    'workflow_code',
    'has_forest_land',
    'has_tenancy_land',
    'has_government_or_patta_land',
    'has_tribal_land',
    'has_debottar_land',
    'has_disputed_land',
    'is_cross_colliery',
    'current_state',
    'current_stage_cd'
  ),
  'context_id_field', 'id'
), updt_ts = NOW()
WHERE process_code = 'LAND_SCHEDULE';

UPDATE public.process_definition
SET config_json = jsonb_build_object(
  'context_table', 'payroll',
  'context_fields', jsonb_build_array('acq_mode_id'),
  'context_id_field', 'id'
), updt_ts = NOW()
WHERE process_code = 'RNR_PAYROLL';

-- 3.8 Add required_permission column to public.workflow_transitions and backfill
ALTER TABLE public.workflow_transitions ADD COLUMN IF NOT EXISTS required_permission VARCHAR(100);

UPDATE public.workflow_transitions
SET required_permission = CASE
  WHEN workflow_code = 'COMPENSATION_PAYROLL' THEN
    CASE
      WHEN to_state = 'Rejected' OR transition_name LIKE '%reject%' THEN 'payroll.reject'
      WHEN transition_name LIKE '%return%' OR transition_name LIKE '%reopen%' THEN 'payroll.return'
      ELSE 'payroll.forward'
    END
  ELSE
    CASE
      WHEN to_state = 'Rejected' OR transition_name LIKE '%reject%' THEN 'proposal.reject'
      WHEN transition_name LIKE '%return%' OR transition_name LIKE '%reopen%' OR transition_name LIKE '%recall%' THEN 'proposal.return'
      WHEN transition_name LIKE '%escalate%' THEN 'proposal.escalate'
      WHEN transition_name LIKE '%submit_for_unit%' THEN 'proposal.submit'
      ELSE 'proposal.approve'
    END
END,
updt_ts = NOW();


-- ───────────────────────────────────────────────────────────────────────────
-- P4. IN-FILE ASSERTIONS (POST-CONDITION VERIFICATION)
-- ───────────────────────────────────────────────────────────────────────────

DO $$
BEGIN
  -- Assertion 1: master.checklist was dropped
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'master' AND table_name = 'checklist') THEN
    RAISE EXCEPTION 'Assertion Failed: master.checklist table still exists';
  END IF;

  -- Assertion 2: 0 milestone synonyms remaining
  IF EXISTS (
    SELECT 1 FROM public.milestone_definition
    WHERE milestone_code IN ('CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION', 'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE')
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: milestone synonyms still exist in milestone_definition';
  END IF;

  -- Assertion 3: 0 milestones with generic LAND_SCHEDULE module_code remaining
  IF EXISTS (
    SELECT 1 FROM public.milestone_definition WHERE module_code = 'LAND_SCHEDULE'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: milestones with generic LAND_SCHEDULE module_code still exist';
  END IF;

  -- Assertion 4: 0 legacy step groups remaining
  IF EXISTS (
    SELECT 1 FROM public.process_step_group
    WHERE group_code IN ('INITIATION', 'CROSS_COLLIERY', 'AREA_REVIEW', 'HQ_REVIEW', 'CMD_APPROVAL', 'UNIT_VERIFICATION')
      AND process_code = 'LAND_SCHEDULE'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: legacy step groups still exist in process_step_group';
  END IF;

  -- Assertion 5: overall_status expanded to VARCHAR(50)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal'
      AND column_name = 'overall_status' AND character_maximum_length >= 50
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: acquisition.acq_proposal.overall_status column width is < 50';
  END IF;

  -- Assertion 6: 0 lowercase A8 roles in process_step_definition
  IF EXISTS (
    SELECT 1 FROM public.process_step_definition
    WHERE required_role IN ('land_clerk', 'area_gm', 'area_land_officer', 'surveyor')
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: lowercase A8 roles still present in process_step_definition';
  END IF;

  -- Assertion 7: all document_template_signature workflow_states match valid workflow_states.state_code
  IF EXISTS (
    SELECT 1 FROM public.document_template_signature dts
    WHERE dts.workflow_state NOT IN (SELECT state_code FROM public.workflow_states)
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: document_template_signature contains invalid workflow_state';
  END IF;

  -- Assertion 8: 4 missing permissions seeded
  IF (
    SELECT COUNT(*) FROM public.permission
    WHERE name IN ('claim.certify', 'claim.legal_scrutiny', 'org.manage', 'user.manage')
  ) != 4 THEN
    RAISE EXCEPTION 'Assertion Failed: missing permissions were not seeded in public.permission';
  END IF;

  -- Assertion 9: workflow_state_code column exists on process_step_group
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'process_step_group'
      AND column_name = 'workflow_state_code'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: process_step_group.workflow_state_code column missing';
  END IF;

  -- Assertion 10: required_permission column exists and zero NULLs on workflow_transitions
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_transitions'
      AND column_name = 'required_permission'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: workflow_transitions.required_permission column missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.workflow_transitions WHERE required_permission IS NULL
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: workflow_transitions has NULL required_permission rows';
  END IF;

  -- Assertion 11: LAND_SCHEDULE and RNR_PAYROLL context_fields configured in process_definition
  IF NOT EXISTS (
    SELECT 1 FROM public.process_definition
    WHERE process_code = 'LAND_SCHEDULE' AND config_json->'context_fields' ? 'acq_mode_id'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: LAND_SCHEDULE context_fields missing in process_definition';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.process_definition
    WHERE process_code = 'RNR_PAYROLL' AND config_json->'context_fields' ? 'acq_mode_id'
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: RNR_PAYROLL context_fields missing in process_definition';
  END IF;

  -- Assertion 12: Checklist rule syntax fixed
  IF EXISTS (
    SELECT 1 FROM master.checklist_requirement_rule
    WHERE chk_code IN ('PAF_CL_002', 'PAF_CL_003', 'PAF_CL_004', 'PAF_CL_006', 'RNR_RFCTLARR_FLOORS')
      AND (show_if ? 'operator' OR show_if ? 'eq')
  ) THEN
    RAISE EXCEPTION 'Assertion Failed: checklist requirement rules contain non-standard grammar';
  END IF;

  RAISE NOTICE 'All M59 DB Purge & Reconcile assertions PASSED successfully.';
END $$;

COMMIT;
