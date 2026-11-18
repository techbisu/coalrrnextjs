-- ═══════════════════════════════════════════════════════════════════════════
-- COALRR PLATFORM — STATUTORY DOCUMENT SIGNATURE WORKFLOW STATE MIGRATION
-- ═══════════════════════════════════════════════════════════════════════════
-- Target: public.document_template_signature (and master.document_template_signature if present)
-- Purpose:
--   Remediates workflow state mismatches across all 30 statutory document templates:
--   1. Phased Staging Hierarchy:
--      - Stage 1 (Preparation / Drafting): Surveyor / Colliery Amin / Land Clerk
--      - Stage 2 (Unit Verification / Submitted): Colliery Manager, Project Agent / GM
--      - Stage 2.5 (Cross-Colliery Verification): Adjacent Colliery & Area officials (Form-VII)
--      - Stage 3 (Area Vetting): Staff Officer (Land / Mining), AFM, Area GM
--      - Stage 4 (HQ Scrutiny / Review): GM (L&RE HQ), Land Officer (HQ)
--      - Stage 5 (Board / CMD Sanction): Board / CMD
--   2. Form-VII Staging Fixes:
--      - Purchasing Land Clerk & Surveyor: CBA_PREPARATION / DP_PREPARATION / RFCTLARR_PREPARATION (Stage 1)
--      - Purchasing Project Manager & Agent: CBA_UNIT_VERIFICATION / DP_UNIT_VERIFICATION / RFCTLARR_UNIT_VERIFICATION (Stage 2)
--      - Purchasing Area Land Officer & Area GM: CBA_AREA_VERIFICATION / DP_AREA_VERIFICATION / RFCTLARR_AREA_VERIFICATION (Stage 3, moved from premature Unit Verification)
--      - Adjacent Colliery & Area: CBA_CROSS_COLLIERY (Stage 2.5)
--   3. Form-XVI Five-Point Certificate:
--      - Surveyor: CBA_PREPARATION / DP_PREPARATION / RFCTLARR_PREPARATION (Stage 1)
--      - Manager & Agent: CBA_UNIT_VERIFICATION / DP_UNIT_VERIFICATION / RFCTLARR_UNIT_VERIFICATION (Stage 2)
--   4. Form-XXII Area Land Cell Clearance:
--      - Area Land Cell Member, ALDO, Area GM: CBA_AREA_VERIFICATION / DP_AREA_VERIFICATION / RFCTLARR_AREA_VERIFICATION (Stage 3, aligned from DP_AREA_REVIEW)
--   5. Universal Templates (Remaining 27 Templates):
--      - Updated from NULL / Preparation states to canonical workflow states (Drafting, UnitSubmitted, AreaVetting, HqVetting)
--
-- Safety: IDEMPOTENT & FULLY TRANSACTIONAL. Can be safely executed multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

SET search_path TO public, master;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 1: MODE-SCOPED TEMPLATES (FORM_VII, FORM_XVI, FORM_XXII)
-- ───────────────────────────────────────────────────────────────────────────

-- 1.1 FORM_VII: Correct Purchasing Area Land Officer and Area GM from Unit Verification to Area Vetting
UPDATE public.document_template_signature
SET workflow_state = 'CBA_AREA_VERIFICATION', updt_ts = CURRENT_TIMESTAMP, updt_by = 'migration_workflow_fix'
WHERE template_code = 'FORM_VII'
  AND sig_permission IN ('form_vii.sign.purchasing_area_land_officer', 'form_vii.sign.purchasing_area_gm')
  AND workflow_state = 'CBA_UNIT_VERIFICATION';

-- 1.2 FORM_VII: Insert missing DP and RFCTLARR Unit Verification rows (Manager & Agent)
INSERT INTO public.document_template_signature (
    id, template_code, sig_permission, workflow_state, placeholders, is_required, display_order, entry_ts, updt_ts, entry_by
)
SELECT 
    gen_random_uuid(),
    t.template_code,
    t.sig_permission,
    t.workflow_state,
    t.placeholders,
    t.is_required,
    t.display_order,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    'migration_workflow_fix'
