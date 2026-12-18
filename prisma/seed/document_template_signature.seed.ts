import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

/**
 * Signature rules for statutory document templates, keyed by MODE-SCOPED PROCESS
 * PHASE codes (public.process_step_group, LAND_SCHEDULE process) and CANONICAL
 * WORKFLOW STATES (Drafting, UnitSubmitted, AreaVetting, HqVetting, BoardEscalation).
 *
 * Statutory Workflow Staging Hierarchy for Coal India / ECL:
 *   Stage 1 (Preparation / Drafting): Surveyor / Colliery Amin / Draftsman / Land Clerk
 *   Stage 2 (Unit Verification / Submitted): Colliery Manager, Project Agent / GM
 *   Stage 2.5 (Cross-Colliery Verification): Adjacent Colliery & Area officials (Form-VII)
 *   Stage 3 (Area Vetting): Staff Officer (Land / Mining), Area Finance Manager (AFM), Area General Manager (AGM)
 *   Stage 4 (HQ Scrutiny / Review): General Manager (Land & Revenue / Land Acquisition), Chief of Land, Committee
 *   Stage 5 (Board / CMD / Competent Authority Approval): Functional Directors, Director (Technical), CMD / Board
 *
 * CRITICAL STATUTORY CONSTRAINTS:
 * 1. ZERO Citizen, Nominee, or Landowner signature slots — all statutory document
 *    signatures are strictly restricted to verified ECL internal administrative & technical roles.
 * 2. Mode-scoped templates (Form-VII, Form-XVI, Form-XXII) define phase-specific signing slots.
 * 3. All remaining statutory templates configure canonical workflow state signing slots
 *    preventing premature execution before upstream stages complete.
 */
export interface DocumentTemplateSignatureSeed {
  template_code: string
  sig_permission: string
  workflow_state: string | null
  placeholders: { placeholder_key: string; label: string }
  is_required: boolean
  display_order: number
}

