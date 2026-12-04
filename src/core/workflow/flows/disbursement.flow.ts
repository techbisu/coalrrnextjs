/**
 * src/core/workflow/flows/disbursement.flow.ts
 *
 * Statutory Disbursement & Payout Order State Machine (7 states)
 * Module: DISBURSEMENT
 * Aligned with ADR DEC-56 (No Apex Corporate Roles in In-App Flow)
 * and unified with disbursement.config.ts / WORKFLOW_STATES SSoT.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

export const DISBURSEMENT_STATES = {
  DRAFT: WORKFLOW_STAGE.DRAFTING,
  CONVERGENCE_VERIFIED: WORKFLOW_STAGE.CONVERGENCE_VERIFIED,
  FINANCE_APPROVED: WORKFLOW_STAGE.FINANCE_APPROVED,
  RELEASED: WORKFLOW_STAGE.RELEASED,
  SETTLED: WORKFLOW_STAGE.SETTLED,
  RECONCILED: WORKFLOW_STAGE.RECONCILED,
  FAILED_EXECUTION: WORKFLOW_STAGE.FAILED_EXECUTION,

  // Backward compatibility aliases
  BATCH_GENERATED: WORKFLOW_STAGE.DRAFTING,
  PILLARS_CONVERGED: WORKFLOW_STAGE.CONVERGENCE_VERIFIED,
  REVERSED: WORKFLOW_STAGE.FAILED_EXECUTION,
  ARCHIVED: WORKFLOW_STAGE.RECONCILED,
} as const

export type DisbursementState = (typeof DISBURSEMENT_STATES)[keyof typeof DISBURSEMENT_STATES]

export const disbursementFlow: FlowDefinition = {
  flowCode: 'DISBURSEMENT',
  moduleCode: MODULE_CODES.DISBURSEMENT,
  initialState: DISBURSEMENT_STATES.DRAFT,
  states: {
    [DISBURSEMENT_STATES.DRAFT]: {
      code: DISBURSEMENT_STATES.DRAFT,
      label: 'Draft Payout Batch',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
      isInitial: true,
    },
    [DISBURSEMENT_STATES.CONVERGENCE_VERIFIED]: {
      code: DISBURSEMENT_STATES.CONVERGENCE_VERIFIED,
      label: '4-Way Statutory Convergence Verified',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    },
    [DISBURSEMENT_STATES.FINANCE_APPROVED]: {
      code: DISBURSEMENT_STATES.FINANCE_APPROVED,
      label: 'Finance Concurrence Granted',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    },
    [DISBURSEMENT_STATES.RELEASED]: {
      code: DISBURSEMENT_STATES.RELEASED,
      label: 'Funds Released to Bank Gateway',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    },
    [DISBURSEMENT_STATES.SETTLED]: {
      code: DISBURSEMENT_STATES.SETTLED,
      label: 'Account Reconciliation Settled',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    },
    [DISBURSEMENT_STATES.RECONCILED]: {
      code: DISBURSEMENT_STATES.RECONCILED,
      label: 'Audit Reconciled & Form-D Archived',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
      isTerminal: true,
      sealRequired: true,
    },
    [DISBURSEMENT_STATES.FAILED_EXECUTION]: {
      code: DISBURSEMENT_STATES.FAILED_EXECUTION,
      label: 'Payment Instruction Reversed/Failed',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
    },
  },
  transitions: [
    {
      action: 'VERIFY_CONVERGENCE',
      from: DISBURSEMENT_STATES.DRAFT,
      to: DISBURSEMENT_STATES.CONVERGENCE_VERIFIED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pillarsConverged'],
      metadata: { label: 'Audit Convergence Gates', variant: 'primary' },
    },
    {
      action: 'GENERATE_BATCH',
      from: DISBURSEMENT_STATES.DRAFT,
      to: DISBURSEMENT_STATES.CONVERGENCE_VERIFIED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Compile Payment Batch', variant: 'primary' },
    },
    {
      action: 'APPROVE_FINANCE',
      from: DISBURSEMENT_STATES.CONVERGENCE_VERIFIED,
      to: DISBURSEMENT_STATES.FINANCE_APPROVED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Approve Payment Batch', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: DISBURSEMENT_STATES.CONVERGENCE_VERIFIED,
      to: DISBURSEMENT_STATES.DRAFT,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for Recalculation', variant: 'warning' },
    },
    {
      action: 'RELEASE_FUNDS',
      from: DISBURSEMENT_STATES.FINANCE_APPROVED,
      to: DISBURSEMENT_STATES.RELEASED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pillarsConverged', 'beneficiaryAccountVerified', 'documentsSigned'],
      requiredSignatures: [
        {
          templateCode: DOCUMENT_TEMPLATES.DISBURSEMENT_ORDER,
          stage: DISBURSEMENT_STATES.FINANCE_APPROVED,
        },
      ],
      metadata: { label: 'Authorize Bank Release', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: DISBURSEMENT_STATES.FINANCE_APPROVED,
      to: DISBURSEMENT_STATES.DRAFT,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Finance Return to Draft', variant: 'warning' },
    },
    {
      action: 'SETTLE',
      from: DISBURSEMENT_STATES.RELEASED,
      to: DISBURSEMENT_STATES.SETTLED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Confirm UTR Settlement', variant: 'primary' },
    },
    {
      action: 'REVERSE',
      from: DISBURSEMENT_STATES.RELEASED,
      to: DISBURSEMENT_STATES.FAILED_EXECUTION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Record Bank Failure / Reverse', variant: 'danger' },
    },
    {
      action: 'FAIL_EXECUTION',
      from: DISBURSEMENT_STATES.RELEASED,
      to: DISBURSEMENT_STATES.FAILED_EXECUTION,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Mark Payment Execution Failed', variant: 'danger' },
    },
    {
      action: 'RECONCILE',
      from: DISBURSEMENT_STATES.SETTLED,
      to: DISBURSEMENT_STATES.RECONCILED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reconcile Bank Scroll', variant: 'primary' },
    },
    {
      action: 'ARCHIVE',
      from: DISBURSEMENT_STATES.SETTLED,
      to: DISBURSEMENT_STATES.RECONCILED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Archive Record', variant: 'secondary' },
    },
    {
      action: 'RETRY',
      from: DISBURSEMENT_STATES.FAILED_EXECUTION,
      to: DISBURSEMENT_STATES.DRAFT,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Re-batch for Payment', variant: 'primary' },
    },
    {
      action: 'RETRY_APPROVAL',
      from: DISBURSEMENT_STATES.FAILED_EXECUTION,
      to: DISBURSEMENT_STATES.FINANCE_APPROVED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Re-submit for Finance Approval', variant: 'primary' },
    },
  ],
}
