/**
 * src/core/workflow/flows/payrollDp.flow.ts
 *
 * Compensation Payroll State Machine: Expedited Direct Purchase (DP - Mode 6) Lifecycle.
 * Module: COMPENSATION_PAYROLL (Module 4) / Flow: COMPENSATION_PAYROLL_DP
 * Aligned with WORKFLOW_STATES SSoT and CIL Direct Purchase Guidelines.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

export const PAYROLL_DP_STATES = {
  DRAFTING: WORKFLOW_STAGE.DRAFTING,
  APC_VETTING: WORKFLOW_STAGE.APC_VETTING,
  SANCTION_APPROVED: WORKFLOW_STAGE.SANCTION_APPROVED,
  PAYMENT_READY: WORKFLOW_STAGE.PAYMENT_READY,
  REJECTED: WORKFLOW_STAGE.REJECTED,
  // Backward compatibility alias
  DRAFT: WORKFLOW_STAGE.DRAFTING,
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
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
      phase_category: 'INITIAL',
    },
    [PAYROLL_DP_STATES.APC_VETTING]: {
      code: PAYROLL_DP_STATES.APC_VETTING,
      label: 'Area Purchase Committee (APC) Vetting',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
      phase_category: 'VETTING',
    },
    [PAYROLL_DP_STATES.SANCTION_APPROVED]: {
      code: PAYROLL_DP_STATES.SANCTION_APPROVED,
      label: 'General Manager Sanction Approved',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
      phase_category: 'APPROVED',
    },
    [PAYROLL_DP_STATES.PAYMENT_READY]: {
      code: PAYROLL_DP_STATES.PAYMENT_READY,
      label: 'Payment Ready (AFM Disbursal Authorization)',
      assignedRole: ROLE_NAMES.AREA_FINANCE_MANAGER,
      isTerminal: true,
      phase_category: 'DISBURSEMENT',
    },
    [PAYROLL_DP_STATES.REJECTED]: {
      code: PAYROLL_DP_STATES.REJECTED,
      label: 'Direct Purchase Payroll Rejected',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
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
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['titleSearchCleared', 'checklistComplete'],
      metadata: { label: 'Submit for APC Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_DP_STATES.DRAFTING,
      to: PAYROLL_DP_STATES.APC_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['titleSearchCleared', 'checklistComplete'],
      metadata: { label: 'Submit for APC Vetting', variant: 'primary' },
    },

    // 2. ApcVetting -> SanctionApproved
    {
      action: 'approve_apc',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.SANCTION_APPROVED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_LAND_CELL_MEMBER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['apcMinutesAttached', 'checklistComplete'],
      metadata: { label: 'Approve APC & Sanction Rate', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.SANCTION_APPROVED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_LAND_CELL_MEMBER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['apcMinutesAttached', 'checklistComplete'],
      metadata: { label: 'Approve APC & Sanction Rate', variant: 'primary' },
    },

    // 3. SanctionApproved -> PaymentReady (Terminal milestone state for M4 DP)
    {
      action: 'mark_payment_ready',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.PAYMENT_READY,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_FINANCE_MANAGER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['deedExecuted', 'checklistComplete'],
      metadata: { label: 'Verify Deed & Authorize Disbursal', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.PAYMENT_READY,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_FINANCE_MANAGER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['deedExecuted', 'checklistComplete'],
      metadata: { label: 'Verify Deed & Authorize Disbursal', variant: 'primary' },
    },

    // 4. Returns (RETURN)
    {
      action: 'RETURN',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.DRAFTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_LAND_CELL_MEMBER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.APC_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to APC Vetting', variant: 'warning' },
    },

    // 5. Rejections (REJECT)
    {
      action: 'REJECT',
      from: PAYROLL_DP_STATES.APC_VETTING,
      to: PAYROLL_DP_STATES.REJECTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Reject Direct Purchase Payroll', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: PAYROLL_DP_STATES.SANCTION_APPROVED,
      to: PAYROLL_DP_STATES.REJECTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Reject Direct Purchase Payroll', variant: 'danger' },
    },
  ],
}
