/**
 * src/core/workflow/flows/disbursement.flow.ts
 *
 * Statutory Disbursement & Payout Order State Machine (7 states)
 * Module: DISBURSEMENT
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

export const DISBURSEMENT_STATES = {
  DRAFT: 'Draft',
  BATCH_GENERATED: 'BatchGenerated',
  PILLARS_CONVERGED: 'PillarsConverged',
  RELEASED: 'Released',
  SETTLED: 'Settled',
  REVERSED: 'Reversed',
  ARCHIVED: 'Archived',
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
      assignedRole: 'AccountsOfficer',
      isInitial: true,
    },
    [DISBURSEMENT_STATES.BATCH_GENERATED]: {
      code: DISBURSEMENT_STATES.BATCH_GENERATED,
      label: 'Payment Order Batch Formed',
      assignedRole: 'FinanceManager',
    },
    [DISBURSEMENT_STATES.PILLARS_CONVERGED]: {
      code: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      label: '4-Way Statutory Convergence Verified',
      assignedRole: 'FinanceManager',
    },
    [DISBURSEMENT_STATES.RELEASED]: {
      code: DISBURSEMENT_STATES.RELEASED,
      label: 'Funds Released to Bank Gateway',
      assignedRole: 'DirectorFinance',
    },
    [DISBURSEMENT_STATES.SETTLED]: {
      code: DISBURSEMENT_STATES.SETTLED,
      label: 'Account Reconciliation Settled',
      assignedRole: 'AccountsOfficer',
      isTerminal: true,
    },
    [DISBURSEMENT_STATES.REVERSED]: {
      code: DISBURSEMENT_STATES.REVERSED,
      label: 'Payment Instruction Reversed/Failed',
      assignedRole: 'FinanceManager',
    },
    [DISBURSEMENT_STATES.ARCHIVED]: {
      code: DISBURSEMENT_STATES.ARCHIVED,
      label: 'Audit Archived',
      assignedRole: 'Admin',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'GENERATE_BATCH',
      from: DISBURSEMENT_STATES.DRAFT,
      to: DISBURSEMENT_STATES.BATCH_GENERATED,
      requiredRoles: ['AccountsOfficer', 'FinanceManager', 'Admin'],
      metadata: { label: 'Compile Payment Batch', variant: 'primary' },
    },
    {
      action: 'VERIFY_CONVERGENCE',
      from: DISBURSEMENT_STATES.BATCH_GENERATED,
      to: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      requiredRoles: ['FinanceManager', 'Admin'],
      guards: ['pillarsConverged'],
      metadata: { label: 'Audit Convergence Gates', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      to: DISBURSEMENT_STATES.DRAFT,
      requiredRoles: ['FinanceManager', 'Admin'],
      metadata: { label: 'Return for Recalculation', variant: 'warning' },
    },
    {
      action: 'RELEASE_FUNDS',
      from: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      to: DISBURSEMENT_STATES.RELEASED,
      requiredRoles: ['DirectorFinance', 'FinanceManager', 'Admin'],
      metadata: { label: 'Authorize Bank Release', variant: 'primary' },
    },
    {
      action: 'SETTLE',
      from: DISBURSEMENT_STATES.RELEASED,
      to: DISBURSEMENT_STATES.SETTLED,
      requiredRoles: ['AccountsOfficer', 'FinanceManager', 'Admin'],
      metadata: { label: 'Confirm UTR Settlement', variant: 'primary' },
    },
    {
      action: 'REVERSE',
      from: DISBURSEMENT_STATES.RELEASED,
      to: DISBURSEMENT_STATES.REVERSED,
      requiredRoles: ['FinanceManager', 'DirectorFinance', 'Admin'],
      metadata: { label: 'Record Bank Failure / Reverse', variant: 'danger' },
    },
    {
      action: 'RETRY',
      from: DISBURSEMENT_STATES.REVERSED,
      to: DISBURSEMENT_STATES.BATCH_GENERATED,
      requiredRoles: ['FinanceManager', 'Admin'],
      metadata: { label: 'Re-batch for Payment', variant: 'primary' },
    },
    {
      action: 'ARCHIVE',
      from: DISBURSEMENT_STATES.SETTLED,
      to: DISBURSEMENT_STATES.ARCHIVED,
      requiredRoles: ['Admin'],
      metadata: { label: 'Archive Record', variant: 'secondary' },
    },
  ],
}
