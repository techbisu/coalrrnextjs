import type { PrismaClient } from '@/lib/generated/prisma/client'

/**
 * Signature rules for the document templates, keyed by MODE-SCOPED PROCESS
 * PHASE codes (public.process_step_group, LAND_SCHEDULE process):
 *
 *   CBA:        CBA_PREPARATION → CBA_UNIT_VERIFICATION → CBA_CROSS_COLLIERY → CBA_AREA_VERIFICATION → …
 *   DP:         DP_PREPARATION → DP_AREA_REVIEW → DP_HQ_REVIEW → DP_CMD_APPROVAL
 *   RFCTLARR:   RFCTLARR_PREPARATION → RFCTLARR_AREA_REVIEW → RFCTLARR_HQ_REVIEW → RFCTLARR_CMD_APPROVAL
 *
 * See docs/docs_workflow_setup.md § Signature Rules. DP/RFCTLARR engines run
 * no unit-verification / cross-colliery GROUP, so the 12-step Form-VII
 * reconciliation roles (manager/agent/area/adjacent) are CBA-scoped — matches
 * the docs table. Consumers (workspace/sign routes) dedupe per permission with
 * phase affinity toward the entity's current phase.
 *
 * IMPORTANT: never reintroduce machine-state conventions here
 * (UnitSubmitted / UnitVerification / CROSS_COLLIERY / FormXXIIClearance /
 * AreaVetting) — M55_signature_rules_mode_phases.sql purged them from the DB.
 */
