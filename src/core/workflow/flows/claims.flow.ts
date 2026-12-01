/**
 * src/core/workflow/flows/claims.flow.ts
 *
 * Form-I Citizen Intake & Statutory Claims State Machine (8 states)
 * Module: FORM_I_CLAIM
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

export const CLAIMS_STATES = {
  DRAFT: WORKFLOW_STAGE.DRAFTING,
  CITIZEN_SUBMITTED: WORKFLOW_STAGE.DRAFTING,
  TALLY_MATCHED: WORKFLOW_STAGE.SUBMITTED,
  TITLE_SCRUTINY_PENDING: WORKFLOW_STAGE.SUBMITTED,
  INQUIRY_NOTICE_SERVED: WORKFLOW_STAGE.SUBMITTED,
  INQUIRY_COMPLETED: WORKFLOW_STAGE.SUBMITTED,
  APPROVED_FOR_COMPENSATION: WORKFLOW_STAGE.SUBMITTED,
  DISPUTED: WORKFLOW_STAGE.REJECTED,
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
      assignedRole: 'Citizen',
      isInitial: true,
    },
    [CLAIMS_STATES.CITIZEN_SUBMITTED]: {
      code: CLAIMS_STATES.CITIZEN_SUBMITTED,
      label: 'Citizen Application Submitted',
      assignedRole: 'LiaisonOfficer',
    },
    [CLAIMS_STATES.TALLY_MATCHED]: {
      code: CLAIMS_STATES.TALLY_MATCHED,
      label: 'RoR Khatian & Plot Tally Matched',
      assignedRole: 'RevenueOfficer',
    },
    [CLAIMS_STATES.TITLE_SCRUTINY_PENDING]: {
      code: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      label: 'Encumbrance & Title Scrutiny Pending',
      assignedRole: 'LegalOfficer',
    },
    [CLAIMS_STATES.INQUIRY_NOTICE_SERVED]: {
      code: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      label: 'Form 2 Inquiry Notice Served',
      assignedRole: 'RevenueOfficer',
    },
    [CLAIMS_STATES.INQUIRY_COMPLETED]: {
      code: CLAIMS_STATES.INQUIRY_COMPLETED,
      label: 'On-Spot Competent Authority Hearing Completed',
      assignedRole: 'CompetentAuthority',
    },
    [CLAIMS_STATES.APPROVED_FOR_COMPENSATION]: {
      code: CLAIMS_STATES.APPROVED_FOR_COMPENSATION,
      label: 'Claim Admitted for Award Disbursement',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
    [CLAIMS_STATES.DISPUTED]: {
      code: CLAIMS_STATES.DISPUTED,
      label: 'Title In Dispute / Referred to Authority',
      assignedRole: 'LegalOfficer',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'SUBMIT_CITIZEN',
      from: CLAIMS_STATES.DRAFT,
      to: CLAIMS_STATES.CITIZEN_SUBMITTED,
      requiredRoles: ['Citizen', 'LiaisonOfficer', 'Admin'],
      metadata: { label: 'Submit Form-I Claim', variant: 'primary' },
    },
    {
      action: 'TALLY_MATCH',
      from: CLAIMS_STATES.CITIZEN_SUBMITTED,
      to: CLAIMS_STATES.TALLY_MATCHED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      metadata: { label: 'Match RoR Khatian & Plots', variant: 'primary' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.CITIZEN_SUBMITTED,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: ['RevenueOfficer', 'LegalOfficer', 'Admin'],
      metadata: { label: 'Flag Title Dispute', variant: 'danger' },
    },
    {
      action: 'SCRUTINIZE_TITLE',
      from: CLAIMS_STATES.TALLY_MATCHED,
      to: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      requiredRoles: ['LegalOfficer', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Initiate Title Scrutiny', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      to: CLAIMS_STATES.CITIZEN_SUBMITTED,
      requiredRoles: ['LegalOfficer', 'Admin'],
      metadata: { label: 'Return for Missing Documents', variant: 'warning' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: ['LegalOfficer', 'Admin'],
      metadata: { label: 'Refer to Land Acquisition Tribunal', variant: 'danger' },
    },
    {
      action: 'SERVE_INQUIRY',
      from: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      to: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      metadata: { label: 'Issue Hearing Notice', variant: 'primary' },
    },
    {
      action: 'COMPLETE_INQUIRY',
      from: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      to: CLAIMS_STATES.INQUIRY_COMPLETED,
      requiredRoles: ['CompetentAuthority', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Record Hearing Findings', variant: 'primary' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.INQUIRY_NOTICE_SERVED,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: ['CompetentAuthority', 'Admin'],
      metadata: { label: 'Contested Title During Inquiry', variant: 'danger' },
    },
    {
      action: 'APPROVE_COMPENSATION',
      from: CLAIMS_STATES.INQUIRY_COMPLETED,
      to: CLAIMS_STATES.APPROVED_FOR_COMPENSATION,
      requiredRoles: ['GeneralManager', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Admit for Compensation Award', variant: 'primary' },
    },
    {
      action: 'DISPUTE',
      from: CLAIMS_STATES.INQUIRY_COMPLETED,
      to: CLAIMS_STATES.DISPUTED,
      requiredRoles: ['CompetentAuthority', 'GeneralManager', 'Admin'],
      metadata: { label: 'Refer Disputed Award', variant: 'danger' },
    },
  ],
}
