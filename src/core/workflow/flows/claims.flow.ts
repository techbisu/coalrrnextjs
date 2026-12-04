/**
 * src/core/workflow/flows/claims.flow.ts
 *
 * Form-I Citizen Intake & Statutory Claims State Machine (8 states)
 * Module: FORM_I_CLAIM
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

export const CLAIMS_STATES = {
  DRAFT: 'DRAFT',
  CITIZEN_SUBMITTED: 'CITIZEN_SUBMITTED',
  TALLY_MATCHED: 'TALLY_MATCHED',
  TITLE_SCRUTINY_PENDING: 'TITLE_SCRUTINY_PENDING',
  INQUIRY_NOTICE_SERVED: 'INQUIRY_NOTICE_SERVED',
  INQUIRY_COMPLETED: 'INQUIRY_COMPLETED',
  APPROVED_FOR_COMPENSATION: 'APPROVED_FOR_COMPENSATION',
  DISPUTED: 'DISPUTED',
} as const

export type ClaimsState = (typeof CLAIMS_STATES)[keyof typeof CLAIMS_STATES]

export const claimsFlow: FlowDefinition = {
  flowCode: 'FORM_I_CLAIM',
  moduleCode: MODULE_CODES.FORM_I_CLAIM,
  initialState: CLAIMS_STATES.DRAFT,
  states: {
    [CLAIMS_STATES.DRAFT]: {
      code: CLAIMS_STATES.DRAFT,
      label: 'Draft Form-I Intake',
      assignedRole: ROLE_NAMES.CITIZEN,
      isInitial: true,
    },
    [CLAIMS_STATES.CITIZEN_SUBMITTED]: {
      code: CLAIMS_STATES.CITIZEN_SUBMITTED,
      label: 'Citizen Application Submitted',
      assignedRole: ROLE_NAMES.LAND_CLERK,
    },
    [CLAIMS_STATES.TALLY_MATCHED]: {
      code: CLAIMS_STATES.TALLY_MATCHED,
      label: 'RoR Khatian & Plot Tally Matched',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [CLAIMS_STATES.TITLE_SCRUTINY_PENDING]: {
      code: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      label: 'Encumbrance & Title Scrutiny Pending',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [CLAIMS_STATES.INQUIRY_NOTICE_SERVED]: {
      code: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      label: 'Form 2 Inquiry Notice Served',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [CLAIMS_STATES.INQUIRY_COMPLETED]: {
      code: CLAIMS_STATES.INQUIRY_COMPLETED,
      label: 'On-Spot Competent Authority Hearing Completed',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [CLAIMS_STATES.APPROVED_FOR_COMPENSATION]: {
      code: CLAIMS_STATES.APPROVED_FOR_COMPENSATION,
      label: 'Claim Admitted for Award Disbursement',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
      isTerminal: true,
    },
    [CLAIMS_STATES.DISPUTED]: {
      code: CLAIMS_STATES.DISPUTED,
      label: 'Title In Dispute / Referred to Authority',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'SUBMIT_CITIZEN',
      from: CLAIMS_STATES.DRAFT,
      to: CLAIMS_STATES.CITIZEN_SUBMITTED,
      requiredRoles: [ROLE_NAMES.CITIZEN, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.UNIT_DEO, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Form-I Claim', variant: 'primary' },
    },
    {
      action: 'TALLY_MATCH',
      from: CLAIMS_STATES.CITIZEN_SUBMITTED,
      to: CLAIMS_STATES.TALLY_MATCHED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Match RoR Khatian & Plots', variant: 'primary' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.CITIZEN_SUBMITTED,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Flag Title Dispute', variant: 'danger' },
    },
    {
      action: 'SCRUTINIZE_TITLE',
      from: CLAIMS_STATES.TALLY_MATCHED,
      to: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Initiate Title Scrutiny', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      to: CLAIMS_STATES.CITIZEN_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for Missing Documents', variant: 'warning' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Refer to Land Acquisition Tribunal', variant: 'danger' },
    },
    {
      action: 'SERVE_INQUIRY',
      from: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      to: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Issue Hearing Notice', variant: 'primary' },
    },
    {
      action: 'COMPLETE_INQUIRY',
      from: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      to: CLAIMS_STATES.INQUIRY_COMPLETED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Record Hearing Findings', variant: 'primary' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Contested Title During Inquiry', variant: 'danger' },
    },
    {
      action: 'APPROVE_COMPENSATION',
      from: CLAIMS_STATES.INQUIRY_COMPLETED,
      to: CLAIMS_STATES.APPROVED_FOR_COMPENSATION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Admit for Compensation Award', variant: 'primary' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.INQUIRY_COMPLETED,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Refer Disputed Award', variant: 'danger' },
    },
  ],
}
