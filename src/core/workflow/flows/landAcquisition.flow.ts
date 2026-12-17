/**
 * src/core/workflow/flows/landAcquisition.flow.ts
 *
 * Canonical Land Acquisition Proposal State Machines (Module 2).
 * Aligned with PostgreSQL physical database migrations (M32, M41, M58, M59, M60),
 * WORKFLOW_STATES SSoT, and docs/usermanual/M2_land_acquisition_proposal_workflow.md.
 *
 * Regimes:
 * 1. LAND_SCHEDULE_CBA: Coal Bearing Areas (A&D) Act 1957 (22 states)
 * 2. LAND_SCHEDULE_DP: Direct Purchase / Negotiated Private Treaty (18 states)
 * 3. LAND_SCHEDULE_RFCTLARR: RFCTLARR Act 2013 Gazette Route (16 states)
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

// Re-export state constants for backward compatibility and clean typed usage
export const LA_CBA_STATES = WORKFLOW_STAGE
export const LA_DP_STATES = WORKFLOW_STAGE
export const LA_RFCTLARR_STATES = WORKFLOW_STAGE

export type LaCbaState = (typeof LA_CBA_STATES)[keyof typeof LA_CBA_STATES]
export type LaDpState = (typeof LA_DP_STATES)[keyof typeof LA_DP_STATES]
export type LaRfctlarrState = (typeof LA_RFCTLARR_STATES)[keyof typeof LA_RFCTLARR_STATES]

export const BOARD_ESCALATION_THRESHOLDS = {
  MIN_AREA_HA: 100,
  MIN_BUDGET_INR: 500_000_000,
} as const

// ============================================================================
// 1. CBA Act 1957 Machine (22 states)
// ============================================================================

export const landAcquisitionCbaFlow: FlowDefinition = {
  flowCode: 'LAND_SCHEDULE_CBA',
  moduleCode: MODULE_CODES.LAND_SCHEDULE_CBA,
  metadata: { autoAdvanceOnChecklist: true },
  initialState: LA_CBA_STATES.DRAFTING,
  states: {
    [LA_CBA_STATES.DRAFTING]: {
      code: LA_CBA_STATES.DRAFTING,
      label: 'Drafting',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [LA_CBA_STATES.UNIT_SUBMITTED]: {
      code: LA_CBA_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION]: {
      code: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      label: 'Cross-Colliery Verification',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [LA_CBA_STATES.AREA_VETTING]: {
      code: LA_CBA_STATES.AREA_VETTING,
      label: 'Area Vetting',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_CBA_STATES.HQ_VETTING]: {
      code: LA_CBA_STATES.HQ_VETTING,
      label: 'HQ Vetting',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_CBA_STATES.DIRECTOR_CONSENT_PENDING]: {
      code: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      label: 'Director Consent (File Out)',
      assignedRole: ROLE_NAMES.LAND_OFFICER_LRE,
      sealRequired: true,
    },
    [LA_CBA_STATES.CMD_SANCTION_PENDING]: {
      code: LA_CBA_STATES.CMD_SANCTION_PENDING,
      label: 'CMD Sanction (File Out)',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_CBA_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Approval',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_CBA_STATES.BOARD_ESCALATION]: {
      code: LA_CBA_STATES.BOARD_ESCALATION,
      label: 'Board Escalation',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_CBA_STATES.GAZETTE_S4_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S4_PENDING,
      label: 'Gazette S-4 Pending',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_CBA_STATES.GAZETTE_S4_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      label: 'Gazette S-4 Published',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_CBA_STATES.SEC7_PREPARATION]: {
      code: LA_CBA_STATES.SEC7_PREPARATION,
      label: 'Section 7 Preparation',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [LA_CBA_STATES.GAZETTE_S7_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S7_PENDING,
      label: 'Gazette S-7 Pending',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_CBA_STATES.GAZETTE_S7_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      label: 'Gazette S-7 Published',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_CBA_STATES.CENSUS_IN_PROGRESS]: {
      code: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      label: 'Census In Progress',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_CBA_STATES.GAZETTE_S9_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S9_PENDING,
      label: 'Gazette S-9 Pending',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_CBA_STATES.GAZETTE_S9_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      label: 'Gazette S-9 Published',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
      isAcquisitionNotified: true,
    },
    [LA_CBA_STATES.GAZETTE_S11_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S11_PENDING,
      label: 'Gazette S-11 Pending',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_CBA_STATES.GAZETTE_S11_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      label: 'Gazette S-11 Published',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_CBA_STATES.MUTATION_PENDING]: {
      code: LA_CBA_STATES.MUTATION_PENDING,
      label: 'Mutation Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_CBA_STATES.PUBLISHED]: {
      code: LA_CBA_STATES.PUBLISHED,
      label: 'Published (Terminal)',
      assignedRole: ROLE_NAMES.SUPER_ADMINISTRATOR,
      isTerminal: true,
    },
    [LA_CBA_STATES.REJECTED]: {
      code: LA_CBA_STATES.REJECTED,
      label: 'Rejected (Terminal)',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Initial Unit Chain
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.DRAFTING,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'draftingRequirementsCleared', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'checklistComplete'],
      metadata: { label: 'Submit to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Internal Unit Handoff (Colliery Desk Review)', variant: 'secondary' },
    },
    {
      action: 'PEER_FORWARD',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Peer Review (Colliery Unit)', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.DRAFTING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 2. Area Vetting & Cross-Colliery Verification Chain
    {
      action: 'PEER_FORWARD',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_LAND_CELL_MEMBER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Peer Review (Area Office)', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['hasAdjacentCollieries'],
      metadata: { label: 'Dispatch for Cross-Colliery Verification', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Concurrence Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REQUEST_REVIEW',
      from: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Advisory Review / Return to Area Vetting', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Boundary Overlap Flagged / Return to Area Office', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit for Discrepancy Rectification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.HQ_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'formViiCleared'],
      metadata: { label: 'Forward to HQ Vetting', variant: 'primary' },
    },
    {
      action: 'ESCALATE',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.BOARD_ESCALATION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Escalate to Board (Limit Breached)', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Proposal at Area Level', variant: 'danger' },
    },
    {
      action: 'RESOLVE',
      from: LA_CBA_STATES.BOARD_ESCALATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'BOARD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Board Approval Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_CBA_STATES.BOARD_ESCALATION,
      to: LA_CBA_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Board Rejection', variant: 'danger' },
    },

    // 3. HQ Vetting, Consents & Apex Sanction (recorded via HQ L&RE per DEC-56)
    {
      action: 'RETURN',
      from: LA_CBA_STATES.HQ_VETTING,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Area Office for Clarification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.HQ_VETTING,
      to: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Physical File to Directors', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_CBA_STATES.HQ_VETTING,
      to: LA_CBA_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject at HQ Level', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_CBA_STATES.HQ_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Directors Query / Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_CBA_STATES.CMD_SANCTION_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Forward Consented File to CMD', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.CMD_SANCTION_PENDING,
      to: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'CMD Query / Return to Directors', variant: 'warning' },
    },
    {
      action: 'SANCTION',
      from: LA_CBA_STATES.CMD_SANCTION_PENDING,
      to: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['dossierSealed', 'milestoneRecorded', 'documentsSigned'],
      requiredMilestone: 'CMD_SANCTION',
      requiredSignatures: [
        { templateCode: DOCUMENT_TEMPLATES.FORM_XXI, stage: LA_CBA_STATES.AREA_VETTING },
      ],
      autoProgressable: true,
      metadata: { label: 'Record CMD Sanction (Administrative Approval)', variant: 'primary' },
    },

    // 4. CBA Statutory Gazette Staircase
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      to: LA_CBA_STATES.GAZETTE_S4_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Dispatch Section 4 Notification via EDX', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S4_PENDING,
      to: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Recall Section 4 EDX Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S4',
      from: LA_CBA_STATES.GAZETTE_S4_PENDING,
      to: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_4_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 4 Gazette Publication', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      to: LA_CBA_STATES.SEC7_PREPARATION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated'],
      metadata: { label: 'Initiate Section 7 Data Preparation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.SEC7_PREPARATION,
      to: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for Further Section 4 Inquiry', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.SEC7_PREPARATION,
      to: LA_CBA_STATES.GAZETTE_S7_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated'],
      metadata: { label: 'Dispatch Section 7 Notification via EDX', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S7_PENDING,
      to: LA_CBA_STATES.SEC7_PREPARATION,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Recall Section 7 Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S7',
      from: LA_CBA_STATES.GAZETTE_S7_PENDING,
      to: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_7_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 7 Gazette Publication', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      to: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Commence Socio-Economic Census & Survey', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      to: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Section 7 (Census Defect)', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      to: LA_CBA_STATES.GAZETTE_S9_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Complete Census & Dispatch Section 9', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S9_PENDING,
      to: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Recall Section 9 Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S9',
      from: LA_CBA_STATES.GAZETTE_S9_PENDING,
      to: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_9_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 9 Declaration (Vesting)', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      to: LA_CBA_STATES.GAZETTE_S11_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Dispatch Section 11 Notification via EDX', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S11_PENDING,
      to: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Recall Section 11 Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S11',
      from: LA_CBA_STATES.GAZETTE_S11_PENDING,
      to: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_11_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 11 Gazette (Vesting Order)', variant: 'primary' },
    },
    {
      action: 'APPLY_MUTATION',
      from: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      to: LA_CBA_STATES.MUTATION_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Apply for Revenue Land Mutation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.MUTATION_PENDING,
      to: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return Mutation Application', variant: 'warning' },
    },
    {
      action: 'PUBLISH',
      from: LA_CBA_STATES.MUTATION_PENDING,
      to: LA_CBA_STATES.PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'MUTATION_COMPLETED',
      metadata: { label: 'Complete Mutation & Finalize Vesting', variant: 'secondary' },
    },

    // 5. Self-loop Review & Delegation Transitions (Directives 1 & 4)
    // FIX (F-15): Only generate REQUEST_REVIEW edges for CBA-relevant states,
    // not all 120+ WORKFLOW_STAGE entries (LA_CBA_STATES === WORKFLOW_STAGE).
    ...['DRAFTING', 'UNIT_SUBMITTED', 'CROSS_COLLIERY_VERIFICATION', 'AREA_VETTING', 'HQ_VETTING', 'DIRECTOR_CONSENT_PENDING', 'CMD_SANCTION_PENDING', 'ADMINISTRATIVE_APPROVAL', 'BOARD_ESCALATION', 'GAZETTE_S4_PENDING', 'GAZETTE_S4_PUBLISHED', 'SEC7_PREPARATION', 'GAZETTE_S7_PENDING', 'GAZETTE_S7_PUBLISHED', 'CENSUS_IN_PROGRESS', 'GAZETTE_S9_PENDING', 'GAZETTE_S9_PUBLISHED', 'GAZETTE_S11_PENDING', 'GAZETTE_S11_PUBLISHED', 'MUTATION_PENDING']
      .map((st) => ({
        action: 'REQUEST_REVIEW',
        from: LA_CBA_STATES[st as keyof typeof LA_CBA_STATES],
        to: LA_CBA_STATES[st as keyof typeof LA_CBA_STATES],
        metadata: { label: 'Request Review / Delegate Desk', variant: 'secondary' as const },
      })),
  ],
}

// ============================================================================
// 2. Direct Purchase (DP) Machine (18 states)
// ============================================================================

export const landAcquisitionDPFlow: FlowDefinition = {
  flowCode: 'LAND_SCHEDULE_DP',
  moduleCode: MODULE_CODES.LAND_SCHEDULE_DP,
  metadata: { autoAdvanceOnChecklist: true },
  initialState: LA_DP_STATES.DRAFTING,
  states: {
    [LA_DP_STATES.DRAFTING]: {
      code: LA_DP_STATES.DRAFTING,
      label: 'Drafting',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [LA_DP_STATES.UNIT_SUBMITTED]: {
      code: LA_DP_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [LA_DP_STATES.CROSS_COLLIERY_VERIFICATION]: {
      code: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      label: 'Cross-Colliery Verification',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [LA_DP_STATES.AREA_VETTING]: {
      code: LA_DP_STATES.AREA_VETTING,
      label: 'Area Vetting',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.HQ_VETTING]: {
      code: LA_DP_STATES.HQ_VETTING,
      label: 'HQ Vetting',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_DP_STATES.DIRECTOR_CONSENT_PENDING]: {
      code: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      label: 'Director Consent (File Out)',
      assignedRole: ROLE_NAMES.LAND_OFFICER_LRE,
      sealRequired: true,
    },
    [LA_DP_STATES.CMD_SANCTION_PENDING]: {
      code: LA_DP_STATES.CMD_SANCTION_PENDING,
      label: 'CMD Sanction (File Out)',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_DP_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Approval',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_DP_STATES.BOARD_ESCALATION]: {
      code: LA_DP_STATES.BOARD_ESCALATION,
      label: 'Board Escalation',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_DP_STATES.DOCKET_ISSUED]: {
      code: LA_DP_STATES.DOCKET_ISSUED,
      label: 'Docket Issued',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.NEGOTIATION_IN_PROGRESS]: {
      code: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      label: 'Negotiation In Progress',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.RATE_FINALIZED]: {
      code: LA_DP_STATES.RATE_FINALIZED,
      label: 'Rate Finalized',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.DEED_EXECUTION_PENDING]: {
      code: LA_DP_STATES.DEED_EXECUTION_PENDING,
      label: 'Deed Execution Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.DEED_EXECUTED]: {
      code: LA_DP_STATES.DEED_EXECUTED,
      label: 'Deed Executed',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
      isAcquisitionNotified: true,
    },
    [LA_DP_STATES.COMPENSATION_PENDING]: {
      code: LA_DP_STATES.COMPENSATION_PENDING,
      label: 'Compensation Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.MUTATION_PENDING]: {
      code: LA_DP_STATES.MUTATION_PENDING,
      label: 'Mutation Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_DP_STATES.PUBLISHED]: {
      code: LA_DP_STATES.PUBLISHED,
      label: 'Published (Terminal)',
      assignedRole: ROLE_NAMES.SUPER_ADMINISTRATOR,
      isTerminal: true,
    },
    [LA_DP_STATES.REJECTED]: {
      code: LA_DP_STATES.REJECTED,
      label: 'Rejected (Terminal)',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Initial Unit Chain
    {
      action: 'FORWARD',
      from: LA_DP_STATES.DRAFTING,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: [ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'draftingRequirementsCleared', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Title Search & Survey', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'checklistComplete'],
      metadata: { label: 'Submit to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Internal Unit Handoff (Colliery Desk Review)', variant: 'secondary' },
    },
    {
      action: 'PEER_FORWARD',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Peer Review (Colliery Unit)', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.DRAFTING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 2. Area Vetting & Cross-Colliery Verification Chain
    {
      action: 'PEER_FORWARD',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_FINANCE_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR, ROLE_NAMES.AREA_LAND_CELL_MEMBER],
      metadata: { label: 'Peer Review (Area Office)', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['hasAdjacentCollieries'],
      metadata: { label: 'Dispatch for Cross-Colliery Verification', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Concurrence Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REQUEST_REVIEW',
      from: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Advisory Review / Return to Area Vetting', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Boundary Overlap Flagged / Return to Area Office', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit for Discrepancy Rectification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.HQ_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'formViiCleared'],
      metadata: { label: 'Forward to HQ Vetting', variant: 'primary' },
    },
    {
      action: 'ESCALATE',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.BOARD_ESCALATION,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Escalate to Board (Limit Breached)', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Proposal at Area Level', variant: 'danger' },
    },
    {
      action: 'RESOLVE',
      from: LA_DP_STATES.BOARD_ESCALATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'BOARD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Board Approval Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.BOARD_ESCALATION,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Board Rejection', variant: 'danger' },
    },

    // 3. HQ Vetting, Consents & Apex Sanction
    {
      action: 'RETURN',
      from: LA_DP_STATES.HQ_VETTING,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.GM_LRE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Area Office for Clarification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.HQ_VETTING,
      to: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Physical File to Directors', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.HQ_VETTING,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject at HQ Level', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_DP_STATES.HQ_VETTING,
      requiredRoles: [ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Directors Query / Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_DP_STATES.CMD_SANCTION_PENDING,
      requiredRoles: [ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Forward Consented File to CMD', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.CMD_SANCTION_PENDING,
      to: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'CMD Query / Return to Directors', variant: 'warning' },
    },
    {
      action: 'SANCTION',
      from: LA_DP_STATES.CMD_SANCTION_PENDING,
      to: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['dossierSealed', 'milestoneRecorded', 'documentsSigned'],
      requiredMilestone: 'CMD_SANCTION',
      requiredSignatures: [
        { templateCode: DOCUMENT_TEMPLATES.FORM_XXI, stage: LA_DP_STATES.AREA_VETTING },
      ],
      autoProgressable: true,
      metadata: { label: 'Record CMD Sanction (Administrative Approval)', variant: 'primary' },
    },

    // 4. Direct Purchase Pipeline (Docket -> Negotiation -> Rate -> Deed Execution -> Compensation -> Mutation -> Published)
    {
      action: 'ISSUE_DOCKET',
      from: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      to: LA_DP_STATES.DOCKET_ISSUED,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Issue Direct Purchase Negotiation Docket', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DOCKET_ISSUED,
      to: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Recall Negotiation Docket', variant: 'warning' },
    },
    {
      action: 'START_NEGOTIATION',
      from: LA_DP_STATES.DOCKET_ISSUED,
      to: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Commence Price Negotiations', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      to: LA_DP_STATES.DOCKET_ISSUED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Negotiation Deadlock / Return to Docket', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Failed Negotiation — Landowners Refused', variant: 'danger' },
    },
    {
      action: 'FINALIZE_RATE',
      from: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      to: LA_DP_STATES.RATE_FINALIZED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Finalize Agreed Purchase Rate & Terms', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.RATE_FINALIZED,
      to: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reopen Rate Discussion', variant: 'warning' },
    },
    {
      action: 'PREPARE_DEED',
      from: LA_DP_STATES.RATE_FINALIZED,
      to: LA_DP_STATES.DEED_EXECUTION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Draft & Prepare Sale Deed for Registration', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DEED_EXECUTION_PENDING,
      to: LA_DP_STATES.RATE_FINALIZED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Deed Re-drafting Required', variant: 'warning' },
    },
    {
      action: 'EXECUTE_DEED',
      from: LA_DP_STATES.DEED_EXECUTION_PENDING,
      to: LA_DP_STATES.DEED_EXECUTED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['deedVerified', 'milestoneRecorded'],
      requiredMilestone: 'DP_DEED_EXECUTED',
      metadata: { label: 'Execute & Register Sale Deed at Sub-Registrar', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DEED_EXECUTED,
      to: LA_DP_STATES.DEED_EXECUTION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Registration Rectification Deed Required', variant: 'warning' },
    },
    {
      action: 'FORWARD_PAYMENT',
      from: LA_DP_STATES.DEED_EXECUTED,
      to: LA_DP_STATES.COMPENSATION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['deedVerified', 'milestoneRecorded'],
      requiredMilestone: 'DP_DEED_EXECUTED',
      metadata: { label: 'Forward Registered Deed for Consideration Payment', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.COMPENSATION_PENDING,
      to: LA_DP_STATES.DEED_EXECUTED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Bank Account / RTGS Failure Return', variant: 'warning' },
    },
    {
      action: 'APPLY_MUTATION',
      from: LA_DP_STATES.COMPENSATION_PENDING,
      to: LA_DP_STATES.MUTATION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'DP_COMPENSATION_PAID',
      metadata: { label: 'Apply for Revenue Mutation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.MUTATION_PENDING,
      to: LA_DP_STATES.COMPENSATION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Revenue Office Objection / Rectification', variant: 'warning' },
    },
    {
      action: 'PUBLISH',
      from: LA_DP_STATES.MUTATION_PENDING,
      to: LA_DP_STATES.PUBLISHED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'DP_MUTATION_COMPLETE',
      metadata: { label: 'Mutation Completed — Title Vested in ECL', variant: 'secondary' },
      },
    // 5. Self-loop Review & Delegation Transitions (scoped strictly to the 16 non-terminal DP states)
    ...['DRAFTING', 'UNIT_SUBMITTED', 'CROSS_COLLIERY_VERIFICATION', 'AREA_VETTING', 'HQ_VETTING', 'DIRECTOR_CONSENT_PENDING', 'CMD_SANCTION_PENDING', 'ADMINISTRATIVE_APPROVAL', 'BOARD_ESCALATION', 'DOCKET_ISSUED', 'NEGOTIATION_IN_PROGRESS', 'RATE_FINALIZED', 'DEED_EXECUTION_PENDING', 'DEED_EXECUTED', 'COMPENSATION_PENDING', 'MUTATION_PENDING']
      .map((st) => ({
        action: 'REQUEST_REVIEW',
        from: LA_DP_STATES[st as keyof typeof LA_DP_STATES],
        to: LA_DP_STATES[st as keyof typeof LA_DP_STATES],
        metadata: { label: 'Request Review / Delegate Desk', variant: 'secondary' as const },
      })),
  ],

}

// ============================================================================
// 3. RFCTLARR 2013 Machine (16 states)
// ============================================================================

export const landAcquisitionRfctlarrFlow: FlowDefinition = {
  flowCode: 'LAND_SCHEDULE_RFCTLARR',
  moduleCode: MODULE_CODES.LAND_SCHEDULE_RFCTLARR,
  metadata: { autoAdvanceOnChecklist: true },
  initialState: LA_RFCTLARR_STATES.DRAFTING,
  states: {
    [LA_RFCTLARR_STATES.DRAFTING]: {
      code: LA_RFCTLARR_STATES.DRAFTING,
      label: 'Drafting',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [LA_RFCTLARR_STATES.UNIT_SUBMITTED]: {
      code: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted',
      assignedRole: TIER_PERMISSION_CODES.UNIT_OFFICE,
    },
    [LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION]: {
      code: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      label: 'Cross-Colliery Verification',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [LA_RFCTLARR_STATES.AREA_VETTING]: {
      code: LA_RFCTLARR_STATES.AREA_VETTING,
      label: 'Area Vetting',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_RFCTLARR_STATES.HQ_VETTING]: {
      code: LA_RFCTLARR_STATES.HQ_VETTING,
      label: 'HQ Vetting',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING]: {
      code: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      label: 'Director Consent (File Out)',
      assignedRole: ROLE_NAMES.LAND_OFFICER_LRE,
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.CMD_SANCTION_PENDING]: {
      code: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      label: 'CMD Sanction (File Out)',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Approval',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.BOARD_ESCALATION]: {
      code: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      label: 'Board Escalation',
      assignedRole: ROLE_NAMES.GM_LRE,
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING]: {
      code: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      label: 'State LA Application Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING]: {
      code: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      label: 'Cost Deposit Pending',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    },
    [LA_RFCTLARR_STATES.SEC19_PENDING]: {
      code: LA_RFCTLARR_STATES.SEC19_PENDING,
      label: 'Section 19 Pending',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [LA_RFCTLARR_STATES.SEC19_PUBLISHED]: {
      code: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      label: 'Section 19 Published',
      assignedRole: TIER_PERMISSION_CODES.AREA_OFFICE,
      isAcquisitionNotified: true,
    },
    [LA_RFCTLARR_STATES.MUTATION_PENDING]: {
      code: LA_RFCTLARR_STATES.MUTATION_PENDING,
      label: 'Mutation Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [LA_RFCTLARR_STATES.PUBLISHED]: {
      code: LA_RFCTLARR_STATES.PUBLISHED,
      label: 'Published (Terminal)',
      assignedRole: ROLE_NAMES.SUPER_ADMINISTRATOR,
      isTerminal: true,
    },
    [LA_RFCTLARR_STATES.REJECTED]: {
      code: LA_RFCTLARR_STATES.REJECTED,
      label: 'Rejected (Terminal)',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Initial Unit Chain
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.DRAFTING,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: [ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'draftingRequirementsCleared', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Title Search & Survey', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'checklistComplete'],
      metadata: { label: 'Submit to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Internal Unit Handoff (Colliery Desk Review)', variant: 'secondary' },
    },
    {
      action: 'PEER_FORWARD',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Peer Review (Colliery Unit)', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.DRAFTING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 2. Area Vetting & Cross-Colliery Verification Chain
    {
      action: 'PEER_FORWARD',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_FINANCE_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Peer Review (Area Office)', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['hasAdjacentCollieries'],
      metadata: { label: 'Dispatch for Cross-Colliery Verification', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Concurrence Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REQUEST_REVIEW',
      from: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Advisory Review / Return to Area Vetting', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Boundary Overlap Flagged / Return to Area Office', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit for Discrepancy Rectification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.HQ_VETTING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['plotsValidated', 'formViiCleared'],
      metadata: { label: 'Forward to HQ Vetting', variant: 'primary' },
    },
    {
      action: 'ESCALATE',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Escalate to Board (Limit Breached)', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Proposal at Area Level', variant: 'danger' },
    },
    {
      action: 'RESOLVE',
      from: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'BOARD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Board Approval Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      to: LA_RFCTLARR_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Board Rejection', variant: 'danger' },
    },

    // 3. HQ Vetting, Consents & Apex Sanction
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.HQ_VETTING,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: [ROLE_NAMES.GM_LRE, TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Area Office for Clarification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.HQ_VETTING,
      to: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Physical File to Directors', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_RFCTLARR_STATES.HQ_VETTING,
      to: LA_RFCTLARR_STATES.REJECTED,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject at HQ Level', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_RFCTLARR_STATES.HQ_VETTING,
      requiredRoles: [ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Directors Query / Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      requiredRoles: [ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Forward Consented File to CMD', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      to: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'CMD Query / Return to Directors', variant: 'warning' },
    },
    {
      action: 'SANCTION',
      from: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      to: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['dossierSealed', 'milestoneRecorded', 'documentsSigned'],
      requiredMilestone: 'CMD_SANCTION',
      requiredSignatures: [
        { templateCode: DOCUMENT_TEMPLATES.FORM_XXI, stage: LA_RFCTLARR_STATES.AREA_VETTING },
      ],
      autoProgressable: true,
      metadata: { label: 'Record CMD Sanction (Administrative Approval)', variant: 'primary' },
    },

    // 4. State Land Acquisition Route (State LA App -> Cost Deposit -> Sec 19 Declaration -> Mutation -> Published)
    {
      action: 'SUBMIT_STATE_LA',
      from: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      to: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Formal Application to Collector', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      to: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Collector Queries on Application', variant: 'warning' },
    },
    {
      action: 'DEPOSIT_COST',
      from: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      to: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_FINANCE_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['edxOutcome'],
      metadata: { label: 'Deposit Acquisition Cost Funds', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      to: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_FINANCE_MANAGER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Discrepancy in Cost Estimate', variant: 'warning' },
    },
    {
      action: 'REQUEST_SEC19',
      from: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      to: LA_RFCTLARR_STATES.SEC19_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['edxOutcome'],
      metadata: { label: 'Request Section 19 Gazette Declaration', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.SEC19_PENDING,
      to: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      requiredRoles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Collector Returns Section 19 Request', variant: 'warning' },
    },
    {
      action: 'PUBLISH_SEC19',
      from: LA_RFCTLARR_STATES.SEC19_PENDING,
      to: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'RFT_S19_NOTIFIED',
      autoProgressable: true,
      metadata: { label: 'Record Section 19 Gazette Publication', variant: 'primary' },
    },
    {
      action: 'APPLY_MUTATION',
      from: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      to: LA_RFCTLARR_STATES.MUTATION_PENDING,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Apply for Revenue Mutation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.MUTATION_PENDING,
      to: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Revenue Office Objection / Correction', variant: 'warning' },
    },
    {
      action: 'PUBLISH',
      from: LA_RFCTLARR_STATES.MUTATION_PENDING,
      to: LA_RFCTLARR_STATES.PUBLISHED,
      requiredRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'RFT_MUTATION_COMPLETE',
      metadata: { label: 'Mutation Completed — Title Vested in ECL', variant: 'secondary' },
    },
    // 5. Self-loop Review & Delegation Transitions (scoped strictly to the 14 non-terminal RFCTLARR states)
    ...['DRAFTING', 'UNIT_SUBMITTED', 'CROSS_COLLIERY_VERIFICATION', 'AREA_VETTING', 'HQ_VETTING', 'DIRECTOR_CONSENT_PENDING', 'CMD_SANCTION_PENDING', 'ADMINISTRATIVE_APPROVAL', 'BOARD_ESCALATION', 'STATE_LA_APPLICATION_PENDING', 'COST_DEPOSIT_PENDING', 'SEC19_PENDING', 'SEC19_PUBLISHED', 'MUTATION_PENDING']
      .map((st) => ({
        action: 'REQUEST_REVIEW',
        from: LA_RFCTLARR_STATES[st as keyof typeof LA_RFCTLARR_STATES],
        to: LA_RFCTLARR_STATES[st as keyof typeof LA_RFCTLARR_STATES],
        metadata: { label: 'Request Review / Delegate Desk', variant: 'secondary' as const },
      })),
  ],
}
