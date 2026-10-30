/**
 * src/core/workflow/flows/possession.flow.ts
 *
 * Physical Possession & Geodesic Handover State Machine (9 states)
 * Module: POSSESSION
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

export const POSSESSION_STATES = {
  PENDING_SURVEY: 'PendingSurvey',
  SURVEY_SCHEDULED: 'SurveyScheduled',
  PILLARS_ERECTED: 'PillarsErected',
  GEODESIC_VALIDATED: 'GeodesicValidated',
  JOINT_INSPECTION_PENDING: 'JointInspectionPending',
  SIGNED_COLLECTOR: 'SignedCollector',
  SIGNED_PROJECT_OFFICER: 'SignedProjectOfficer',
  SIGNED_LOCKED: 'SignedLocked',
  SUPERSEDED: 'Superseded',
} as const

export type PossessionState = (typeof POSSESSION_STATES)[keyof typeof POSSESSION_STATES]

export const possessionFlow: FlowDefinition = {
  flowCode: 'POSSESSION',
  moduleCode: MODULE_CODES.POSSESSION,
  initialState: POSSESSION_STATES.PENDING_SURVEY,
  states: {
    [POSSESSION_STATES.PENDING_SURVEY]: {
      code: POSSESSION_STATES.PENDING_SURVEY,
      label: 'Demarcation Survey Pending',
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [POSSESSION_STATES.SURVEY_SCHEDULED]: {
      code: POSSESSION_STATES.SURVEY_SCHEDULED,
      label: 'Joint Survey Scheduled',
      assignedRole: 'Surveyor',
    },
    [POSSESSION_STATES.PILLARS_ERECTED]: {
      code: POSSESSION_STATES.PILLARS_ERECTED,
      label: 'Boundary Pillars Erected',
      assignedRole: 'FieldOfficer',
    },
    [POSSESSION_STATES.GEODESIC_VALIDATED]: {
      code: POSSESSION_STATES.GEODESIC_VALIDATED,
      label: 'DGPS Geodesic Polygon Validated',
      assignedRole: 'Surveyor',
    },
    [POSSESSION_STATES.JOINT_INSPECTION_PENDING]: {
      code: POSSESSION_STATES.JOINT_INSPECTION_PENDING,
      label: 'Joint Inspection Certificate Pending',
      assignedRole: 'RevenueOfficer',
    },
    [POSSESSION_STATES.SIGNED_COLLECTOR]: {
      code: POSSESSION_STATES.SIGNED_COLLECTOR,
      label: 'Form-IV Signed by District Collector',
      assignedRole: 'DistrictCollector',
    },
    [POSSESSION_STATES.SIGNED_PROJECT_OFFICER]: {
      code: POSSESSION_STATES.SIGNED_PROJECT_OFFICER,
      label: 'Form-IV Counter-Signed by Project Officer',
      assignedRole: 'ProjectOfficer',
    },
    [POSSESSION_STATES.SIGNED_LOCKED]: {
      code: POSSESSION_STATES.SIGNED_LOCKED,
      label: 'Possession Sealed & Locked',
      assignedRole: 'ProjectOfficer',
      isTerminal: true,
    },
    [POSSESSION_STATES.SUPERSEDED]: {
      code: POSSESSION_STATES.SUPERSEDED,
      label: 'Possession Record Superseded',
      assignedRole: 'Admin',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'SCHEDULE_SURVEY',
      from: POSSESSION_STATES.PENDING_SURVEY,
      to: POSSESSION_STATES.SURVEY_SCHEDULED,
      requiredRoles: ['Surveyor', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Schedule Joint Demarcation', variant: 'primary' },
    },
    {
      action: 'CONFIRM_PILLARS',
      from: POSSESSION_STATES.SURVEY_SCHEDULED,
      to: POSSESSION_STATES.PILLARS_ERECTED,
      requiredRoles: ['Surveyor', 'FieldOfficer', 'Admin'],
      metadata: { label: 'Confirm Pillar Erection', variant: 'primary' },
    },
    {
      action: 'VALIDATE_GEODESIC',
      from: POSSESSION_STATES.PILLARS_ERECTED,
      to: POSSESSION_STATES.GEODESIC_VALIDATED,
      requiredRoles: ['Surveyor', 'Admin'],
      guards: ['geodesicValidated'],
      metadata: { label: 'Validate Boundary Polygon', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: POSSESSION_STATES.GEODESIC_VALIDATED,
      to: POSSESSION_STATES.SURVEY_SCHEDULED,
      requiredRoles: ['Surveyor', 'Admin'],
      metadata: { label: 'Re-Schedule Demarcation', variant: 'warning' },
    },
    {
      action: 'REQUEST_INSPECTION',
      from: POSSESSION_STATES.GEODESIC_VALIDATED,
      to: POSSESSION_STATES.JOINT_INSPECTION_PENDING,
      requiredRoles: ['Surveyor', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Issue Joint Inspection Notice', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: POSSESSION_STATES.JOINT_INSPECTION_PENDING,
      to: POSSESSION_STATES.PILLARS_ERECTED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      metadata: { label: 'Reject Boundary Demarcation', variant: 'danger' },
    },
    {
      action: 'SIGN_COLLECTOR',
      from: POSSESSION_STATES.JOINT_INSPECTION_PENDING,
      to: POSSESSION_STATES.SIGNED_COLLECTOR,
      requiredRoles: ['DistrictCollector', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Collector Attestation', variant: 'primary' },
    },
    {
      action: 'SIGN_PO',
      from: POSSESSION_STATES.SIGNED_COLLECTOR,
      to: POSSESSION_STATES.SIGNED_PROJECT_OFFICER,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Project Officer Attestation', variant: 'primary' },
    },
    {
      action: 'LOCK_POSSESSION',
      from: POSSESSION_STATES.SIGNED_PROJECT_OFFICER,
      to: POSSESSION_STATES.SIGNED_LOCKED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      guards: ['documentsSigned'],
      metadata: { label: 'Lock Possession Record', variant: 'primary' },
    },
    {
      action: 'SUPERSEDE',
      from: POSSESSION_STATES.SIGNED_LOCKED,
      to: POSSESSION_STATES.SUPERSEDED,
      requiredRoles: ['Admin', 'ProjectOfficer'],
      metadata: { label: 'Supersede Record', variant: 'danger' },
    },
  ],
}
