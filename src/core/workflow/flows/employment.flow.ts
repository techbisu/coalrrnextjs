/**
 * src/core/workflow/flows/employment.flow.ts
 *
 * Statutory Employment Application State Machine (8 states - Part B2 / SOP Step 7.F)
 * Module: EMPLOYMENT_APP
 *
 * Canonical pipeline:
 *   FORM_V_SUBMITTED → ACCEPTED → UNIT_VERIFICATION → PROPOSAL_DRAFTED → AREA_VERIFICATION
 *   → HQ_SCREENING → WEBSITE_PUBLICATION → APPOINTED
 *   (REJECTED is terminal from any non-terminal state)
 *
 * Invariant: Operational logins are strictly UNIT, AREA, and HQ (L&RE) Officers and GM (L&RE).
 * Director Personnel, CMD, and Corporate Board are strictly OFFLINE with approvals tracked as Milestones.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

export const EMPLOYMENT_STATES = {
  SIGNED_COPY_PENDING: WORKFLOW_STAGE.SIGNED_COPY_PENDING,
  FORM_V_SUBMITTED: WORKFLOW_STAGE.FORM_V_SUBMITTED,
  ACCEPTED: WORKFLOW_STAGE.ACCEPTED,
  UNIT_VERIFICATION: WORKFLOW_STAGE.UNIT_VERIFICATION,
  PROPOSAL_DRAFTED: WORKFLOW_STAGE.PROPOSAL_DRAFTED,
  AREA_VERIFICATION: WORKFLOW_STAGE.AREA_VERIFICATION,
  HQ_SCREENING: WORKFLOW_STAGE.HQ_SCREENING,
  WEBSITE_PUBLICATION: WORKFLOW_STAGE.WEBSITE_PUBLICATION,
  APPOINTED: WORKFLOW_STAGE.APPOINTED,
  REJECTED: WORKFLOW_STAGE.REJECTED,
} as const

export type EmploymentState = (typeof EMPLOYMENT_STATES)[keyof typeof EMPLOYMENT_STATES]

export const EMPLOYMENT_ALLOWED_TRANSITIONS: Record<EmploymentState, readonly EmploymentState[]> = {
  [EMPLOYMENT_STATES.SIGNED_COPY_PENDING]: [EMPLOYMENT_STATES.FORM_V_SUBMITTED, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.FORM_V_SUBMITTED]: [EMPLOYMENT_STATES.ACCEPTED, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.ACCEPTED]: [EMPLOYMENT_STATES.UNIT_VERIFICATION, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.UNIT_VERIFICATION]: [EMPLOYMENT_STATES.PROPOSAL_DRAFTED, EMPLOYMENT_STATES.FORM_V_SUBMITTED, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.PROPOSAL_DRAFTED]: [EMPLOYMENT_STATES.AREA_VERIFICATION, EMPLOYMENT_STATES.UNIT_VERIFICATION, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.AREA_VERIFICATION]: [EMPLOYMENT_STATES.HQ_SCREENING, EMPLOYMENT_STATES.PROPOSAL_DRAFTED, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.HQ_SCREENING]: [EMPLOYMENT_STATES.WEBSITE_PUBLICATION, EMPLOYMENT_STATES.AREA_VERIFICATION, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.WEBSITE_PUBLICATION]: [EMPLOYMENT_STATES.APPOINTED, EMPLOYMENT_STATES.HQ_SCREENING, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.APPOINTED]: [],
  [EMPLOYMENT_STATES.REJECTED]: [],
} as const

export const employmentFlow: FlowDefinition = {
  flowCode: 'EMPLOYMENT_APP',
  moduleCode: MODULE_CODES.EMPLOYMENT_APP,
  initialState: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
  states: {
    [EMPLOYMENT_STATES.SIGNED_COPY_PENDING]: {
      code: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
      label: 'Signed Form-V & Form-VI Copies Pending',
      assignedRole: ROLE_NAMES.CITIZEN,
      isInitial: true,
    },
    [EMPLOYMENT_STATES.FORM_V_SUBMITTED]: {
      code: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      label: 'Form-V Nomination Applied',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [EMPLOYMENT_STATES.ACCEPTED]: {
      code: EMPLOYMENT_STATES.ACCEPTED,
      label: 'Application Accepted (Intake)',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [EMPLOYMENT_STATES.UNIT_VERIFICATION]: {
      code: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      label: 'Colliery/Unit Verification & Scrutiny',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [EMPLOYMENT_STATES.PROPOSAL_DRAFTED]: {
      code: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      label: 'Unit Advisory Proposal Drafted',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [EMPLOYMENT_STATES.AREA_VERIFICATION]: {
      code: EMPLOYMENT_STATES.AREA_VERIFICATION,
      label: 'Area Land Cell & Screening Committee',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [EMPLOYMENT_STATES.HQ_SCREENING]: {
      code: EMPLOYMENT_STATES.HQ_SCREENING,
      label: 'HQ 3-Member Committee & Synopsis',
      assignedRole: ROLE_NAMES.LAND_OFFICER_LRE,
    },
    [EMPLOYMENT_STATES.WEBSITE_PUBLICATION]: {
      code: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      label: '21-Day Website Publication Notice',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [EMPLOYMENT_STATES.APPOINTED]: {
      code: EMPLOYMENT_STATES.APPOINTED,
      label: 'Appointment Executed & Job Serial Allocated',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
    [EMPLOYMENT_STATES.REJECTED]: {
      code: EMPLOYMENT_STATES.REJECTED,
      label: 'Application Disqualified or Rejected',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    // ── Forward Transitions ──
    {
      action: 'SUBMIT_SIGNED_COPIES',
      from: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: [
        ROLE_NAMES.CITIZEN,
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['formAUploaded'],
      metadata: { label: 'Submit Signed Form-V & Form-VI Copies', variant: 'primary' },
    },
    {
      action: 'ACCEPT',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.ACCEPTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['formAUploaded', 'oneJobPerPanCleared', 'br02XorCleared'],
      metadata: { label: 'Accept Application (Intake)', variant: 'primary' },
    },
    {
      action: 'START_UNIT_VERIFICATION',
      from: EMPLOYMENT_STATES.ACCEPTED,
      to: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Start Unit Verification', variant: 'primary' },
    },
    {
      action: 'DRAFT_PROPOSAL',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pattaPossession'],
      metadata: { label: 'Draft Unit Advisory Proposal', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      to: EMPLOYMENT_STATES.AREA_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'UNIT_VERIFICATION',
      metadata: { label: 'Forward to Area Verification', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.HQ_SCREENING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'AREA_VERIFICATION',
      metadata: { label: 'Forward to HQ Screening', variant: 'primary' },
    },
    {
      action: 'PUBLISH_NOTICE',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete', 'screeningCommitteeCleared', 'boardSanctionsCleared', 'gazettePublished'],
      requiredChecklistStage: 'HQ_SCREENING',
      metadata: { label: 'Publish 21-Day Website Notice', variant: 'primary' },
    },
    {
      action: 'APPOINT',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: [ROLE_NAMES.GM_LRE],
      guards: ['eightGatesPass', 'medicalPassed', 'policeCleared', 'br02XorCleared'],
      metadata: { label: 'Execute Appointment & Allocate Job Serial', variant: 'primary' },
    },

    // ── Return Transitions (no guards on RETURN) ──
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.ACCEPTED,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Form-V Submitted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.ACCEPTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Accepted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      to: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit Verification', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Proposal Drafted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.AREA_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Area Verification', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.HQ_SCREENING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to HQ Screening', variant: 'warning' },
    },

    // ── Rejection Transitions (no guards on REJECT, BR-29 justification >= 20 chars) ──
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.ACCEPTED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
  ],
}