export async function seedDocumentTemplateSignature(db: PrismaClient) {
  console.log('🌱 Seeding document_template_signature (mode-wise phase codes: CBA/DP/RFCTLARR)...')

  const signatures = [
    // ════════════════════════════════════════════════════════════════════════════
    // FORM-VII — 12-STEP JOINT RECONCILIATION (CBA engine hosts the flow:
    // 6 purchasing during CBA_PREPARATION/CBA_UNIT_VERIFICATION, 6 adjacent in
    // CBA_CROSS_COLLIERY; stage-1 clerk+surveyor rows exist per mode for the
    // preparation phase of DP/RFCTLARR as well).
    // ════════════════════════════════════════════════════════════════════════════
    // Stage 1 per mode (preparation phase of each engine)
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_land_clerk', workflow_state: 'CBA_PREPARATION',
      placeholders: { placeholder_key: 'PurchasingLandClerkSignature', label: 'Land Clerk/Amin/Rev.Inspector (Purchasing Mine)' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_survey_officer', workflow_state: 'CBA_PREPARATION',
      placeholders: { placeholder_key: 'PurchasingSurveyOfficerSignature', label: 'Surveyor/Survey Officer (Purchasing Mine)' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_land_clerk', workflow_state: 'DP_PREPARATION',
      placeholders: { placeholder_key: 'PurchasingLandClerkSignature', label: 'Land Clerk/Amin/Rev.Inspector (Purchasing Mine)' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_survey_officer', workflow_state: 'DP_PREPARATION',
      placeholders: { placeholder_key: 'PurchasingSurveyOfficerSignature', label: 'Surveyor/Survey Officer (Purchasing Mine)' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_land_clerk', workflow_state: 'RFCTLARR_PREPARATION',
      placeholders: { placeholder_key: 'PurchasingLandClerkSignature', label: 'Land Clerk/Amin/Rev.Inspector (Purchasing Mine)' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_survey_officer', workflow_state: 'RFCTLARR_PREPARATION',
      placeholders: { placeholder_key: 'PurchasingSurveyOfficerSignature', label: 'Surveyor/Survey Officer (Purchasing Mine)' }, is_required: true, display_order: 2 },

    // Stage 2 (CBA unit verification — CBA engine only)
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_manager', workflow_state: 'CBA_UNIT_VERIFICATION',
      placeholders: { placeholder_key: 'PurchasingProjectManagerSignature', label: 'Colliery/Project Manager (Purchasing Mine)' }, is_required: true, display_order: 3 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_agent', workflow_state: 'CBA_UNIT_VERIFICATION',
      placeholders: { placeholder_key: 'PurchasingProjectAgentSignature', label: 'Colliery/Project Agent (Purchasing Mine)' }, is_required: true, display_order: 4 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_land_officer', workflow_state: 'CBA_UNIT_VERIFICATION',
      placeholders: { placeholder_key: 'PurchasingAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Purchasing Area)' }, is_required: true, display_order: 5 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_gm', workflow_state: 'CBA_UNIT_VERIFICATION',
      placeholders: { placeholder_key: 'PurchasingAreaGeneralManagerSignature', label: 'Area General Manager (Purchasing Area)' }, is_required: true, display_order: 6 },

    // Adjacent mine (CBA cross-colliery phase — CBA engine only)
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_land_clerk', workflow_state: 'CBA_CROSS_COLLIERY',
      placeholders: { placeholder_key: 'AdjacentLandClerkSignature', label: 'Land Clerk/Amin/Rev.Inspector (Adjacent Mine)' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_survey_officer', workflow_state: 'CBA_CROSS_COLLIERY',
      placeholders: { placeholder_key: 'AdjacentSurveyOfficerSignature', label: 'Surveyor/Survey Officer (Adjacent Mine)' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_project_manager', workflow_state: 'CBA_CROSS_COLLIERY',
      placeholders: { placeholder_key: 'AdjacentProjectManagerSignature', label: 'Colliery/Project Manager (Adjacent Mine)' }, is_required: true, display_order: 3 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_project_agent', workflow_state: 'CBA_CROSS_COLLIERY',
      placeholders: { placeholder_key: 'AdjacentProjectAgentSignature', label: 'Colliery/Project Agent (Adjacent Mine)' }, is_required: true, display_order: 4 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_area_land_officer', workflow_state: 'CBA_CROSS_COLLIERY',
      placeholders: { placeholder_key: 'AdjacentAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Adjacent Area)' }, is_required: true, display_order: 5 },
    { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_area_gm', workflow_state: 'CBA_CROSS_COLLIERY',
      placeholders: { placeholder_key: 'AdjacentAreaGeneralManagerSignature', label: 'Area General Manager (Adjacent Area)' }, is_required: true, display_order: 6 },

    // ════════════════════════════════════════════════════════════════════════════
    // FORM-XXII — AREA REVIEW / CLEARANCE per mode
    // ════════════════════════════════════════════════════════════════════════════
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_cell_member', workflow_state: 'CBA_AREA_VERIFICATION',
      placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_officer', workflow_state: 'CBA_AREA_VERIFICATION',
      placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_gm', workflow_state: 'CBA_AREA_VERIFICATION',
      placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_cell_member', workflow_state: 'DP_AREA_REVIEW',
      placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_officer', workflow_state: 'DP_AREA_REVIEW',
      placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_gm', workflow_state: 'DP_AREA_REVIEW',
      placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_cell_member', workflow_state: 'RFCTLARR_AREA_REVIEW',
      placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_officer', workflow_state: 'RFCTLARR_AREA_REVIEW',
      placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_gm', workflow_state: 'RFCTLARR_AREA_REVIEW',
      placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },

    // ════════════════════════════════════════════════════════════════════════════
    // FORM-XVI — FIVE-POINT CERTIFICATE (surveyor → manager → agent, sequential
    // inside each mode's PREPARATION phase)
    // ════════════════════════════════════════════════════════════════════════════
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.surveyor', workflow_state: 'CBA_PREPARATION',
      placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.manager', workflow_state: 'CBA_PREPARATION',
      placeholders: { placeholder_key: 'ManagerSignature', label: 'Manager' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.agent', workflow_state: 'CBA_PREPARATION',
      placeholders: { placeholder_key: 'ProjectOfficerSignature', label: 'Agent / Project Officer' }, is_required: true, display_order: 3 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.surveyor', workflow_state: 'DP_PREPARATION',
      placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.manager', workflow_state: 'DP_PREPARATION',
      placeholders: { placeholder_key: 'ManagerSignature', label: 'Manager' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.agent', workflow_state: 'DP_PREPARATION',
      placeholders: { placeholder_key: 'ProjectOfficerSignature', label: 'Agent / Project Officer' }, is_required: true, display_order: 3 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.surveyor', workflow_state: 'RFCTLARR_PREPARATION',
      placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor' }, is_required: true, display_order: 1 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.manager', workflow_state: 'RFCTLARR_PREPARATION',
      placeholders: { placeholder_key: 'ManagerSignature', label: 'Manager' }, is_required: true, display_order: 2 },
    { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.agent', workflow_state: 'RFCTLARR_PREPARATION',
      placeholders: { placeholder_key: 'ProjectOfficerSignature', label: 'Agent / Project Officer' }, is_required: true, display_order: 3 },
  ]

  for (const sig of signatures) {
    const existing = await (db as any).document_template_signature.findFirst({
      where: {
        template_code: sig.template_code,
        sig_permission: sig.sig_permission,
        workflow_state: sig.workflow_state,
      },
    })

    if (existing) {
      await (db as any).document_template_signature.update({
        where: { id: existing.id },
        data: {
          placeholders: sig.placeholders,
          is_required: sig.is_required,
          display_order: sig.display_order,
          updt_ts: new Date(),
        },
      })
    } else {
      await (db as any).document_template_signature.create({
        data: {
          ...sig,
          entry_ts: new Date(),
          updt_ts: new Date(),
        },
      })
    }
  }

  console.log(`✅ Seeded ${signatures.length} signature rules — mode-wise phase codes for FORM_VII (CBA 12-step + per-mode prep stage 1), FORM_XXII (3 modes), FORM_XVI (3 roles × 3 modes).`)
}
