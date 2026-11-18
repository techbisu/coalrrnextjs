/**
 * src/core/workflow/flows/payrollDp.flow.ts
 *
 * Compensation Payroll State Machine: Expedited Direct Purchase (DP - Mode 6) Lifecycle.
 * Module: COMPENSATION_PAYROLL (Module 4) / Flow: COMPENSATION_PAYROLL_DP
 * Aligned with WORKFLOW_STATES SSoT and CIL Direct Purchase Guidelines.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import type { FlowDefinition } from '../spine/types'

export const PAYROLL_DP_STATES = {
  DRAFTING: WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.DRAFTING,
  APC_VETTING: WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.APC_VETTING,
  SANCTION_APPROVED: WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.SANCTION_APPROVED,
  PAYMENT_READY: WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.PAYMENT_READY,
  REJECTED: WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.REJECTED,
  // Backward compatibility alias
  DRAFT: WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.DRAFTING,
} as const

export type PayrollDpState = (typeof PAYROLL_DP_STATES)[keyof typeof PAYROLL_DP_STATES]

export const payrollDpFlow: FlowDefinition = {
  flowCode: 'COMPENSATION_PAYROLL_DP',
  moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
  initialState: PAYROLL_DP_STATES.DRAFTING,
  states: {
    [PAYROLL_DP_STATES.DRAFTING]: {
      code: PAYROLL_DP_STATES.DRAFTING,
      label: 'Draft Compensation Roll (Direct Purchase)',
      assignedRole: 'Surveyor',
      isInitial: true,
      phase_category: 'INITIAL',
    },
    [PAYROLL_DP_STATES.APC_VETTING]: {
      code: PAYROLL_DP_STATES.APC_VETTING,
      label: 'Area Purchase Committee (APC) Vetting',
      assignedRole: 'AreaRevenueOfficer',
      phase_category: 'VETTING',
    },
    [PAYROLL_DP_STATES.SANCTION_APPROVED]: {
      code: PAYROLL_DP_STATES.SANCTION_APPROVED,
      label: 'General Manager Sanction Approved',
      assignedRole: 'GeneralManager',
      phase_category: 'APPROVED',
    },
    [PAYROLL_DP_STATES.PAYMENT_READY]: {
      code: PAYROLL_DP_STATES.PAYMENT_READY,
      label: 'Payment Ready (AFM Disbursal Authorization)',
      assignedRole: 'AreaFinanceManager',
      isTerminal: true,
      phase_category: 'DISBURSEMENT',
    },
    [PAYROLL_DP_STATES.REJECTED]: {
      code: PAYROLL_DP_STATES.REJECTED,
      label: 'Direct Purchase Payroll Rejected',
      assignedRole: 'GeneralManager',
      isTerminal: true,
      phase_category: 'REJECTED',
    },
  },
  transitions: [
    // 1. Drafting -> ApcVetting
    {
      action: 'submit_apc',
      from: PAYROLL_DP_STATES.DRAFTING,
      to: PAYROLL_DP_STATES.APC_VETTING,
      requiredRoles: ['tier.unit_office', 'Surveyor', 'RevenueOfficer', 'LandClerk', 'ProjectOfficer', 'Admin'],
      guards: ['titleSearchCleared', 'checklistComplete'],
      metadata: { label: 'Submit for APC Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_DP_STATES.DRAFTING,
      to: PAYROLL_DP_STATES.APC_VETTING,
      requiredRoles: ['tier.unit_office', 'Surveyor', 'RevenueOfficer', 'LandClerk', 'ProjectOfficer', 'Admin'],
      guards: ['titleSearchCleared', 'checklistComplete'],
      metadata: { label: 'Submit for APC Vetting', variant: 'primary' },
    },

    // 2. ApcVetting -> SanctionApproved
    {
      action: 'approve_apc',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.SANCTION_APPROVED,
      requiredRoles: [
        'tier.area_office',
        'AreaRevenueOfficer',
        'AreaSurveyor',
        'AreaPlanningManager',
        'GeneralManager',
        'Admin',
      ],
      guards: ['apcMinutesAttached', 'checklistComplete'],
      metadata: { label: 'Approve APC & Sanction Rate', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.SANCTION_APPROVED,
      requiredRoles: [
        'tier.area_office',
        'AreaRevenueOfficer',
        'AreaSurveyor',
        'AreaPlanningManager',
        'GeneralManager',
        'Admin',
      ],
      guards: ['apcMinutesAttached', 'checklistComplete'],
      metadata: { label: 'Approve APC & Sanction Rate', variant: 'primary' },
    },

    // 3. SanctionApproved -> PaymentReady (Terminal milestone state for M4 DP)
    {
      action: 'mark_payment_ready',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.PAYMENT_READY,
      requiredRoles: ['tier.area_office', 'AreaFinanceManager', 'GeneralManager', 'Admin'],
      guards: ['deedExecuted', 'checklistComplete'],
      metadata: { label: 'Verify Deed & Authorize Disbursal', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.PAYMENT_READY,
      requiredRoles: ['tier.area_office', 'AreaFinanceManager', 'GeneralManager', 'Admin'],
      guards: ['deedExecuted', 'checklistComplete'],
      metadata: { label: 'Verify Deed & Authorize Disbursal', variant: 'primary' },
    },

    // 4. Returns (RETURN)
    {
      action: 'RETURN',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.DRAFTING,
      requiredRoles: ['tier.area_office', 'AreaRevenueOfficer', 'AreaSurveyor', 'AreaPlanningManager', 'Admin'],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.APC_VETTING,
      requiredRoles: ['tier.area_office', 'GeneralManager', 'AreaPlanningManager', 'Admin'],
      metadata: { label: 'Return to APC Vetting', variant: 'warning' },
    },

    // 5. Rejections (REJECT)
    {
      action: 'REJECT',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.REJECTED,
      requiredRoles: ['tier.area_office', 'AreaRevenueOfficer', 'AreaPlanningManager', 'GeneralManager', 'Admin'],
      metadata: { label: 'Reject Direct Purchase Payroll', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.REJECTED,
      requiredRoles: ['tier.area_office', 'GeneralManager', 'Admin'],
      metadata: { label: 'Reject Direct Purchase Payroll', variant: 'danger' },
    },
  ],
}