FROM (
    VALUES
        ('FORM_VII', 'form_vii.sign.purchasing_project_manager', 'DP_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingProjectManagerSignature","label":"Colliery/Project Manager (Purchasing Mine)"}'::jsonb, true, 3),
        ('FORM_VII', 'form_vii.sign.purchasing_project_agent', 'DP_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingProjectAgentSignature","label":"Colliery/Project Agent (Purchasing Mine)"}'::jsonb, true, 4),
        ('FORM_VII', 'form_vii.sign.purchasing_project_manager', 'RFCTLARR_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingProjectManagerSignature","label":"Colliery/Project Manager (Purchasing Mine)"}'::jsonb, true, 3),
        ('FORM_VII', 'form_vii.sign.purchasing_project_agent', 'RFCTLARR_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingProjectAgentSignature","label":"Colliery/Project Agent (Purchasing Mine)"}'::jsonb, true, 4)
) AS t(template_code, sig_permission, workflow_state, placeholders, is_required, display_order)
WHERE NOT EXISTS (
    SELECT 1 FROM public.document_template_signature dts
    WHERE dts.template_code = t.template_code
      AND dts.sig_permission = t.sig_permission
      AND dts.workflow_state = t.workflow_state
);

-- 1.3 FORM_VII: Insert missing DP and RFCTLARR Area Verification rows (ALDO & AGM)
INSERT INTO public.document_template_signature (
    id, template_code, sig_permission, workflow_state, placeholders, is_required, display_order, entry_ts, updt_ts, entry_by
)
SELECT 
    gen_random_uuid(),
    t.template_code,
    t.sig_permission,
    t.workflow_state,
    t.placeholders,
    t.is_required,
    t.display_order,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    'migration_workflow_fix'
FROM (
    VALUES
        ('FORM_VII', 'form_vii.sign.purchasing_area_land_officer', 'DP_AREA_VERIFICATION', '{"placeholder_key":"PurchasingAreaLandOfficerSignature","label":"Area Land Dealing Officer (Purchasing Area)"}'::jsonb, true, 5),
        ('FORM_VII', 'form_vii.sign.purchasing_area_gm', 'DP_AREA_VERIFICATION', '{"placeholder_key":"PurchasingAreaGeneralManagerSignature","label":"Area General Manager (Purchasing Area)"}'::jsonb, true, 6),
        ('FORM_VII', 'form_vii.sign.purchasing_area_land_officer', 'RFCTLARR_AREA_VERIFICATION', '{"placeholder_key":"PurchasingAreaLandOfficerSignature","label":"Area Land Dealing Officer (Purchasing Area)"}'::jsonb, true, 5),
        ('FORM_VII', 'form_vii.sign.purchasing_area_gm', 'RFCTLARR_AREA_VERIFICATION', '{"placeholder_key":"PurchasingAreaGeneralManagerSignature","label":"Area General Manager (Purchasing Area)"}'::jsonb, true, 6)
) AS t(template_code, sig_permission, workflow_state, placeholders, is_required, display_order)
WHERE NOT EXISTS (
    SELECT 1 FROM public.document_template_signature dts
    WHERE dts.template_code = t.template_code
      AND dts.sig_permission = t.sig_permission
      AND dts.workflow_state = t.workflow_state
);

-- 1.4 FORM_XVI: Ensure Manager & Agent signatures are in UNIT_VERIFICATION stage (not Preparation)
UPDATE public.document_template_signature
SET workflow_state = 'CBA_UNIT_VERIFICATION', updt_ts = CURRENT_TIMESTAMP, updt_by = 'migration_workflow_fix'
WHERE template_code = 'FORM_XVI'
  AND sig_permission IN ('form_xvi.sign.manager', 'form_xvi.sign.agent')
  AND workflow_state = 'CBA_PREPARATION';