export const DOCUMENT_TEMPLATE_SIGNATURES: DocumentTemplateSignatureSeed[] = [
  // ════════════════════════════════════════════════════════════════════════════
  // FORM-VII — 12-STEP JOINT RECONCILIATION & DEMARCATION CERTIFICATE
  // Purchasing Mine: Stage 1 (Clerk, Surveyor) -> Stage 2 (Manager, Agent) -> Stage 3 (ALDO, AGM)
  // Adjacent Mine: Stage 2.5 (CBA_CROSS_COLLIERY)
  // ════════════════════════════════════════════════════════════════════════════
  // Stage 1: Preparation (Clerk, Surveyor per mode)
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

  // Stage 2: Unit Verification (Manager, Agent per mode)
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_manager', workflow_state: 'CBA_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingProjectManagerSignature', label: 'Colliery/Project Manager (Purchasing Mine)' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_agent', workflow_state: 'CBA_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingProjectAgentSignature', label: 'Colliery/Project Agent (Purchasing Mine)' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_manager', workflow_state: 'DP_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingProjectManagerSignature', label: 'Colliery/Project Manager (Purchasing Mine)' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_agent', workflow_state: 'DP_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingProjectAgentSignature', label: 'Colliery/Project Agent (Purchasing Mine)' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_manager', workflow_state: 'RFCTLARR_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingProjectManagerSignature', label: 'Colliery/Project Manager (Purchasing Mine)' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_project_agent', workflow_state: 'RFCTLARR_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingProjectAgentSignature', label: 'Colliery/Project Agent (Purchasing Mine)' }, is_required: true, display_order: 4 },

  // Stage 3: Area Vetting (Area Land Officer, AGM per mode)
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_land_officer', workflow_state: 'CBA_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Purchasing Area)' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_gm', workflow_state: 'CBA_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingAreaGeneralManagerSignature', label: 'Area General Manager (Purchasing Area)' }, is_required: true, display_order: 6 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_land_officer', workflow_state: 'DP_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Purchasing Area)' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_gm', workflow_state: 'DP_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingAreaGeneralManagerSignature', label: 'Area General Manager (Purchasing Area)' }, is_required: true, display_order: 6 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_land_officer', workflow_state: 'RFCTLARR_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Purchasing Area)' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.purchasing_area_gm', workflow_state: 'RFCTLARR_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'PurchasingAreaGeneralManagerSignature', label: 'Area General Manager (Purchasing Area)' }, is_required: true, display_order: 6 },

  // Adjacent Mine: Stage 2.5 Cross-Colliery Verification (all modes apply CBA_CROSS_COLLIERY)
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
  // DP mode: Cross-Colliery Verification adjacent signatures
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_land_clerk', workflow_state: 'DP_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentLandClerkSignature', label: 'Land Clerk/Amin/Rev.Inspector (Adjacent Mine)' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_survey_officer', workflow_state: 'DP_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentSurveyOfficerSignature', label: 'Surveyor/Survey Officer (Adjacent Mine)' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_project_manager', workflow_state: 'DP_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentProjectManagerSignature', label: 'Colliery/Project Manager (Adjacent Mine)' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_project_agent', workflow_state: 'DP_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentProjectAgentSignature', label: 'Colliery/Project Agent (Adjacent Mine)' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_area_land_officer', workflow_state: 'DP_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Adjacent Area)' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_area_gm', workflow_state: 'DP_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentAreaGeneralManagerSignature', label: 'Area General Manager (Adjacent Area)' }, is_required: true, display_order: 6 },
  // RFCTLARR mode: Cross-Colliery Verification adjacent signatures
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_land_clerk', workflow_state: 'RFCTLARR_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentLandClerkSignature', label: 'Land Clerk/Amin/Rev.Inspector (Adjacent Mine)' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_survey_officer', workflow_state: 'RFCTLARR_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentSurveyOfficerSignature', label: 'Surveyor/Survey Officer (Adjacent Mine)' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_project_manager', workflow_state: 'RFCTLARR_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentProjectManagerSignature', label: 'Colliery/Project Manager (Adjacent Mine)' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_project_agent', workflow_state: 'RFCTLARR_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentProjectAgentSignature', label: 'Colliery/Project Agent (Adjacent Mine)' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_area_land_officer', workflow_state: 'RFCTLARR_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentAreaLandOfficerSignature', label: 'Area Land Dealing Officer (Adjacent Area)' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_VII', sig_permission: 'form_vii.sign.adjacent_area_gm', workflow_state: 'RFCTLARR_CROSS_COLLIERY',
    placeholders: { placeholder_key: 'AdjacentAreaGeneralManagerSignature', label: 'Area General Manager (Adjacent Area)' }, is_required: true, display_order: 6 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM-XVI — FIVE-POINT LAND CERTIFICATE
  // Stage 1 (Surveyor in Drafting) -> Stage 2 (Manager & Agent in Unit Verification)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.surveyor', workflow_state: 'CBA_PREPARATION',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.manager', workflow_state: 'CBA_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.agent', workflow_state: 'CBA_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'ProjectOfficerSignature', label: 'Agent / Project Officer' }, is_required: true, display_order: 3 },

  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.surveyor', workflow_state: 'DP_PREPARATION',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.manager', workflow_state: 'DP_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.agent', workflow_state: 'DP_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'ProjectOfficerSignature', label: 'Agent / Project Officer' }, is_required: true, display_order: 3 },

  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.surveyor', workflow_state: 'RFCTLARR_PREPARATION',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.manager', workflow_state: 'RFCTLARR_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XVI', sig_permission: 'form_xvi.sign.agent', workflow_state: 'RFCTLARR_UNIT_VERIFICATION',
    placeholders: { placeholder_key: 'ProjectOfficerSignature', label: 'Agent / Project Officer' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM-XXII — AREA LAND CELL CLEARANCE CERTIFICATE
  // Stage 3: Area Vetting / Verification (Area Land Cell, ALDO, AGM)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_cell_member', workflow_state: 'CBA_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_officer', workflow_state: 'CBA_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_gm', workflow_state: 'CBA_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },

  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_cell_member', workflow_state: 'DP_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_officer', workflow_state: 'DP_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_gm', workflow_state: 'DP_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },

  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_cell_member', workflow_state: 'RFCTLARR_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_land_officer', workflow_state: 'RFCTLARR_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XXII', sig_permission: 'form_xxii.sign.area_gm', workflow_state: 'RFCTLARR_AREA_VERIFICATION',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_I — LAND SCHEDULE PARTICULARS (Stage 1 Drafting -> Stage 2 UnitSubmitted)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_I', sig_permission: 'form_i.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Amin/Rev. Inspector' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_I', sig_permission: 'form_i.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor/Survey Officer' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_I', sig_permission: 'form_i.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery/Project Manager' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_II — TENANCY LAND ASSESSMENT REPORT (Stage 1 Drafting -> Stage 2 UnitSubmitted)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_II', sig_permission: 'form_ii.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Amin/Rev. Inspector' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_II', sig_permission: 'form_ii.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Surveyor/Survey Officer' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_II', sig_permission: 'form_ii.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery/Project Manager' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_II', sig_permission: 'form_ii.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Colliery/Project Agent' }, is_required: true, display_order: 4 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_III — GOVERNMENT & PATTA LAND VERIFICATION (Stage 3 AreaVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_III', sig_permission: 'form_iii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_III', sig_permission: 'form_iii.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 2 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_IV — FOREST LAND CLEARANCE PARTICULARS (Stage 1 -> Stage 2 -> Stage 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_IV', sig_permission: 'form_iv.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_IV', sig_permission: 'form_iv.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_IV', sig_permission: 'form_iv.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_IV_POSSESSION — HANDING CUM TAKING PHYSICAL POSSESSION CERTIFICATE
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_IV_POSSESSION', sig_permission: 'form_iv_possession.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_IV_POSSESSION', sig_permission: 'form_iv_possession.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_IV_POSSESSION', sig_permission: 'form_iv_possession.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_IV_POSSESSION', sig_permission: 'form_iv_possession.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 4 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_V — STATUTORY NOMINEE EMPLOYMENT APPLICATION (ECL INTERNAL SIGNATURES ONLY)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_V', sig_permission: 'form_v.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Dealing Assistant' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_V', sig_permission: 'form_v.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_V', sig_permission: 'form_v.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_VI — PRE-NOTIFICATION LAND SCHEDULE VERIFICATION
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_VI', sig_permission: 'form_vi.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Amin' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_VI', sig_permission: 'form_vi.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_VI', sig_permission: 'form_vi.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_VIII — R&R EMPLOYMENT ELIGIBILITY ASSESSMENT (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_VIII', sig_permission: 'form_viii.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Dealing Assistant' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_VIII', sig_permission: 'form_viii.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_VIII', sig_permission: 'form_viii.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_VIII', sig_permission: 'form_viii.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_VIII', sig_permission: 'form_viii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_VIII', sig_permission: 'form_viii.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 6 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_IX — STRUCTURAL & TREE ASSET VALUATION REGISTER (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_IX', sig_permission: 'form_ix.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Dealing Assistant' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_IX', sig_permission: 'form_ix.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_IX', sig_permission: 'form_ix.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_IX', sig_permission: 'form_ix.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_IX', sig_permission: 'form_ix.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 5 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_X — PRIOR EMPLOYMENTS & QUOTA CERTIFICATE (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.land_clerk', workflow_state: WORKFLOW_STAGE.DRAFTING,
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Dealing Assistant' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.surveyor', workflow_state: WORKFLOW_STAGE.DRAFTING,
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.colliery_manager', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.project_agent', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.area_land_officer', workflow_state: WORKFLOW_STAGE.AREA_VETTING,
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.area_personnel_manager', workflow_state: WORKFLOW_STAGE.AREA_VETTING,
    placeholders: { placeholder_key: 'AreaPersonnelManagerSignature', label: 'Area Personnel Manager' }, is_required: true, display_order: 6 },
  { template_code: 'FORM_X', sig_permission: 'form_x.sign.am_pcde', workflow_state: WORKFLOW_STAGE.AREA_VETTING,
    placeholders: { placeholder_key: 'AMPCDESignature', label: 'AM (PCDE)' }, is_required: true, display_order: 7 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XI — PRELIMINARY LAND COMPENSATION AWARD STATEMENT (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XI', sig_permission: 'form_xi.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor / Land Clerk' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XI', sig_permission: 'form_xi.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XI', sig_permission: 'form_xi.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_XI', sig_permission: 'form_xi.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 4 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XII — PUBLIC NOTICE FOR AWARD DISBURSEMENT (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XII', sig_permission: 'form_xii.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Amin/Rev. Inspector' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XII', sig_permission: 'form_xii.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XII', sig_permission: 'form_xii.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_XII', sig_permission: 'form_xii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_XII', sig_permission: 'form_xii.sign.area_personnel_manager', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaPersonnelManagerSignature', label: 'Area Personnel Manager' }, is_required: true, display_order: 5 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XIII — POSSESSION TAKING & HANDOVER CERTIFICATE (Stage 3 AreaVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XIII', sig_permission: 'form_xiii.sign.area_land_cell_member', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandCellMemberSignature', label: 'Area Land Cell Member' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XIII', sig_permission: 'form_xiii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XIII', sig_permission: 'form_xiii.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XIV — REVENUE MUTATION & RECORD CORRECTION REPORT (Stage 4 HqVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XIV', sig_permission: 'form_xiv.sign.land_officer_hq', workflow_state: 'HQ_VETTING',
    placeholders: { placeholder_key: 'HqLandOfficerSignature', label: 'Land Officer (L&RE HQ)' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XIV', sig_permission: 'form_xiv.sign.gm_lre_hq', workflow_state: 'HQ_VETTING',
    placeholders: { placeholder_key: 'HqGmLreSignature', label: 'GM (L&RE HQ)' }, is_required: true, display_order: 2 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XV — NON-ENCUMBRANCE & LEGAL TITLE CERTIFICATE (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XV', sig_permission: 'form_xv.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XV', sig_permission: 'form_xv.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XV', sig_permission: 'form_xv.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XVA — COURT DISPUTE & INJUNCTION STATUS REPORT (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XVA', sig_permission: 'form_xva.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XVA', sig_permission: 'form_xva.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XVA', sig_permission: 'form_xva.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XVII — MINE SAFETY & DGMS WORKING DISTANCE CLEARANCE (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XVII', sig_permission: 'form_xvii.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Amin' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XVII', sig_permission: 'form_xvii.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XVII', sig_permission: 'form_xvii.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_XVII', sig_permission: 'form_xvii.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_XVII', sig_permission: 'form_xvii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 5 },
  { template_code: 'FORM_XVII', sig_permission: 'form_xvii.sign.area_personnel_manager', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaPersonnelManagerSignature', label: 'Area Personnel Manager' }, is_required: true, display_order: 6 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XVIII — ENVIRONMENTAL & FOREST CLEARANCE VERIFICATION (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XVIII', sig_permission: 'form_xviii.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Amin' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XVIII', sig_permission: 'form_xviii.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_XVIII', sig_permission: 'form_xviii.sign.project_agent', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_XVIII', sig_permission: 'form_xviii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_XVIII', sig_permission: 'form_xviii.sign.area_personnel_manager', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaPersonnelManagerSignature', label: 'Area Personnel Manager' }, is_required: true, display_order: 5 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XIX — R&R SITE IDENTIFICATION & MASTER PLAN (Stage 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XIX', sig_permission: 'form_xix.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XIX', sig_permission: 'form_xix.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 2 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XXI — BOARD APPROVAL MEMORANDUM & SANCTION NOTE (Stage 3 AreaVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XXI', sig_permission: 'form_xxi.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XXI', sig_permission: 'form_xxi.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 2 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XXIII — FINANCE CONCURRENCE & FUND ALLOCATION NOTE (Stage 3 AreaVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XXIII', sig_permission: 'form_xxiii.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_XXIII', sig_permission: 'form_xxiii.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 2 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_XXIV — FINAL VESTING & NOTIFICATION DECLARATION (Stage 3 AreaVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_XXIV', sig_permission: 'form_xxiv.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 1 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_A — STATUTORY LANDOWNER EMPLOYMENT NOMINATION DEED (Stage 1 -> 2)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_A', sig_permission: 'form_a.sign.land_clerk', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Dealing Assistant' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_A', sig_permission: 'form_a.sign.surveyor', workflow_state: 'DRAFTING',
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_A', sig_permission: 'form_a.sign.colliery_manager', workflow_state: 'UNIT_SUBMITTED',
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 3 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_B — CERTIFICATE OF POSSESSION OF LAND (Stage 1 -> 2)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_B', sig_permission: 'form_b.sign.land_clerk', workflow_state: WORKFLOW_STAGE.DRAFTING,
    placeholders: { placeholder_key: 'LandClerkSignature', label: 'Land Clerk/Dealing Assistant' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_B', sig_permission: 'form_b.sign.surveyor', workflow_state: WORKFLOW_STAGE.DRAFTING,
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_B', sig_permission: 'form_b.sign.colliery_manager', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_B', sig_permission: 'form_b.sign.project_agent', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 4 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_C — CERTIFICATE OF RELATIONSHIP VERIFICATION (Stage 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_C', sig_permission: 'form_c.sign.unit_officer', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'UnitPersonnelOfficerSignature', label: 'Unit / Mine Personnel Officer' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_C', sig_permission: 'form_c.sign.area_personnel_manager', workflow_state: WORKFLOW_STAGE.AREA_VETTING,
    placeholders: { placeholder_key: 'AreaPersonnelManagerSignature', label: 'Area Personnel Manager' }, is_required: true, display_order: 2 },

  // ════════════════════════════════════════════════════════════════════════════
  // FORM_D — COMPENSATION DISBURSEMENT REGISTER (Stage 1 -> 2 -> 3)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'FORM_D', sig_permission: 'form_d.sign.surveyor', workflow_state: WORKFLOW_STAGE.DRAFTING,
    placeholders: { placeholder_key: 'SurveyorSignature', label: 'Unit Surveyor / RI / Amin' }, is_required: true, display_order: 1 },
  { template_code: 'FORM_D', sig_permission: 'form_d.sign.colliery_manager', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'ManagerSignature', label: 'Colliery Manager' }, is_required: true, display_order: 2 },
  { template_code: 'FORM_D', sig_permission: 'form_d.sign.project_agent', workflow_state: WORKFLOW_STAGE.UNIT_SUBMITTED,
    placeholders: { placeholder_key: 'AgentSignature', label: 'Project Agent' }, is_required: true, display_order: 3 },
  { template_code: 'FORM_D', sig_permission: 'form_d.sign.area_land_officer', workflow_state: WORKFLOW_STAGE.AREA_VETTING,
    placeholders: { placeholder_key: 'AreaLandOfficerSignature', label: 'Area Land Dealing Officer' }, is_required: true, display_order: 4 },
  { template_code: 'FORM_D', sig_permission: 'form_d.sign.area_finance_manager', workflow_state: WORKFLOW_STAGE.AREA_VETTING,
    placeholders: { placeholder_key: 'AreaFinanceManagerSignature', label: 'Area Finance Manager' }, is_required: true, display_order: 5 },

  // ════════════════════════════════════════════════════════════════════════════
  // ATTESTATION_FORM — STATUTORY ATTESTATION & VERIFICATION FORM (Stage 3 AreaVetting)
  // ════════════════════════════════════════════════════════════════════════════
  { template_code: 'ATTESTATION_FORM', sig_permission: 'attestation_form.sign.area_land_officer', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaLandPersonnelOfficerSignature', label: 'Area Land / Personnel Officer' }, is_required: true, display_order: 1 },
  { template_code: 'ATTESTATION_FORM', sig_permission: 'attestation_form.sign.area_gm', workflow_state: 'AREA_VETTING',
    placeholders: { placeholder_key: 'AreaGeneralManagerSignature', label: 'Area General Manager' }, is_required: true, display_order: 2 },
]

export async function seedDocumentTemplateSignature(db: PrismaClient) {
  console.log('🌱 Seeding document_template_signature (statutory stage-phased signature slots across all 30 templates)...')

  for (const sig of DOCUMENT_TEMPLATE_SIGNATURES) {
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
          id: randomUUID(),
          ...sig,
          entry_ts: new Date(),
          updt_ts: new Date(),
          entry_by: 'system',
        },
      })
    }
  }

  console.log(`✅ Seeded ${DOCUMENT_TEMPLATE_SIGNATURES.length} signature rules across all 30 document templates (strictly ECL internal roles, statutory stage-phased).`)
}
