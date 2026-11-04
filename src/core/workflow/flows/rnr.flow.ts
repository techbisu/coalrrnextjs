/**
 * src/core/workflow/flows/rnr.flow.ts
 *
 * Rehabilitation & Resettlement (R&R) State Machines
 * 1. RNR_PAYROLL: Monetary Entitlements & Annuity Payouts (10 states)
 * 2. RNR_ALLOTMENT: Resettlement Colony Plot Allotment (10 states)
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

// ============================================================================
// 1. RNR Payroll State Machine (10 states)
// ============================================================================

export const RNR_PAYROLL_STATES = {
  DRAFT: 'Draft',
  ENTITLEMENTS_CALCULATED: 'EntitlementsCalculated',
  LINE_VERIFIED: 'LineVerified',
  ANTI_DUPLICATION_SIGNED: 'AntiDuplicationSigned',
  DESK_APPROVED: 'DeskApproved',
  BATCH_FORMED: 'BatchFormed',
  TRANSMITTED_BANK: 'TransmittedBank',
  PAID_DISBURSED: 'PaidDisbursed',
  REJECTED: 'Rejected',
  CLOSED: 'Closed',
} as const

export type RnrPayrollState = (typeof RNR_PAYROLL_STATES)[keyof typeof RNR_PAYROLL_STATES]

export const rnrPayrollFlow: FlowDefinition = {
  flowCode: 'RNR_PAYROLL',
  moduleCode: MODULE_CODES.RNR_PAYROLL,
  initialState: RNR_PAYROLL_STATES.DRAFT,
  states: {
    [RNR_PAYROLL_STATES.DRAFT]: {
      code: RNR_PAYROLL_STATES.DRAFT,
      label: 'Draft R&R Grant Package',
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [RNR_PAYROLL_STATES.ENTITLEMENTS_CALCULATED]: {
      code: RNR_PAYROLL_STATES.ENTITLEMENTS_CALCULATED,
      label: 'CIL R&R Policy 2012 Entitlements Computed',
      assignedRole: 'RevenueOfficer',
    },
    [RNR_PAYROLL_STATES.LINE_VERIFIED]: {
      code: RNR_PAYROLL_STATES.LINE_VERIFIED,
      label: 'PAF Beneficiary Entitlements Verified',
      assignedRole: 'ProjectOfficer',
    },
    [RNR_PAYROLL_STATES.ANTI_DUPLICATION_SIGNED]: {
      code: RNR_PAYROLL_STATES.ANTI_DUPLICATION_SIGNED,
      label: 'Anti-Duplication Undertaking Signed',
      assignedRole: 'RevenueOfficer',
    },
    [RNR_PAYROLL_STATES.DESK_APPROVED]: {
      code: RNR_PAYROLL_STATES.DESK_APPROVED,
      label: 'General Manager Desk Sanctioned',
      assignedRole: 'GeneralManager',
    },
    [RNR_PAYROLL_STATES.BATCH_FORMED]: {
      code: RNR_PAYROLL_STATES.BATCH_FORMED,
      label: 'Disbursement Batch Order Formed',
      assignedRole: 'FinanceManager',
    },
    [RNR_PAYROLL_STATES.TRANSMITTED_BANK]: {
      code: RNR_PAYROLL_STATES.TRANSMITTED_BANK,
      label: 'Transmitted to Host Bank Gateway',
      assignedRole: 'DirectorFinance',
    },
    [RNR_PAYROLL_STATES.PAID_DISBURSED]: {
      code: RNR_PAYROLL_STATES.PAID_DISBURSED,
      label: 'R&R Allowances Disbursed',
      assignedRole: 'AccountsOfficer',
    },
    [RNR_PAYROLL_STATES.REJECTED]: {
      code: RNR_PAYROLL_STATES.REJECTED,
      label: 'R&R Claim Rejected',
      assignedRole: 'ProjectOfficer',
      isTerminal: true,
    },
    [RNR_PAYROLL_STATES.CLOSED]: {
      code: RNR_PAYROLL_STATES.CLOSED,
      label: 'R&R Payroll Closed',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'CALCULATE_ENTITLEMENTS',
      from: RNR_PAYROLL_STATES.DRAFT,
      to: RNR_PAYROLL_STATES.ENTITLEMENTS_CALCULATED,
      requiredRoles: ['Surveyor', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Compute R&R Packages', variant: 'primary' },
    },
    {
      action: 'VERIFY_LINE',
      from: RNR_PAYROLL_STATES.ENTITLEMENTS_CALCULATED,
      to: RNR_PAYROLL_STATES.LINE_VERIFIED,
      requiredRoles: ['RevenueOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Verify Entitlement Line', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.LINE_VERIFIED,
      to: RNR_PAYROLL_STATES.DRAFT,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Return for Recalculation', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.LINE_VERIFIED,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: ['ProjectOfficer', 'GeneralManager', 'Admin'],
      metadata: { label: 'Reject Ineligible R&R Claim', variant: 'danger' },
    },
    {
      action: 'SIGN_ANTI_DUPLICATION',
      from: RNR_PAYROLL_STATES.LINE_VERIFIED,
      to: RNR_PAYROLL_STATES.ANTI_DUPLICATION_SIGNED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      guards: ['antiDuplicationSigned'],
      metadata: { label: 'Sign Anti-Duplication Undertaking', variant: 'primary' },
    },
    {
      action: 'DESK_APPROVE',
      from: RNR_PAYROLL_STATES.ANTI_DUPLICATION_SIGNED,
      to: RNR_PAYROLL_STATES.DESK_APPROVED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Sanction R&R Payout Desk', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.DESK_APPROVED,
      to: RNR_PAYROLL_STATES.ENTITLEMENTS_CALCULATED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Return for Re-calculation', variant: 'warning' },
    },
    {
      action: 'FORM_BATCH',
      from: RNR_PAYROLL_STATES.DESK_APPROVED,
      to: RNR_PAYROLL_STATES.BATCH_FORMED,
      requiredRoles: ['FinanceManager', 'Admin'],
      metadata: { label: 'Form Payment Batch', variant: 'primary' },
    },
    {
      action: 'TRANSMIT_BANK',
      from: RNR_PAYROLL_STATES.BATCH_FORMED,
      to: RNR_PAYROLL_STATES.TRANSMITTED_BANK,
      requiredRoles: ['DirectorFinance', 'FinanceManager', 'Admin'],
      metadata: { label: 'Transmit to Bank', variant: 'primary' },
    },
    {
      action: 'DISBURSE',
      from: RNR_PAYROLL_STATES.TRANSMITTED_BANK,
      to: RNR_PAYROLL_STATES.PAID_DISBURSED,
      requiredRoles: ['AccountsOfficer', 'FinanceManager', 'Admin'],
      metadata: { label: 'Confirm Payment Settlement', variant: 'primary' },
    },
    {
      action: 'CLOSE',
      from: RNR_PAYROLL_STATES.PAID_DISBURSED,
      to: RNR_PAYROLL_STATES.CLOSED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Close Ledger Roll', variant: 'secondary' },
    },
  ],
}

// ============================================================================
// 2. RNR Allotment State Machine (10 states)
// ============================================================================

export const RNR_ALLOTMENT_STATES = {
  DRAFT: 'Draft',
  PAF_ELIGIBILITY_VERIFIED: 'PAFEligibilityVerified',
  DISPLACED_STATUS_CONFIRMED: 'DisplacedStatusConfirmed',
  COLONY_PLOT_DRAFTED: 'ColonyPlotDrafted',
  PLOT_SELECTED: 'PlotSelected',
  ALLOTMENT_ORDER_DRAFTED: 'AllotmentOrderDrafted',
  SANCTIONED: 'Sanctioned',
  POSSESSION_GIVEN: 'PossessionGiven',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
} as const

export type RnrAllotmentState = (typeof RNR_ALLOTMENT_STATES)[keyof typeof RNR_ALLOTMENT_STATES]

export const rnrAllotmentFlow: FlowDefinition = {
  flowCode: 'RNR_ALLOTMENT',
  moduleCode: MODULE_CODES.RNR_ALLOTMENT,
  initialState: RNR_ALLOTMENT_STATES.DRAFT,
  states: {
    [RNR_ALLOTMENT_STATES.DRAFT]: {
      code: RNR_ALLOTMENT_STATES.DRAFT,
      label: 'Draft Colony Allotment Docket',
      assignedRole: 'LiaisonOfficer',
      isInitial: true,
    },
    [RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED]: {
      code: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      label: 'PAF Identity Card Verified',
      assignedRole: 'RevenueOfficer',
    },
    [RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED]: {
      code: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      label: 'Displaced Homestead Loss Confirmed',
      assignedRole: 'ProjectOfficer',
    },
    [RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED]: {
      code: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      label: 'Colony Master Plan Plot Drafted',
      assignedRole: 'TownPlanner',
    },
    [RNR_ALLOTMENT_STATES.PLOT_SELECTED]: {
      code: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      label: 'Specific Colony Plot Earmarked',
      assignedRole: 'TownPlanner',
    },
    [RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED]: {
      code: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      label: 'Statutory Allotment Order Drafted',
      assignedRole: 'ProjectOfficer',
    },
    [RNR_ALLOTMENT_STATES.SANCTIONED]: {
      code: RNR_ALLOTMENT_STATES.SANCTIONED,
      label: 'Allotment Sanctioned by GM',
      assignedRole: 'GeneralManager',
    },
    [RNR_ALLOTMENT_STATES.POSSESSION_GIVEN]: {
      code: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      label: 'Physical Possession Handed Over',
      assignedRole: 'ProjectOfficer',
    },
    [RNR_ALLOTMENT_STATES.CLOSED]: {
      code: RNR_ALLOTMENT_STATES.CLOSED,
      label: 'Colony Title Deed Registered & Closed',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
    [RNR_ALLOTMENT_STATES.CANCELLED]: {
      code: RNR_ALLOTMENT_STATES.CANCELLED,
      label: 'Allotment Cancelled / Withdrawn',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'VERIFY_PAF',
      from: RNR_ALLOTMENT_STATES.DRAFT,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: ['LiaisonOfficer', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Verify PAF Identity', variant: 'primary' },
    },
    {
      action: 'CONFIRM_DISPLACED',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      requiredRoles: ['RevenueOfficer', 'ProjectOfficer', 'Admin'],
      guards: ['pafEligibilityVerified'],
      metadata: { label: 'Confirm Displaced Status', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Cancel Ineligible Application', variant: 'danger' },
    },
    {
      action: 'DRAFT_PLOT',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      requiredRoles: ['Surveyor', 'TownPlanner', 'Admin'],
      metadata: { label: 'Map Colony Plot', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Return for Re-verification', variant: 'warning' },
    },
    {
      action: 'SELECT_PLOT',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: ['TownPlanner', 'LiaisonOfficer', 'Admin'],
      metadata: { label: 'Earmark Plot Number', variant: 'primary' },
    },
    {
      action: 'DRAFT_ORDER',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Draft Allotment Order', variant: 'primary' },
    },
    {
      action: 'SANCTION',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.SANCTIONED,
      requiredRoles: ['GeneralManager', 'ProjectOfficer', 'Admin'],
      guards: ['pafEligibilityVerified'],
      metadata: { label: 'Sanction Allotment', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Return to Plot Selection', variant: 'warning' },
    },
    {
      action: 'HANDOVER_POSSESSION',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      requiredRoles: ['ProjectOfficer', 'Surveyor', 'Admin'],
      guards: ['documentsSigned'],
      metadata: { label: 'Hand Over Plot Possession', variant: 'primary' },
    },
    {
      action: 'CLOSE',
      from: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      to: RNR_ALLOTMENT_STATES.CLOSED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Register Deed & Close', variant: 'secondary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Cancel Colony Allotment', variant: 'danger' },
    },
  ],
}