UPDATE public.document_template_signature
SET workflow_state = 'DP_UNIT_VERIFICATION', updt_ts = CURRENT_TIMESTAMP, updt_by = 'migration_workflow_fix'
WHERE template_code = 'FORM_XVI'
  AND sig_permission IN ('form_xvi.sign.manager', 'form_xvi.sign.agent')
  AND workflow_state = 'DP_PREPARATION';

UPDATE public.document_template_signature
SET workflow_state = 'RFCTLARR_UNIT_VERIFICATION', updt_ts = CURRENT_TIMESTAMP, updt_by = 'migration_workflow_fix'
WHERE template_code = 'FORM_XVI'
  AND sig_permission IN ('form_xvi.sign.manager', 'form_xvi.sign.agent')
  AND workflow_state = 'RFCTLARR_PREPARATION';

-- 1.5 FORM_XXII: Align DP and RFCTLARR Area stage codes to canonical AREA_VERIFICATION
UPDATE public.document_template_signature
SET workflow_state = 'DP_AREA_VERIFICATION', updt_ts = CURRENT_TIMESTAMP, updt_by = 'migration_workflow_fix'
WHERE template_code = 'FORM_XXII'
  AND workflow_state = 'DP_AREA_REVIEW';

UPDATE public.document_template_signature
SET workflow_state = 'RFCTLARR_AREA_VERIFICATION', updt_ts = CURRENT_TIMESTAMP, updt_by = 'migration_workflow_fix'
WHERE template_code = 'FORM_XXII'
  AND workflow_state = 'RFCTLARR_AREA_REVIEW';

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 2: CANONICAL STATUTORY STAGING ACROSS REMAINING 27 TEMPLATES
-- ───────────────────────────────────────────────────────────────────────────

