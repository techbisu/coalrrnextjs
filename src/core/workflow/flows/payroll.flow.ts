/**
 * src/core/workflow/flows/payroll.flow.ts
 *
 * Compensation Payroll State Machine (10 states)
 * Module: COMPENSATION_PAYROLL
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

export const PAYROLL_STATES = {
  DRAFT: 'Draft',
  LINE_CALCULATED: 'LineCalculated',
  AWARD_VERIFIED: 'AwardVerified',
  LEGAL_SCRUTINY_CLEARED: 'LegalScrutinyCleared',
  ANTI_DUPLICATION_SIGNED: 'AntiDuplicationSigned',
  DESK_APPROVED: 'DeskApproved',
  BATCH_FORMED: 'BatchFormed',
  TRANSMITTED_BANK: 'TransmittedBank',
  PAID_DISBURSED: 'PaidDisbursed',
  CLOSED: 'Closed',
} as const

export type PayrollState = (typeof PAYROLL_STATES)[keyof typeof PAYROLL_STATES]

export const payrollFlow: FlowDefinition = {
  flowCode: 'COMPENSATION_PAYROLL',
  moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
  initialState: PAYROLL_STATES.DRAFT,
  states: {
    [PAYROLL_STATES.DRAFT]: {
      code: PAYROLL_STATES.DRAFT,
      label: 'Draft Compensation Roll',
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [PAYROLL_STATES.LINE_CALCULATED]: {
      code: PAYROLL_STATES.LINE_CALCULATED,
      label: 'Entitlements & Multipliers Calculated',
      assignedRole: 'RevenueOfficer',
    },
    [PAYROLL_STATES.AWARD_VERIFIED]: {
      code: PAYROLL_STATES.AWARD_VERIFIED,
      label: 'Award Cross-Verification Completed',
      assignedRole: 'ProjectOfficer',
    },
    [PAYROLL_STATES.LEGAL_SCRUTINY_CLEARED]: {
      code: PAYROLL_STATES.LEGAL_SCRUTINY_CLEARED,
      label: 'Legal Scrutiny & Clearances Cleared',
      assignedRole: 'LegalOfficer',
    },
    [PAYROLL_STATES.ANTI_DUPLICATION_SIGNED]: {
      code: PAYROLL_STATES.ANTI_DUPLICATION_SIGNED,
      label: 'Anti-Duplication Affidavit Signed',
      assignedRole: 'RevenueOfficer',
    },
    [PAYROLL_STATES.DESK_APPROVED]: {
      code: PAYROLL_STATES.DESK_APPROVED,
      label: 'Desk Officer Sanction Approved',
      assignedRole: 'GeneralManager',
    },
    [PAYROLL_STATES.BATCH_FORMED]: {
      code: PAYROLL_STATES.BATCH_FORMED,
      label: 'Electronic Bank Batch Formed',
      assignedRole: 'FinanceManager',
    },
    [PAYROLL_STATES.TRANSMITTED_BANK]: {
      code: PAYROLL_STATES.TRANSMITTED_BANK,
      label: 'Transmitted to Host Bank Gateway',
      assignedRole: 'DirectorFinance',
    },
    [PAYROLL_STATES.PAID_DISBURSED]: {
      code: PAYROLL_STATES.PAID_DISBURSED,
      label: 'Funds Disbursed to Awardees',
      assignedRole: 'AccountsOfficer',
    },
    [PAYROLL_STATES.CLOSED]: {
      code: PAYROLL_STATES.CLOSED,
      label: 'Payroll Ledger Formally Closed',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'CALCULATE_LINES',
      from: PAYROLL_STATES.DRAFT,
      to: PAYROLL_STATES.LINE_CALCULATED,
      requiredRoles: ['Surveyor', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Compute Entitlements', variant: 'primary' },
    },
    {
      action: 'VERIFY_AWARD',
      from: PAYROLL_STATES.LINE_CALCULATED,
      to: PAYROLL_STATES.AWARD_VERIFIED,
      requiredRoles: ['RevenueOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Verify Award Lines', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_STATES.AWARD_VERIFIED,
      to: PAYROLL_STATES.DRAFT,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Return for Recalculation', variant: 'warning' },
    },
    {
      action: 'CLEAR_LEGAL',
      from: PAYROLL_STATES.AWARD_VERIFIED,
      to: PAYROLL_STATES.LEGAL_SCRUTINY_CLEARED,
      requiredRoles: ['LegalOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Clear Legal Scrutiny', variant: 'primary' },
    },
    {
      action: 'SIGN_ANTI_DUPLICATION',
      from: PAYROLL_STATES.LEGAL_SCRUTINY_CLEARED,
      to: PAYROLL_STATES.ANTI_DUPLICATION_SIGNED,
      requiredRoles: ['RevenueOfficer', 'ProjectOfficer', 'Admin'],
      guards: ['antiDuplicationSigned'],
      metadata: { label: 'Sign Anti-Duplication', variant: 'primary' },
    },
    {
      action: 'DESK_APPROVE',
      from: PAYROLL_STATES.ANTI_DUPLICATION_SIGNED,
      to: PAYROLL_STATES.DESK_APPROVED,
      requiredRoles: ['GeneralManager', 'DirectorFinance', 'Admin'],
      metadata: { label: 'Sanction Desk Approval', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_STATES.DESK_APPROVED,
      to: PAYROLL_STATES.LINE_CALCULATED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Return to Line Calculation', variant: 'warning' },
    },
    {
      action: 'FORM_BATCH',
      from: PAYROLL_STATES.DESK_APPROVED,
      to: PAYROLL_STATES.BATCH_FORMED,
      requiredRoles: ['FinanceManager', 'Admin'],
      metadata: { label: 'Form Payment Batch', variant: 'primary' },
    },
    {
      action: 'TRANSMIT_BANK',
      from: PAYROLL_STATES.BATCH_FORMED,
      to: PAYROLL_STATES.TRANSMITTED_BANK,
      requiredRoles: ['DirectorFinance', 'FinanceManager', 'Admin'],
      metadata: { label: 'Transmit to Bank', variant: 'primary' },
    },
    {
      action: 'DISBURSE',
      from: PAYROLL_STATES.TRANSMITTED_BANK,
      to: PAYROLL_STATES.PAID_DISBURSED,
      requiredRoles: ['AccountsOfficer', 'FinanceManager', 'Admin'],
      metadata: { label: 'Confirm Disbursement', variant: 'primary' },
    },
    {
      action: 'CLOSE',
      from: PAYROLL_STATES.PAID_DISBURSED,
      to: PAYROLL_STATES.CLOSED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Formally Close Payroll', variant: 'secondary' },
    },
  ],
}
