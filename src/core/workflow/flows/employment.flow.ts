/**
 * src/core/workflow/flows/employment.flow.ts
 *
 * Statutory Land Loser Employment Application State Machine (9 states - DEC-56 / chk_app_state)
 * Module: EMPLOYMENT_APP
 *
 * Invariant: Operational logins are strictly UNIT, AREA, and HQ (L&RE) Officers and GM (L&RE).
 * Director Personnel, CMD, and Corporate Board are strictly OFFLINE with approvals tracked as Milestones.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

export const EMPLOYMENT_STATES = {
  POOLING: WORKFLOW_STAGE.POOLING,
  THRESHOLD_MET: WORKFLOW_STAGE.THRESHOLD_MET,
  FORM_V_SUBMITTED: WORKFLOW_STAGE.FORM_V_SUBMITTED,
  UNIT_VERIFICATION: WORKFLOW_STAGE.UNIT_VERIFICATION,
  AREA_VERIFICATION: WORKFLOW_STAGE.AREA_VERIFICATION,
  HQ_SCREENING: WORKFLOW_STAGE.HQ_SCREENING,
  WEBSITE_PUBLICATION: WORKFLOW_STAGE.WEBSITE_PUBLICATION,
  APPOINTED: WORKFLOW_STAGE.APPOINTED,
  REJECTED: WORKFLOW_STAGE.REJECTED,
} as const

export type EmploymentState = (typeof EMPLOYMENT_STATES)[keyof typeof EMPLOYMENT_STATES]

export const EMPLOYMENT_ALLOWED_TRANSITIONS: Record<EmploymentState, readonly EmploymentState[]> = {
  [EMPLOYMENT_STATES.POOLING]: [EMPLOYMENT_STATES.THRESHOLD_MET, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.THRESHOLD_MET]: [EMPLOYMENT_STATES.FORM_V_SUBMITTED, EMPLOYMENT_STATES.POOLING, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.FORM_V_SUBMITTED]: [EMPLOYMENT_STATES.UNIT_VERIFICATION, EMPLOYMENT_STATES.THRESHOLD_MET, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.UNIT_VERIFICATION]: [EMPLOYMENT_STATES.AREA_VERIFICATION, EMPLOYMENT_STATES.FORM_V_SUBMITTED, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.AREA_VERIFICATION]: [EMPLOYMENT_STATES.HQ_SCREENING, EMPLOYMENT_STATES.UNIT_VERIFICATION, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.HQ_SCREENING]: [EMPLOYMENT_STATES.WEBSITE_PUBLICATION, EMPLOYMENT_STATES.AREA_VERIFICATION, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.WEBSITE_PUBLICATION]: [EMPLOYMENT_STATES.APPOINTED, EMPLOYMENT_STATES.HQ_SCREENING, EMPLOYMENT_STATES.REJECTED],
  [EMPLOYMENT_STATES.APPOINTED]: [],
  [EMPLOYMENT_STATES.REJECTED]: [],
} as const

export const employmentFlow: FlowDefinition = {
  flowCode: 'EMPLOYMENT_APP',
  moduleCode: MODULE_CODES.EMPLOYMENT_APP,
  initialState: EMPLOYMENT_STATES.POOLING,
  states: {
    [EMPLOYMENT_STATES.POOLING]: {
      code: EMPLOYMENT_STATES.POOLING,
      label: 'Nominee Pooling',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [EMPLOYMENT_STATES.THRESHOLD_MET]: {
      code: EMPLOYMENT_STATES.THRESHOLD_MET,
      label: 'Acreage Threshold Met (>= 2.0000 ac)',
      assignedRole: ROLE_NAMES.LAND_CLERK,
    },
    [EMPLOYMENT_STATES.FORM_V_SUBMITTED]: {
      code: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      label: 'Form-V Nomination Applied',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
    },
    [EMPLOYMENT_STATES.UNIT_VERIFICATION]: {
      code: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      label: 'Colliery/Unit Verification & Scrutiny',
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
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.POOLING,
      to: EMPLOYMENT_STATES.THRESHOLD_MET,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Mark Threshold Met', variant: 'primary' },
    },
    {
      action: 'APPLY_FORM_V',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['formAUploaded'],
      metadata: { label: 'Submit Form-V Nomination', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['formAUploaded'],
      metadata: { label: 'Submit Form-V Nomination', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['oneJobPerPanCleared'],
      metadata: { label: 'Forward to Unit Verification', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.AREA_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'UNIT_VERIFICATION',
      metadata: { label: 'Forward to Area Screening Committee', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.HQ_SCREENING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_LAND_CELL_MEMBER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'AREA_SCRUTINY',
      metadata: { label: 'Forward to HQ 3-Member Committee', variant: 'primary' },
    },
    {
      action: 'PUBLISH_NOTICE',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'HQ_SANCTION',
      metadata: { label: 'Publish 21-Day Website Notice', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'HQ_SANCTION',
      metadata: { label: 'Publish 21-Day Website Notice', variant: 'primary' },
    },
    {
      action: 'APPOINT',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['eightGatesPass', 'medicalPassed', 'jobSerialAllocated'],
      metadata: { label: 'Execute Appointment & Allocate Job Serial', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['eightGatesPass', 'medicalPassed', 'jobSerialAllocated'],
      metadata: { label: 'Execute Appointment & Allocate Job Serial', variant: 'primary' },
    },

    // ── Return Transitions ──
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.POOLING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Nominee Pooling', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.THRESHOLD_MET,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Threshold Met', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Form-V Submitted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit Verification', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.AREA_VERIFICATION,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Area Screening', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.HQ_SCREENING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to HQ Screening', variant: 'warning' },
    },

    // ── Rejection Transitions ──
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.POOLING,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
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