CREATE TEMP TABLE temp_stage_updates (
    template_code TEXT NOT NULL,
    sig_permission TEXT NOT NULL,
    target_workflow_state TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO temp_stage_updates (template_code, sig_permission, target_workflow_state) VALUES
  -- FORM_I
  ('FORM_I', 'form_i.sign.land_clerk', 'Drafting'),
  ('FORM_I', 'form_i.sign.surveyor', 'Drafting'),
  ('FORM_I', 'form_i.sign.colliery_manager', 'UnitSubmitted'),

  -- FORM_II
  ('FORM_II', 'form_ii.sign.land_clerk', 'Drafting'),
  ('FORM_II', 'form_ii.sign.surveyor', 'Drafting'),
  ('FORM_II', 'form_ii.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_II', 'form_ii.sign.project_agent', 'UnitSubmitted'),

  -- FORM_III
  ('FORM_III', 'form_iii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_III', 'form_iii.sign.area_gm', 'AreaVetting'),

  -- FORM_IV
  ('FORM_IV', 'form_iv.sign.surveyor', 'Drafting'),
  ('FORM_IV', 'form_iv.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_IV', 'form_iv.sign.area_land_officer', 'AreaVetting'),

  -- FORM_IV_POSSESSION
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.project_agent', 'UnitSubmitted'),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.area_land_officer', 'AreaVetting'),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.area_gm', 'AreaVetting'),

  -- FORM_V
  ('FORM_V', 'form_v.sign.land_clerk', 'Drafting'),
  ('FORM_V', 'form_v.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_V', 'form_v.sign.area_land_officer', 'AreaVetting'),

  -- FORM_VI
  ('FORM_VI', 'form_vi.sign.land_clerk', 'Drafting'),
  ('FORM_VI', 'form_vi.sign.surveyor', 'Drafting'),
  ('FORM_VI', 'form_vi.sign.colliery_manager', 'UnitSubmitted'),

  -- FORM_VIII
  ('FORM_VIII', 'form_viii.sign.land_clerk', 'Drafting'),
  ('FORM_VIII', 'form_viii.sign.surveyor', 'Drafting'),
  ('FORM_VIII', 'form_viii.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_VIII', 'form_viii.sign.project_agent', 'UnitSubmitted'),
  ('FORM_VIII', 'form_viii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_VIII', 'form_viii.sign.area_gm', 'AreaVetting'),

  -- FORM_IX
  ('FORM_IX', 'form_ix.sign.land_clerk', 'Drafting'),
  ('FORM_IX', 'form_ix.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_IX', 'form_ix.sign.project_agent', 'UnitSubmitted'),
  ('FORM_IX', 'form_ix.sign.area_land_officer', 'AreaVetting'),
  ('FORM_IX', 'form_ix.sign.area_gm', 'AreaVetting'),

  -- FORM_X
  ('FORM_X', 'form_x.sign.land_clerk', 'Drafting'),
  ('FORM_X', 'form_x.sign.surveyor', 'Drafting'),
  ('FORM_X', 'form_x.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_X', 'form_x.sign.project_agent', 'UnitSubmitted'),
  ('FORM_X', 'form_x.sign.area_land_officer', 'AreaVetting'),
  ('FORM_X', 'form_x.sign.area_personnel_manager', 'AreaVetting'),

  -- FORM_XI
  ('FORM_XI', 'form_xi.sign.surveyor', 'Drafting'),
  ('FORM_XI', 'form_xi.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XI', 'form_xi.sign.project_agent', 'UnitSubmitted'),
  ('FORM_XI', 'form_xi.sign.area_land_officer', 'AreaVetting'),

  -- FORM_XII
  ('FORM_XII', 'form_xii.sign.land_clerk', 'Drafting'),
  ('FORM_XII', 'form_xii.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XII', 'form_xii.sign.project_agent', 'UnitSubmitted'),
  ('FORM_XII', 'form_xii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_XII', 'form_xii.sign.area_personnel_manager', 'AreaVetting'),

  -- FORM_XIII
  ('FORM_XIII', 'form_xiii.sign.area_land_cell_member', 'AreaVetting'),
  ('FORM_XIII', 'form_xiii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_XIII', 'form_xiii.sign.area_gm', 'AreaVetting'),

  -- FORM_XIV
  ('FORM_XIV', 'form_xiv.sign.land_officer_hq', 'HqVetting'),
  ('FORM_XIV', 'form_xiv.sign.gm_lre_hq', 'HqVetting'),

  -- FORM_XV
  ('FORM_XV', 'form_xv.sign.surveyor', 'Drafting'),
  ('FORM_XV', 'form_xv.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XV', 'form_xv.sign.area_land_officer', 'AreaVetting'),

  -- FORM_XVA
  ('FORM_XVA', 'form_xva.sign.surveyor', 'Drafting'),
  ('FORM_XVA', 'form_xva.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XVA', 'form_xva.sign.area_land_officer', 'AreaVetting'),

  -- FORM_XVII
  ('FORM_XVII', 'form_xvii.sign.land_clerk', 'Drafting'),
  ('FORM_XVII', 'form_xvii.sign.surveyor', 'Drafting'),
  ('FORM_XVII', 'form_xvii.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XVII', 'form_xvii.sign.project_agent', 'UnitSubmitted'),
  ('FORM_XVII', 'form_xvii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_XVII', 'form_xvii.sign.area_personnel_manager', 'AreaVetting'),

  -- FORM_XVIII
  ('FORM_XVIII', 'form_xviii.sign.land_clerk', 'Drafting'),
  ('FORM_XVIII', 'form_xviii.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XVIII', 'form_xviii.sign.project_agent', 'UnitSubmitted'),
  ('FORM_XVIII', 'form_xviii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_XVIII', 'form_xviii.sign.area_personnel_manager', 'AreaVetting'),

  -- FORM_XIX
  ('FORM_XIX', 'form_xix.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_XIX', 'form_xix.sign.area_land_officer', 'AreaVetting'),

  -- FORM_XXI
  ('FORM_XXI', 'form_xxi.sign.area_land_officer', 'AreaVetting'),
  ('FORM_XXI', 'form_xxi.sign.area_gm', 'AreaVetting'),

  -- FORM_XXIII
  ('FORM_XXIII', 'form_xxiii.sign.area_land_officer', 'AreaVetting'),
  ('FORM_XXIII', 'form_xxiii.sign.area_gm', 'AreaVetting'),

  -- FORM_XXIV
  ('FORM_XXIV', 'form_xxiv.sign.area_gm', 'AreaVetting'),

  -- FORM_A
  ('FORM_A', 'form_a.sign.land_clerk', 'Drafting'),
  ('FORM_A', 'form_a.sign.surveyor', 'Drafting'),
  ('FORM_A', 'form_a.sign.colliery_manager', 'UnitSubmitted'),

  -- FORM_B
  ('FORM_B', 'form_b.sign.surveyor', 'Drafting'),
  ('FORM_B', 'form_b.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_B', 'form_b.sign.project_agent', 'UnitSubmitted'),

  -- FORM_C
  ('FORM_C', 'form_c.sign.unit_officer', 'UnitSubmitted'),
  ('FORM_C', 'form_c.sign.area_personnel_manager', 'AreaVetting'),

  -- FORM_D
  ('FORM_D', 'form_d.sign.surveyor', 'Drafting'),
  ('FORM_D', 'form_d.sign.colliery_manager', 'UnitSubmitted'),
  ('FORM_D', 'form_d.sign.project_agent', 'UnitSubmitted'),
  ('FORM_D', 'form_d.sign.area_land_officer', 'AreaVetting'),
  ('FORM_D', 'form_d.sign.area_finance_manager', 'AreaVetting'),

  -- ATTESTATION_FORM
  ('ATTESTATION_FORM', 'attestation_form.sign.area_land_officer', 'AreaVetting'),
  ('ATTESTATION_FORM', 'attestation_form.sign.area_gm', 'AreaVetting');

