/**
 * src/core/workflow/flows/landAcquisition.flow.ts
 *
 * Canonical Land Acquisition Proposal State Machines (Module 2).
 * Aligned with PostgreSQL physical database migrations (M32, M41, M58, M59, M60),
 * WORKFLOW_STATES SSoT, and docs/usermanual/M2_land_acquisition_proposal_workflow.md.
 *
 * Regimes:
 * 1. LAND_SCHEDULE_CBA: Coal Bearing Areas (A&D) Act 1957 (23 states)
 * 2. LAND_SCHEDULE_DP: Direct Purchase / Negotiated Private Treaty (19 states)
 * 3. LAND_SCHEDULE_RFCTLARR: RFCTLARR Act 2013 Gazette Route (17 states)
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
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

// ============================================================================
// 1. CBA Act 1957 Machine (23 states)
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
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [LA_CBA_STATES.UNIT_SUBMITTED]: {
      code: LA_CBA_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted',
      assignedRole: 'UnitOffice',
    },
    [LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION]: {
      code: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      label: 'Cross-Colliery Verification',
      assignedRole: 'Surveyor',
    },
    [LA_CBA_STATES.AREA_VETTING]: {
      code: LA_CBA_STATES.AREA_VETTING,
      label: 'Area Vetting',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_CBA_STATES.HQ_VETTING]: {
      code: LA_CBA_STATES.HQ_VETTING,
      label: 'HQ Vetting',
      assignedRole: 'GMLre',
    },
    [LA_CBA_STATES.DIRECTOR_CONSENT_PENDING]: {
      code: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      label: 'Director Consent (File Out)',
      assignedRole: 'HqLreOfficer',
      sealRequired: true,
    },
    [LA_CBA_STATES.CMD_SANCTION_PENDING]: {
      code: LA_CBA_STATES.CMD_SANCTION_PENDING,
      label: 'CMD Sanction (File Out)',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_CBA_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Approval',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_CBA_STATES.BOARD_ESCALATION]: {
      code: LA_CBA_STATES.BOARD_ESCALATION,
      label: 'Board Escalation',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_CBA_STATES.GAZETTE_S4_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S4_PENDING,
      label: 'Gazette S-4 Pending',
      assignedRole: 'GMLre',
    },
    [LA_CBA_STATES.GAZETTE_S4_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      label: 'Gazette S-4 Published',
      assignedRole: 'AreaOffice',
    },
    [LA_CBA_STATES.SEC7_PREPARATION]: {
      code: LA_CBA_STATES.SEC7_PREPARATION,
      label: 'Section 7 Preparation',
      assignedRole: 'AreaGeneralManager',
    },
    [LA_CBA_STATES.GAZETTE_S7_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S7_PENDING,
      label: 'Gazette S-7 Pending',
      assignedRole: 'GMLre',
    },
    [LA_CBA_STATES.GAZETTE_S7_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      label: 'Gazette S-7 Published',
      assignedRole: 'AreaOffice',
    },
    [LA_CBA_STATES.CENSUS_IN_PROGRESS]: {
      code: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      label: 'Census In Progress',
      assignedRole: 'AreaOffice',
    },
    [LA_CBA_STATES.GAZETTE_S9_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S9_PENDING,
      label: 'Gazette S-9 Pending',
      assignedRole: 'GMLre',
    },
    [LA_CBA_STATES.GAZETTE_S9_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      label: 'Gazette S-9 Published',
      assignedRole: 'AreaOffice',
      isAcquisitionNotified: true,
    },
    [LA_CBA_STATES.GAZETTE_S11_PENDING]: {
      code: LA_CBA_STATES.GAZETTE_S11_PENDING,
      label: 'Gazette S-11 Pending',
      assignedRole: 'GMLre',
    },
    [LA_CBA_STATES.GAZETTE_S11_PUBLISHED]: {
      code: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      label: 'Gazette S-11 Published',
      assignedRole: 'AreaOffice',
    },
    [LA_CBA_STATES.MUTATION_PENDING]: {
      code: LA_CBA_STATES.MUTATION_PENDING,
      label: 'Mutation Pending',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_CBA_STATES.PUBLISHED]: {
      code: LA_CBA_STATES.PUBLISHED,
      label: 'Published (Terminal)',
      assignedRole: 'System',
      isTerminal: true,
    },
    [LA_CBA_STATES.REJECTED]: {
      code: LA_CBA_STATES.REJECTED,
      label: 'Rejected (Terminal)',
      assignedRole: 'GMLre',
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Initial Unit Chain
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.DRAFTING,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: ['Surveyor', 'LandClerk', 'Admin'],
      guards: ['plotsValidated', 'draftingRequirementsCleared', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      guards: ['plotsValidated', 'checklistComplete'],
      metadata: { label: 'Submit to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      metadata: { label: 'Internal Unit Handoff (Colliery Desk Review)', variant: 'secondary' },
    },
    {
      action: 'PEER_FORWARD',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      metadata: { label: 'Peer Review (Colliery Unit)', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.UNIT_SUBMITTED,
      to: LA_CBA_STATES.DRAFTING,
      requiredRoles: ['UnitOffice', 'Surveyor', 'Admin'],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 2. Area Vetting & Cross-Colliery Verification Chain
    {
      action: 'PEER_FORWARD',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaFinanceManager', 'AreaOffice', 'Admin'],
      metadata: { label: 'Peer Review (Area Office)', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
      guards: ['hasAdjacentCollieries'],
      metadata: { label: 'Dispatch for Cross-Colliery Verification', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: ['AreaGeneralManager', 'AreaLandOfficer', 'Admin'],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Concurrence Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: ['AreaGeneralManager', 'AreaLandOfficer', 'Admin'],
      metadata: { label: 'Boundary Overlap Flagged / Return to Area Office', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.UNIT_SUBMITTED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Return to Unit for Discrepancy Rectification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.HQ_VETTING,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
      guards: ['plotsValidated', 'formViiCleared'],
      metadata: { label: 'Forward to HQ Vetting', variant: 'primary' },
    },
    {
      action: 'ESCALATE',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.BOARD_ESCALATION,
      requiredRoles: ['AreaGeneralManager', 'AreaOffice', 'Admin'],
      metadata: { label: 'Escalate to Board (Limit Breached)', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_CBA_STATES.AREA_VETTING,
      to: LA_CBA_STATES.REJECTED,
      requiredRoles: ['AreaGeneralManager', 'Admin'],
      metadata: { label: 'Reject Proposal at Area Level', variant: 'danger' },
    },
    {
      action: 'RESOLVE',
      from: LA_CBA_STATES.BOARD_ESCALATION,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'CompanySecretary', 'Admin'],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'BOARD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Board Approval Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_CBA_STATES.BOARD_ESCALATION,
      to: LA_CBA_STATES.REJECTED,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Board Rejection', variant: 'danger' },
    },

    // 3. HQ Vetting, Consents & Apex Sanction
    {
      action: 'RETURN',
      from: LA_CBA_STATES.HQ_VETTING,
      to: LA_CBA_STATES.AREA_VETTING,
      requiredRoles: ['GMLre', 'HQOffice', 'Admin'],
      metadata: { label: 'Return to Area Office for Clarification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.HQ_VETTING,
      to: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'Submit Physical File to Directors', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_CBA_STATES.HQ_VETTING,
      to: LA_CBA_STATES.REJECTED,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'Reject at HQ Level', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_CBA_STATES.HQ_VETTING,
      requiredRoles: ['HqLreOfficer', 'GMLre', 'Admin'],
      metadata: { label: 'Directors Query / Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_CBA_STATES.CMD_SANCTION_PENDING,
      requiredRoles: ['HqLreOfficer', 'GMLre', 'Admin'],
      metadata: { label: 'Forward Consented File to CMD', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.CMD_SANCTION_PENDING,
      to: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'CMD Query / Return to Directors', variant: 'warning' },
    },
    {
      action: 'SANCTION',
      from: LA_CBA_STATES.CMD_SANCTION_PENDING,
      to: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GMLre', 'Admin'],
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
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Dispatch Section 4 Notification via EDX', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S4_PENDING,
      to: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Recall Section 4 EDX Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S4',
      from: LA_CBA_STATES.GAZETTE_S4_PENDING,
      to: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      requiredRoles: ['AreaOffice', 'GMLre', 'Admin'],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_4_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 4 Gazette Publication', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      to: LA_CBA_STATES.SEC7_PREPARATION,
      requiredRoles: ['AreaOffice', 'AreaGeneralManager', 'Admin'],
      guards: ['plotsValidated'],
      metadata: { label: 'Initiate Section 7 Data Preparation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.SEC7_PREPARATION,
      to: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      requiredRoles: ['AreaOffice', 'Admin'],
      metadata: { label: 'Return for Further Section 4 Inquiry', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.SEC7_PREPARATION,
      to: LA_CBA_STATES.GAZETTE_S7_PENDING,
      requiredRoles: ['GMLre', 'Admin'],
      guards: ['plotsValidated'],
      metadata: { label: 'Dispatch Section 7 Notification via EDX', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S7_PENDING,
      to: LA_CBA_STATES.SEC7_PREPARATION,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Recall Section 7 Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S7',
      from: LA_CBA_STATES.GAZETTE_S7_PENDING,
      to: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      requiredRoles: ['AreaOffice', 'GMLre', 'Admin'],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_7_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 7 Gazette Publication', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      to: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      requiredRoles: ['AreaOffice', 'Admin'],
      metadata: { label: 'Commence Socio-Economic Census & Survey', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      to: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      requiredRoles: ['AreaOffice', 'Admin'],
      metadata: { label: 'Return to Section 7 (Census Defect)', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      to: LA_CBA_STATES.GAZETTE_S9_PENDING,
      requiredRoles: ['GMLre', 'AreaOffice', 'Admin'],
      metadata: { label: 'Complete Census & Dispatch Section 9', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S9_PENDING,
      to: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Recall Section 9 Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S9',
      from: LA_CBA_STATES.GAZETTE_S9_PENDING,
      to: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      requiredRoles: ['AreaOffice', 'GMLre', 'Admin'],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_9_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 9 Declaration (Vesting)', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      to: LA_CBA_STATES.GAZETTE_S11_PENDING,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Dispatch Section 11 Notification via EDX', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.GAZETTE_S11_PENDING,
      to: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Recall Section 11 Dispatch', variant: 'warning' },
    },
    {
      action: 'PUBLISH_S11',
      from: LA_CBA_STATES.GAZETTE_S11_PENDING,
      to: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      requiredRoles: ['AreaOffice', 'GMLre', 'Admin'],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SECTION_11_NOTIFICATION',
      autoProgressable: true,
      metadata: { label: 'Record Section 11 Gazette (Vesting Order)', variant: 'primary' },
    },
    {
      action: 'APPLY_MUTATION',
      from: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      to: LA_CBA_STATES.MUTATION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Apply for Revenue Land Mutation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.MUTATION_PENDING,
      to: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Return Mutation Application', variant: 'warning' },
    },
    {
      action: 'PUBLISH',
      from: LA_CBA_STATES.MUTATION_PENDING,
      to: LA_CBA_STATES.PUBLISHED,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'Admin'],
      guards: ['milestoneRecorded'],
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
// 2. Direct Purchase (DP) Machine (19 states)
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
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [LA_DP_STATES.UNIT_SUBMITTED]: {
      code: LA_DP_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted',
      assignedRole: 'UnitOffice',
    },
    [LA_DP_STATES.CROSS_COLLIERY_VERIFICATION]: {
      code: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      label: 'Cross-Colliery Verification',
      assignedRole: 'Surveyor',
    },
    [LA_DP_STATES.AREA_VETTING]: {
      code: LA_DP_STATES.AREA_VETTING,
      label: 'Area Vetting',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_DP_STATES.HQ_VETTING]: {
      code: LA_DP_STATES.HQ_VETTING,
      label: 'HQ Vetting',
      assignedRole: 'GMLre',
    },
    [LA_DP_STATES.DIRECTOR_CONSENT_PENDING]: {
      code: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      label: 'Director Consent (File Out)',
      assignedRole: 'HqLreOfficer',
      sealRequired: true,
    },
    [LA_DP_STATES.CMD_SANCTION_PENDING]: {
      code: LA_DP_STATES.CMD_SANCTION_PENDING,
      label: 'CMD Sanction (File Out)',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_DP_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Approval',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_DP_STATES.BOARD_ESCALATION]: {
      code: LA_DP_STATES.BOARD_ESCALATION,
      label: 'Board Escalation',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_DP_STATES.DOCKET_ISSUED]: {
      code: LA_DP_STATES.DOCKET_ISSUED,
      label: 'Docket Issued',
      assignedRole: 'GMLre',
    },
    [LA_DP_STATES.NEGOTIATION_IN_PROGRESS]: {
      code: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      label: 'Negotiation In Progress',
      assignedRole: 'CollieryCommittee',
    },
    [LA_DP_STATES.RATE_FINALIZED]: {
      code: LA_DP_STATES.RATE_FINALIZED,
      label: 'Rate Finalized',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_DP_STATES.DEED_EXECUTION_PENDING]: {
      code: LA_DP_STATES.DEED_EXECUTION_PENDING,
      label: 'Deed Execution Pending',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_DP_STATES.DEED_EXECUTED]: {
      code: LA_DP_STATES.DEED_EXECUTED,
      label: 'Deed Executed',
      assignedRole: 'AreaLandOfficer',
      isAcquisitionNotified: true,
    },
    [LA_DP_STATES.COMPENSATION_PENDING]: {
      code: LA_DP_STATES.COMPENSATION_PENDING,
      label: 'Compensation Pending',
      assignedRole: 'AreaFinance',
    },
    [LA_DP_STATES.MUTATION_PENDING]: {
      code: LA_DP_STATES.MUTATION_PENDING,
      label: 'Mutation Pending',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_DP_STATES.PUBLISHED]: {
      code: LA_DP_STATES.PUBLISHED,
      label: 'Published (Terminal)',
      assignedRole: 'System',
      isTerminal: true,
    },
    [LA_DP_STATES.REJECTED]: {
      code: LA_DP_STATES.REJECTED,
      label: 'Rejected (Terminal)',
      assignedRole: 'GMLre',
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Initial Unit Chain
    {
      action: 'FORWARD',
      from: LA_DP_STATES.DRAFTING,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: ['Surveyor', 'LandClerk', 'Admin'],
      guards: ['plotsValidated', 'draftingRequirementsCleared', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Title Search & Survey', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      guards: ['plotsValidated', 'checklistComplete'],
      metadata: { label: 'Submit to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      metadata: { label: 'Internal Unit Handoff (Colliery Desk Review)', variant: 'secondary' },
    },
    {
      action: 'PEER_FORWARD',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      metadata: { label: 'Peer Review (Colliery Unit)', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.UNIT_SUBMITTED,
      to: LA_DP_STATES.DRAFTING,
      requiredRoles: ['UnitOffice', 'Surveyor', 'Admin'],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 2. Area Vetting & Cross-Colliery Verification Chain
    {
      action: 'PEER_FORWARD',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaFinanceManager', 'AreaOffice', 'Admin', 'Area Land Cell Member'],
      metadata: { label: 'Peer Review (Area Office)', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
      guards: ['hasAdjacentCollieries'],
      metadata: { label: 'Dispatch for Cross-Colliery Verification', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: ['AreaGeneralManager', 'AreaLandOfficer', 'Admin'],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Concurrence Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: ['AreaGeneralManager', 'AreaLandOfficer', 'Admin'],
      metadata: { label: 'Boundary Overlap Flagged / Return to Area Office', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.UNIT_SUBMITTED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Return to Unit for Discrepancy Rectification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.HQ_VETTING,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
      guards: ['plotsValidated', 'formViiCleared'],
      metadata: { label: 'Forward to HQ Vetting', variant: 'primary' },
    },
    {
      action: 'ESCALATE',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.BOARD_ESCALATION,
      requiredRoles: ['AreaGeneralManager', 'AreaOffice', 'Admin'],
      metadata: { label: 'Escalate to Board (Limit Breached)', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.AREA_VETTING,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: ['AreaGeneralManager', 'Admin'],
      metadata: { label: 'Reject Proposal at Area Level', variant: 'danger' },
    },
    {
      action: 'RESOLVE',
      from: LA_DP_STATES.BOARD_ESCALATION,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'CompanySecretary', 'Admin'],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'BOARD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Board Approval Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.BOARD_ESCALATION,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Board Rejection', variant: 'danger' },
    },

    // 3. HQ Vetting, Consents & Apex Sanction
    {
      action: 'RETURN',
      from: LA_DP_STATES.HQ_VETTING,
      to: LA_DP_STATES.AREA_VETTING,
      requiredRoles: ['GMLre', 'HQOffice', 'Admin'],
      metadata: { label: 'Return to Area Office for Clarification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.HQ_VETTING,
      to: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'Submit Physical File to Directors', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.HQ_VETTING,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'Reject at HQ Level', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_DP_STATES.HQ_VETTING,
      requiredRoles: ['HqLreOfficer', 'GMLre', 'Admin'],
      metadata: { label: 'Directors Query / Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_DP_STATES.CMD_SANCTION_PENDING,
      requiredRoles: ['HqLreOfficer', 'GMLre', 'Admin'],
      metadata: { label: 'Forward Consented File to CMD', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.CMD_SANCTION_PENDING,
      to: LA_DP_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'CMD Query / Return to Directors', variant: 'warning' },
    },
    {
      action: 'SANCTION',
      from: LA_DP_STATES.CMD_SANCTION_PENDING,
      to: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GMLre', 'Admin'],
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
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Issue Direct Purchase Negotiation Docket', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DOCKET_ISSUED,
      to: LA_DP_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Recall Negotiation Docket', variant: 'warning' },
    },
    {
      action: 'START_NEGOTIATION',
      from: LA_DP_STATES.DOCKET_ISSUED,
      to: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Commence Price Negotiations', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      to: LA_DP_STATES.DOCKET_ISSUED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Negotiation Deadlock / Return to Docket', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      to: LA_DP_STATES.REJECTED,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'Admin'],
      metadata: { label: 'Failed Negotiation — Landowners Refused', variant: 'danger' },
    },
    {
      action: 'FINALIZE_RATE',
      from: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      to: LA_DP_STATES.RATE_FINALIZED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Finalize Agreed Purchase Rate & Terms', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.RATE_FINALIZED,
      to: LA_DP_STATES.NEGOTIATION_IN_PROGRESS,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Reopen Rate Discussion', variant: 'warning' },
    },
    {
      action: 'PREPARE_DEED',
      from: LA_DP_STATES.RATE_FINALIZED,
      to: LA_DP_STATES.DEED_EXECUTION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Draft & Prepare Sale Deed for Registration', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DEED_EXECUTION_PENDING,
      to: LA_DP_STATES.RATE_FINALIZED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Deed Re-drafting Required', variant: 'warning' },
    },
    {
      action: 'EXECUTE_DEED',
      from: LA_DP_STATES.DEED_EXECUTION_PENDING,
      to: LA_DP_STATES.DEED_EXECUTED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      guards: ['deedVerified'],
      requiredMilestone: 'DEED_EXECUTED',
      autoProgressable: true,
      metadata: { label: 'Execute & Register Sale Deed at Sub-Registrar', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DEED_EXECUTED,
      to: LA_DP_STATES.DEED_EXECUTION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Registration Rectification Deed Required', variant: 'warning' },
    },
    {
      action: 'FORWARD_PAYMENT',
      from: LA_DP_STATES.DEED_EXECUTED,
      to: LA_DP_STATES.COMPENSATION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Forward Registered Deed for Consideration Payment', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.COMPENSATION_PENDING,
      to: LA_DP_STATES.DEED_EXECUTED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Bank Account / RTGS Failure Return', variant: 'warning' },
    },
    {
      action: 'APPLY_MUTATION',
      from: LA_DP_STATES.COMPENSATION_PENDING,
      to: LA_DP_STATES.MUTATION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Apply for Revenue Mutation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.MUTATION_PENDING,
      to: LA_DP_STATES.COMPENSATION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Revenue Office Objection / Rectification', variant: 'warning' },
    },
    {
      action: 'PUBLISH',
      from: LA_DP_STATES.MUTATION_PENDING,
      to: LA_DP_STATES.PUBLISHED,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'Admin'],
      guards: ['milestoneRecorded'],
      metadata: { label: 'Mutation Completed — Title Vested in ECL', variant: 'secondary' },
    },
  ],

    // 5. Self-loop Review & Delegation Transitions (Directives 1 & 4)
    ...Object.values(LA_DP_STATES)
      .filter((st) => st !== LA_DP_STATES.PUBLISHED && st !== LA_DP_STATES.REJECTED)
      .map((st) => ({
        action: 'REQUEST_REVIEW',
        from: st,
        to: st,
        metadata: { label: 'Request Review / Delegate Desk', variant: 'secondary' as const },
      })),

}

// ============================================================================
// 3. RFCTLARR 2013 Machine (17 states)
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
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [LA_RFCTLARR_STATES.UNIT_SUBMITTED]: {
      code: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted',
      assignedRole: 'UnitOffice',
    },
    [LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION]: {
      code: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      label: 'Cross-Colliery Verification',
      assignedRole: 'Surveyor',
    },
    [LA_RFCTLARR_STATES.AREA_VETTING]: {
      code: LA_RFCTLARR_STATES.AREA_VETTING,
      label: 'Area Vetting',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_RFCTLARR_STATES.HQ_VETTING]: {
      code: LA_RFCTLARR_STATES.HQ_VETTING,
      label: 'HQ Vetting',
      assignedRole: 'GMLre',
    },
    [LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING]: {
      code: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      label: 'Director Consent (File Out)',
      assignedRole: 'HqLreOfficer',
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.CMD_SANCTION_PENDING]: {
      code: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      label: 'CMD Sanction (File Out)',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Approval',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.BOARD_ESCALATION]: {
      code: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      label: 'Board Escalation',
      assignedRole: 'GMLre',
      sealRequired: true,
    },
    [LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING]: {
      code: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      label: 'State LA Application Pending',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING]: {
      code: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      label: 'Cost Deposit Pending',
      assignedRole: 'AreaFinance',
    },
    [LA_RFCTLARR_STATES.SEC19_PENDING]: {
      code: LA_RFCTLARR_STATES.SEC19_PENDING,
      label: 'Section 19 Pending',
      assignedRole: 'GMLre',
    },
    [LA_RFCTLARR_STATES.SEC19_PUBLISHED]: {
      code: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      label: 'Section 19 Published',
      assignedRole: 'AreaOffice',
      isAcquisitionNotified: true,
    },
    [LA_RFCTLARR_STATES.MUTATION_PENDING]: {
      code: LA_RFCTLARR_STATES.MUTATION_PENDING,
      label: 'Mutation Pending',
      assignedRole: 'AreaLandOfficer',
    },
    [LA_RFCTLARR_STATES.PUBLISHED]: {
      code: LA_RFCTLARR_STATES.PUBLISHED,
      label: 'Published (Terminal)',
      assignedRole: 'System',
      isTerminal: true,
    },
    [LA_RFCTLARR_STATES.REJECTED]: {
      code: LA_RFCTLARR_STATES.REJECTED,
      label: 'Rejected (Terminal)',
      assignedRole: 'GMLre',
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Initial Unit Chain
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.DRAFTING,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: ['Surveyor', 'LandClerk', 'Admin'],
      guards: ['plotsValidated', 'draftingRequirementsCleared', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Title Search & Survey', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      guards: ['plotsValidated', 'checklistComplete'],
      metadata: { label: 'Submit to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      metadata: { label: 'Internal Unit Handoff (Colliery Desk Review)', variant: 'secondary' },
    },
    {
      action: 'PEER_FORWARD',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin'],
      metadata: { label: 'Peer Review (Colliery Unit)', variant: 'secondary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      to: LA_RFCTLARR_STATES.DRAFTING,
      requiredRoles: ['UnitOffice', 'Surveyor', 'Admin'],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 2. Area Vetting & Cross-Colliery Verification Chain
    {
      action: 'PEER_FORWARD',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaFinanceManager', 'AreaOffice', 'Admin'],
      metadata: { label: 'Peer Review (Area Office)', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
      guards: ['hasAdjacentCollieries'],
      metadata: { label: 'Dispatch for Cross-Colliery Verification', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: ['AreaGeneralManager', 'AreaLandOfficer', 'Admin'],
      guards: ['adjacentConcurrenceSigned', 'formViiCleared'],
      metadata: { label: 'Concurrence Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.CROSS_COLLIERY_VERIFICATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: ['AreaGeneralManager', 'AreaLandOfficer', 'Admin'],
      metadata: { label: 'Boundary Overlap Flagged / Return to Area Office', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Return to Unit for Discrepancy Rectification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.HQ_VETTING,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
      guards: ['plotsValidated', 'formViiCleared'],
      metadata: { label: 'Forward to HQ Vetting', variant: 'primary' },
    },
    {
      action: 'ESCALATE',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      requiredRoles: ['AreaGeneralManager', 'AreaOffice', 'Admin'],
      metadata: { label: 'Escalate to Board (Limit Breached)', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: LA_RFCTLARR_STATES.AREA_VETTING,
      to: LA_RFCTLARR_STATES.REJECTED,
      requiredRoles: ['AreaGeneralManager', 'Admin'],
      metadata: { label: 'Reject Proposal at Area Level', variant: 'danger' },
    },
    {
      action: 'RESOLVE',
      from: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'CompanySecretary', 'Admin'],
      guards: ['milestoneRecorded'],
      requiredMilestone: 'BOARD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Board Approval Granted / Return to Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_RFCTLARR_STATES.BOARD_ESCALATION,
      to: LA_RFCTLARR_STATES.REJECTED,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Board Rejection', variant: 'danger' },
    },

    // 3. HQ Vetting, Consents & Apex Sanction
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.HQ_VETTING,
      to: LA_RFCTLARR_STATES.AREA_VETTING,
      requiredRoles: ['GMLre', 'HQOffice', 'Admin'],
      metadata: { label: 'Return to Area Office for Clarification', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.HQ_VETTING,
      to: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'Submit Physical File to Directors', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: LA_RFCTLARR_STATES.HQ_VETTING,
      to: LA_RFCTLARR_STATES.REJECTED,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'Reject at HQ Level', variant: 'danger' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_RFCTLARR_STATES.HQ_VETTING,
      requiredRoles: ['HqLreOfficer', 'GMLre', 'Admin'],
      metadata: { label: 'Directors Query / Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      to: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      requiredRoles: ['HqLreOfficer', 'GMLre', 'Admin'],
      metadata: { label: 'Forward Consented File to CMD', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      to: LA_RFCTLARR_STATES.DIRECTOR_CONSENT_PENDING,
      requiredRoles: ['GMLre', 'HqLreOfficer', 'Admin'],
      metadata: { label: 'CMD Query / Return to Directors', variant: 'warning' },
    },
    {
      action: 'SANCTION',
      from: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      to: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GMLre', 'Admin'],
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
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Submit Formal Application to Collector', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      to: LA_RFCTLARR_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Collector Queries on Application', variant: 'warning' },
    },
    {
      action: 'DEPOSIT_COST',
      from: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      to: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      requiredRoles: ['AreaFinance', 'AreaOffice', 'Admin'],
      guards: ['edxOutcome'],
      metadata: { label: 'Deposit Acquisition Cost Funds', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      to: LA_RFCTLARR_STATES.STATE_LA_APPLICATION_PENDING,
      requiredRoles: ['AreaFinance', 'AreaOffice', 'Admin'],
      metadata: { label: 'Discrepancy in Cost Estimate', variant: 'warning' },
    },
    {
      action: 'REQUEST_SEC19',
      from: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      to: LA_RFCTLARR_STATES.SEC19_PENDING,
      requiredRoles: ['GMLre', 'Admin'],
      guards: ['edxOutcome'],
      metadata: { label: 'Request Section 19 Gazette Declaration', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.SEC19_PENDING,
      to: LA_RFCTLARR_STATES.COST_DEPOSIT_PENDING,
      requiredRoles: ['GMLre', 'Admin'],
      metadata: { label: 'Collector Returns Section 19 Request', variant: 'warning' },
    },
    {
      action: 'PUBLISH_SEC19',
      from: LA_RFCTLARR_STATES.SEC19_PENDING,
      to: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      requiredRoles: ['AreaOffice', 'GMLre', 'Admin'],
      guards: ['milestoneRecorded', 'edxOutcome'],
      requiredMilestone: 'SEC_19_NOTIFIED',
      autoProgressable: true,
      metadata: { label: 'Record Section 19 Gazette Publication', variant: 'primary' },
    },
    {
      action: 'APPLY_MUTATION',
      from: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      to: LA_RFCTLARR_STATES.MUTATION_PENDING,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Apply for Revenue Mutation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.MUTATION_PENDING,
      to: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
      requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin'],
      metadata: { label: 'Revenue Office Objection / Correction', variant: 'warning' },
    },
    {
      action: 'PUBLISH',
      from: LA_RFCTLARR_STATES.MUTATION_PENDING,
      to: LA_RFCTLARR_STATES.PUBLISHED,
      requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'Admin'],
      guards: ['milestoneRecorded'],
      metadata: { label: 'Mutation Completed — Title Vested in ECL', variant: 'secondary' },
    },
  ],
}
