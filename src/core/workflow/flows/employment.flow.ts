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
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [EMPLOYMENT_STATES.THRESHOLD_MET]: {
      code: EMPLOYMENT_STATES.THRESHOLD_MET,
      label: 'Acreage Threshold Met (>= 2.0000 ac)',
      assignedRole: 'LandClerk',
    },
    [EMPLOYMENT_STATES.FORM_V_SUBMITTED]: {
      code: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      label: 'Form-V Nomination Applied',
      assignedRole: 'CollieryManager',
    },
    [EMPLOYMENT_STATES.UNIT_VERIFICATION]: {
      code: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      label: 'Colliery/Unit Verification & Scrutiny',
      assignedRole: 'CollieryManager',
    },
    [EMPLOYMENT_STATES.AREA_VERIFICATION]: {
      code: EMPLOYMENT_STATES.AREA_VERIFICATION,
      label: 'Area Land Cell & Screening Committee',
      assignedRole: 'AreaLandOfficer',
    },
    [EMPLOYMENT_STATES.HQ_SCREENING]: {
      code: EMPLOYMENT_STATES.HQ_SCREENING,
      label: 'HQ 3-Member Committee & Synopsis',
      assignedRole: 'HQPersonnelOfficer',
    },
    [EMPLOYMENT_STATES.WEBSITE_PUBLICATION]: {
      code: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      label: '21-Day Website Publication Notice',
      assignedRole: 'GM_LRE',
    },
    [EMPLOYMENT_STATES.APPOINTED]: {
      code: EMPLOYMENT_STATES.APPOINTED,
      label: 'Appointment Executed & Job Serial Allocated',
      assignedRole: 'GM_LRE',
      isTerminal: true,
    },
    [EMPLOYMENT_STATES.REJECTED]: {
      code: EMPLOYMENT_STATES.REJECTED,
      label: 'Application Disqualified or Rejected',
      assignedRole: 'GM_LRE',
      isTerminal: true,
    },
  },
  transitions: [
    // ── Forward Transitions ──
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.POOLING,
      to: EMPLOYMENT_STATES.THRESHOLD_MET,
      requiredRoles: ['Surveyor', 'LandClerk', 'Admin'],
      metadata: { label: 'Mark Threshold Met', variant: 'primary' },
    },
    {
      action: 'APPLY_FORM_V',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: ['LandClerk', 'CollieryManager', 'Admin'],
      guards: ['formAUploaded'],
      metadata: { label: 'Submit Form-V Nomination', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: ['LandClerk', 'CollieryManager', 'Admin'],
      guards: ['formAUploaded'],
      metadata: { label: 'Submit Form-V Nomination', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      requiredRoles: ['LandClerk', 'CollieryManager', 'Admin'],
      guards: ['oneJobPerPanCleared'],
      metadata: { label: 'Forward to Unit Verification', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.AREA_VERIFICATION,
      requiredRoles: ['CollieryManager', 'Admin'],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'UNIT_VERIFICATION',
      metadata: { label: 'Forward to Area Screening Committee', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.HQ_SCREENING,
      requiredRoles: ['AreaLandOfficer', 'AreaPersonnelManager', 'Admin'],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'AREA_SCRUTINY',
      metadata: { label: 'Forward to HQ 3-Member Committee', variant: 'primary' },
    },
    {
      action: 'PUBLISH_NOTICE',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      requiredRoles: ['HQPersonnelOfficer', 'HQLandOfficer', 'GM_LRE', 'Admin'],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'HQ_SANCTION',
      metadata: { label: 'Publish 21-Day Website Notice', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      requiredRoles: ['HQPersonnelOfficer', 'HQLandOfficer', 'GM_LRE', 'Admin'],
      guards: ['checklistComplete'],
      requiredChecklistStage: 'HQ_SANCTION',
      metadata: { label: 'Publish 21-Day Website Notice', variant: 'primary' },
    },
    {
      action: 'APPOINT',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: ['GM_LRE', 'Admin'],
      guards: ['eightGatesPass', 'medicalPassed', 'jobSerialAllocated'],
      metadata: { label: 'Execute Appointment & Allocate Job Serial', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: ['GM_LRE', 'Admin'],
      guards: ['eightGatesPass', 'medicalPassed', 'jobSerialAllocated'],
      metadata: { label: 'Execute Appointment & Allocate Job Serial', variant: 'primary' },
    },

    // ── Return Transitions ──
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.POOLING,
      requiredRoles: ['Surveyor', 'LandClerk', 'Admin'],
      metadata: { label: 'Return to Nominee Pooling', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.THRESHOLD_MET,
      requiredRoles: ['LandClerk', 'CollieryManager', 'Admin'],
      metadata: { label: 'Return to Threshold Met', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      requiredRoles: ['CollieryManager', 'Admin'],
      metadata: { label: 'Return to Form-V Submitted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      requiredRoles: ['AreaLandOfficer', 'AreaPersonnelManager', 'Admin'],
      metadata: { label: 'Return to Unit Verification', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.AREA_VERIFICATION,
      requiredRoles: ['HQPersonnelOfficer', 'GM_LRE', 'Admin'],
      metadata: { label: 'Return to Area Screening', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.HQ_SCREENING,
      requiredRoles: ['GM_LRE', 'Admin'],
      metadata: { label: 'Return to HQ Screening', variant: 'warning' },
    },

    // ── Rejection Transitions ──
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.POOLING,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['Surveyor', 'LandClerk', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.THRESHOLD_MET,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['LandClerk', 'CollieryManager', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['LandClerk', 'CollieryManager', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['CollieryManager', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.AREA_VERIFICATION,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['AreaPersonnelManager', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.HQ_SCREENING,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['GM_LRE', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['GM_LRE', 'Admin'],
      metadata: { label: 'Reject Application', variant: 'danger' },
    },
  ],
}