-- Apply canonical state updates to public.document_template_signature
UPDATE public.document_template_signature dts
SET 
    workflow_state = t.target_workflow_state,
    updt_ts = CURRENT_TIMESTAMP,
    updt_by = 'migration_workflow_fix'
FROM temp_stage_updates t
WHERE dts.template_code = t.template_code
  AND dts.sig_permission = t.sig_permission
  AND (dts.workflow_state IS NULL OR dts.workflow_state != t.target_workflow_state);

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 3: CONDITIONAL UPDATES FOR master.document_template_signature
-- ───────────────────────────────────────────────────────────────────────────
-- If master.document_template_signature exists (table or updatable view), mirror updates.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'master' AND table_name = 'document_template_signature'
    ) THEN
        UPDATE master.document_template_signature dts
        SET 
            workflow_state = t.target_workflow_state,
            updt_ts = CURRENT_TIMESTAMP,
            updt_by = 'migration_workflow_fix'
        FROM temp_stage_updates t
        WHERE dts.template_code = t.template_code
          AND dts.sig_permission = t.sig_permission
          AND (dts.workflow_state IS NULL OR dts.workflow_state != t.target_workflow_state);

        RAISE NOTICE 'Mirrored signature updates to master.document_template_signature.';
    END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 4: POST-MIGRATION VERIFICATION
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    v_total_slots INTEGER;
    v_null_slots INTEGER;
    v_misplaced_managers INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_total_slots FROM public.document_template_signature;
    SELECT COUNT(*) INTO v_null_slots FROM public.document_template_signature WHERE workflow_state IS NULL;
    
    -- Verify no Manager or Agent signatures remain in Drafting or Preparation states
    SELECT COUNT(*) INTO v_misplaced_managers
    FROM public.document_template_signature
    WHERE sig_permission LIKE '%.sign.%manager%' OR sig_permission LIKE '%.sign.%agent%'
      AND (workflow_state ILIKE '%drafting%' OR workflow_state ILIKE '%preparation%');

    RAISE NOTICE 'Migration Complete: Total Signature Slots = %, Remaining NULL slots = %', v_total_slots, v_null_slots;
    
    IF v_misplaced_managers > 0 THEN
        RAISE WARNING 'Integrity Warning: % Manager/Agent signatures still in Preparation states!', v_misplaced_managers;
    ELSE
        RAISE NOTICE 'Integrity Verified: 0 Manager or Agent signatures remain prematurely in Preparation states.';
    END IF;
END $$;

COMMIT;
