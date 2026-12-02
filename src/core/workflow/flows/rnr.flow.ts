/**
 * src/core/workflow/flows/rnr.flow.ts
 *
 * Rehabilitation & Resettlement (R&R) State Machines
 * 1. RNR_PAYROLL: Monetary Entitlements & Statutory Award (8 canonical states)
 * 2. RNR_ALLOTMENT: Resettlement Colony Plot Allotment (10 states)
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import type { FlowDefinition } from '../spine/types'

// ============================================================================
// 1. RNR Payroll State Machine (8 canonical states)
// ============================================================================

export const RNR_PAYROLL_STATES = {
  DRAFTING: WORKFLOW_STATES.RNR_PAYROLL.DRAFTING,
  UNIT_SUBMITTED: WORKFLOW_STATES.RNR_PAYROLL.UNIT_SUBMITTED,
  AREA_VETTING: WORKFLOW_STATES.RNR_PAYROLL.AREA_VETTING,
  HQ_VETTING: WORKFLOW_STATES.RNR_PAYROLL.HQ_VETTING,
  DIRECTOR_CONSENT: WORKFLOW_STATES.RNR_PAYROLL.DIRECTOR_CONSENT,
  CMD_SANCTION: WORKFLOW_STATES.RNR_PAYROLL.CMD_SANCTION,
  RNR_AWARD_APPROVED: WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED,
  REJECTED: WORKFLOW_STATES.RNR_PAYROLL.REJECTED,
  // Backward compatibility alias
  DRAFT: WORKFLOW_STATES.RNR_PAYROLL.DRAFTING,
} as const

export type RnrPayrollState = (typeof RNR_PAYROLL_STATES)[keyof typeof RNR_PAYROLL_STATES]

export const rnrPayrollFlow: FlowDefinition = {
  flowCode: 'RNR_PAYROLL',
  moduleCode: MODULE_CODES.RNR_PAYROLL,
  initialState: RNR_PAYROLL_STATES.DRAFTING,
  states: {
    [RNR_PAYROLL_STATES.DRAFTING]: {
      code: RNR_PAYROLL_STATES.DRAFTING,
      label: 'Draft R&R Grant Package',
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [RNR_PAYROLL_STATES.UNIT_SUBMITTED]: {
      code: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted & Verified',
      assignedRole: 'RevenueOfficer',
    },
    [RNR_PAYROLL_STATES.AREA_VETTING]: {
      code: RNR_PAYROLL_STATES.AREA_VETTING,
      label: 'Area Office Vetting',
      assignedRole: 'AreaRevenueOfficer',
    },
    [RNR_PAYROLL_STATES.HQ_VETTING]: {
      code: RNR_PAYROLL_STATES.HQ_VETTING,
      label: 'HQ Vetting & Legal Review',
      assignedRole: 'GeneralManager',
    },
    [RNR_PAYROLL_STATES.DIRECTOR_CONSENT]: {
      code: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      label: 'Director Consent (Personnel & Finance)',
      assignedRole: 'DirectorPersonnel',
    },
    [RNR_PAYROLL_STATES.CMD_SANCTION]: {
      code: RNR_PAYROLL_STATES.CMD_SANCTION,
      label: 'CMD Administrative Sanction',
      assignedRole: 'CMD',
    },
    [RNR_PAYROLL_STATES.RNR_AWARD_APPROVED]: {
      code: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
      label: 'Statutory R&R Award Approved',
      assignedRole: 'CMD',
      isTerminal: true,
    },
    [RNR_PAYROLL_STATES.REJECTED]: {
      code: RNR_PAYROLL_STATES.REJECTED,
      label: 'R&R Payroll Rejected',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Drafting -> UnitSubmitted
    {
      action: 'submit_unit',
      from: RNR_PAYROLL_STATES.DRAFTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.unit_office', 'Surveyor', 'RevenueOfficer', 'ProjectOfficer', 'Admin'],
      guards: ['checklistComplete', 'antiDuplicationSigned'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.DRAFTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.unit_office', 'Surveyor', 'RevenueOfficer', 'ProjectOfficer', 'Admin'],
      guards: ['checklistComplete', 'antiDuplicationSigned'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },

    // 2. UnitSubmitted -> AreaVetting
    {
      action: 'forward_area',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: ['tier.area_office', 'AreaRevenueOfficer', 'AreaSurveyor', 'Admin'],
      metadata: { label: 'Forward to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: ['tier.area_office', 'AreaRevenueOfficer', 'AreaSurveyor', 'Admin'],
      metadata: { label: 'Forward to Area Office for Vetting', variant: 'primary' },
    },

    // 3. UnitSubmitted -> Drafting (return)
    {
      action: 'return_draft',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.DRAFTING,
      requiredRoles: ['tier.unit_office', 'RevenueOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.DRAFTING,
      requiredRoles: ['tier.unit_office', 'RevenueOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 4. AreaVetting -> HqVetting
    {
      action: 'forward_hq',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: ['tier.hq_office', 'GeneralManager', 'Admin'],
      guards: ['checklistComplete'],
      metadata: { label: 'Forward to HQ for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: ['tier.hq_office', 'GeneralManager', 'Admin'],
      guards: ['checklistComplete'],
      metadata: { label: 'Forward to HQ for Vetting', variant: 'primary' },
    },

    // 5. AreaVetting -> UnitSubmitted (return)
    {
      action: 'return_unit',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.area_office', 'AreaRevenueOfficer', 'Admin'],
      metadata: { label: 'Return to Unit Submitted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.area_office', 'AreaRevenueOfficer', 'Admin'],
      metadata: { label: 'Return to Unit Submitted', variant: 'warning' },
    },

    // 6. HqVetting -> DirectorConsent
    {
      action: 'consent_director',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: ['tier.hq_office', 'GeneralManager', 'GMLre', 'DirectorPersonnel', 'DirectorFinance', 'Admin'],
      metadata: { label: 'Forward for Director Consent', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: ['tier.hq_office', 'GeneralManager', 'GMLre', 'DirectorPersonnel', 'DirectorFinance', 'Admin'],
      metadata: { label: 'Forward for Director Consent', variant: 'primary' },
    },

    // 7. HqVetting -> AreaVetting (return)
    {
      action: 'return_area',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: ['tier.hq_office', 'GeneralManager', 'Admin'],
      metadata: { label: 'Return to Area Office', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: ['tier.hq_office', 'GeneralManager', 'Admin'],
      metadata: { label: 'Return to Area Office', variant: 'warning' },
    },

    // 8. DirectorConsent -> CmdSanction
    {
      action: 'sanction_cmd',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.CMD_SANCTION,
      requiredRoles: ['tier.board', 'DirectorPersonnel', 'DirectorFinance', 'CMD', 'Admin', 'tier.hq_office', 'GeneralManager', 'GMLre'],
      requiredMilestone: 'DIRECTOR_CONSENT',
      autoProgressable: true,
      metadata: { label: 'Submit for CMD Sanction', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.CMD_SANCTION,
      requiredRoles: ['tier.board', 'DirectorPersonnel', 'DirectorFinance', 'CMD', 'Admin', 'tier.hq_office', 'GeneralManager', 'GMLre'],
      metadata: { label: 'Submit for CMD Sanction', variant: 'primary' },
    },

    // 9. DirectorConsent -> HqVetting (return)
    {
      action: 'return_hq',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: ['tier.hq_office', 'DirectorPersonnel', 'DirectorFinance', 'GeneralManager', 'Admin'],
      metadata: { label: 'Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: ['tier.hq_office', 'DirectorPersonnel', 'DirectorFinance', 'GeneralManager', 'Admin'],
      metadata: { label: 'Return to HQ Vetting', variant: 'warning' },
    },

    // 10. CmdSanction -> RnRAwardApproved
    {
      action: 'approve_award',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
      requiredRoles: ['tier.board', 'CMD', 'Admin', 'tier.hq_office', 'GeneralManager', 'GMLre'],
      requiredMilestone: 'CMD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Approve Statutory R&R Award', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
      requiredRoles: ['tier.board', 'CMD', 'Admin', 'tier.hq_office', 'GeneralManager', 'GMLre'],
      metadata: { label: 'Approve Statutory R&R Award', variant: 'primary' },
    },

    // 11. CmdSanction -> DirectorConsent (return)
    {
      action: 'return_director',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: ['tier.board', 'CMD', 'DirectorPersonnel', 'DirectorFinance', 'Admin'],
      metadata: { label: 'Return to Director Consent', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: ['tier.board', 'CMD', 'DirectorPersonnel', 'DirectorFinance', 'Admin'],
      metadata: { label: 'Return to Director Consent', variant: 'warning' },
    },

    // 12. CmdSanction -> Rejected — REMOVED: CMD Sanction is an offline statutory action
    // recorded via Milestones subsystem, not a software transition (per tier/role rules)

    // 13. REJECT from earlier operational tiers (UnitSubmitted, AreaVetting, HqVetting)
    // DirectorConsent REJECT also removed — Director Consent is offline (Milestones subsystem)
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: ['tier.unit_office'],
      metadata: { label: 'Reject at Unit Review', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: ['tier.area_office'],
      metadata: { label: 'Reject at Area Vetting', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: ['tier.hq_office'],
      metadata: { label: 'Reject at HQ Vetting', variant: 'danger' },
    },
  ],
}

// ============================================================================
// 2. RNR Allotment State Machine (10 states)
// ============================================================================

export const RNR_ALLOTMENT_STATES = {
  DRAFT: WORKFLOW_STATES.RNR_ALLOTMENT.DRAFT,
  PAF_ELIGIBILITY_VERIFIED: WORKFLOW_STATES.RNR_ALLOTMENT.PAF_ELIGIBILITY_VERIFIED,
  DISPLACED_STATUS_CONFIRMED: WORKFLOW_STATES.RNR_ALLOTMENT.DISPLACED_STATUS_CONFIRMED,
  COLONY_PLOT_DRAFTED: WORKFLOW_STATES.RNR_ALLOTMENT.COLONY_PLOT_DRAFTED,
  PLOT_SELECTED: WORKFLOW_STATES.RNR_ALLOTMENT.PLOT_SELECTED,
  ALLOTMENT_ORDER_DRAFTED: WORKFLOW_STATES.RNR_ALLOTMENT.ALLOTMENT_ORDER_DRAFTED,
  SANCTIONED: WORKFLOW_STATES.RNR_ALLOTMENT.SANCTIONED,
  POSSESSION_GIVEN: WORKFLOW_STATES.RNR_ALLOTMENT.POSSESSION_GIVEN,
  CLOSED: WORKFLOW_STATES.RNR_ALLOTMENT.CLOSED,
  CANCELLED: WORKFLOW_STATES.RNR_ALLOTMENT.CANCELLED,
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
      assignedRole: 'Land Clerk',
      isInitial: true,
    },
    [RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED]: {
      code: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      label: 'PAF Identity Card Verified',
      assignedRole: 'Project Agent',
    },
    [RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED]: {
      code: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      label: 'Displaced Homestead Loss Confirmed',
      assignedRole: 'Area Land Officer',
    },
    [RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED]: {
      code: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      label: 'Colony Master Plan Plot Drafted',
      assignedRole: 'Surveyor',
    },
    [RNR_ALLOTMENT_STATES.PLOT_SELECTED]: {
      code: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      label: 'Specific Colony Plot Earmarked',
      assignedRole: 'Surveyor',
    },
    [RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED]: {
      code: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      label: 'Statutory Allotment Order Drafted',
      assignedRole: 'Area Land Officer',
    },
    [RNR_ALLOTMENT_STATES.SANCTIONED]: {
      code: RNR_ALLOTMENT_STATES.SANCTIONED,
      label: 'Allotment Sanctioned by GM',
      assignedRole: 'Area General Manager',
    },
    [RNR_ALLOTMENT_STATES.POSSESSION_GIVEN]: {
      code: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      label: 'Physical Possession Handed Over',
      assignedRole: 'Project Agent',
    },
    [RNR_ALLOTMENT_STATES.CLOSED]: {
      code: RNR_ALLOTMENT_STATES.CLOSED,
      label: 'Colony Title Deed Registered & Closed',
      assignedRole: 'Area General Manager',
      isTerminal: true,
    },
    [RNR_ALLOTMENT_STATES.CANCELLED]: {
      code: RNR_ALLOTMENT_STATES.CANCELLED,
      label: 'Allotment Cancelled / Withdrawn',
      assignedRole: 'Area General Manager',
      isTerminal: true,
    },
  },
  transitions: [
    // 1. DRAFT -> PAF_ELIGIBILITY_VERIFIED
    {
      action: 'VERIFY_PAF',
      from: RNR_ALLOTMENT_STATES.DRAFT,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: ['Land Clerk', 'Project Agent', 'Surveyor', 'Area Land Officer', 'Super Administrator', 'Admin'],
      guards: ['pafEligibilityVerified', 'onePlotPerPafCleared'],
      metadata: { label: 'Verify PAF Identity & Eligibility', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.DRAFT,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Land Clerk', 'Project Agent', 'Area Land Officer', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel Draft Docket', variant: 'danger' },
    },

    // 2. PAF_ELIGIBILITY_VERIFIED -> DISPLACED_STATUS_CONFIRMED / RETURN / CANCEL
    {
      action: 'CONFIRM_DISPLACED',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      requiredRoles: ['Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      guards: ['pafEligibilityVerified'],
      metadata: { label: 'Confirm Displaced Status', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.DRAFT,
      requiredRoles: ['Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Draft Docket', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Project Agent', 'Area Land Officer', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel Ineligible Application', variant: 'danger' },
    },

    // 3. DISPLACED_STATUS_CONFIRMED -> COLONY_PLOT_DRAFTED / RETURN / CANCEL
    {
      action: 'DRAFT_PLOT',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      requiredRoles: ['Surveyor', 'Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Map Colony Plot', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: ['Area Land Officer', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return for PAF Verification', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Area Land Officer', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel Docket', variant: 'danger' },
    },

    // 4. COLONY_PLOT_DRAFTED -> PLOT_SELECTED / RETURN / CANCEL
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: ['Surveyor', 'Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return for Re-verification', variant: 'warning' },
    },
    {
      action: 'SELECT_PLOT',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: ['Surveyor', 'Land Clerk', 'Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      guards: ['pafEligibilityVerified', 'onePlotPerPafCleared', 'plotVacant'],
      metadata: { label: 'Earmark Plot Number', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Project Agent', 'Area Land Officer', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel Docket', variant: 'danger' },
    },

    // 5. PLOT_SELECTED -> ALLOTMENT_ORDER_DRAFTED / RETURN (releases plot) / CANCEL (releases plot)
    {
      action: 'DRAFT_ORDER',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      requiredRoles: ['Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Draft Allotment Order', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      requiredRoles: ['Surveyor', 'Project Agent', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return & Release Selected Plot', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Project Agent', 'Area Land Officer', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel & Release Reserved Plot', variant: 'danger' },
    },

    // 6. ALLOTMENT_ORDER_DRAFTED -> SANCTIONED / RETURN / CANCEL
    {
      action: 'SANCTION',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.SANCTIONED,
      requiredRoles: ['Area General Manager', 'GM LRE', 'GeneralManager', 'Super Administrator', 'Admin'],
      guards: ['pafEligibilityVerified', 'onePlotPerPafCleared', 'plotVacant'],
      metadata: { label: 'Sanction Allotment', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: ['Area Land Officer', 'Area General Manager', 'GM LRE', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Plot Selection', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Area Land Officer', 'Area General Manager', 'GM LRE', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel & Release Reserved Plot', variant: 'danger' },
    },

    // 7. SANCTIONED -> POSSESSION_GIVEN / RETURN / CANCEL
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: ['Area General Manager', 'GM LRE', 'GeneralManager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Plot Selection', variant: 'warning' },
    },
    {
      action: 'HANDOVER_POSSESSION',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      requiredRoles: ['Project Agent', 'Surveyor', 'Area Land Officer', 'Super Administrator', 'Admin'],
      guards: ['civicAmenitiesCertified'],
      metadata: { label: 'Hand Over Plot Possession', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Area General Manager', 'GM LRE', 'GeneralManager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel Sanctioned Allotment & Release Plot', variant: 'danger' },
    },

    // 8. POSSESSION_GIVEN -> CLOSED / CANCEL
    {
      action: 'CLOSE',
      from: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      to: RNR_ALLOTMENT_STATES.CLOSED,
      requiredRoles: ['Area General Manager', 'GM LRE', 'GeneralManager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Register Deed & Close', variant: 'secondary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: ['Area General Manager', 'GM LRE', 'GeneralManager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Cancel Colony Allotment', variant: 'danger' },
    },
  ],
}

// ============================================================================
// 3. RNR Colony Approval State Machine (6 canonical states)
// ============================================================================

export const RNR_COLONY_STATES = {
  PENDING_APPROVAL: WORKFLOW_STATES.RNR_COLONY.PENDING_APPROVAL,
  UNIT_SUBMITTED: WORKFLOW_STATES.RNR_COLONY.UNIT_SUBMITTED,
  AREA_VETTING: WORKFLOW_STATES.RNR_COLONY.AREA_VETTING,
  HQ_VETTING: WORKFLOW_STATES.RNR_COLONY.HQ_VETTING,
  ACTIVE: WORKFLOW_STATES.RNR_COLONY.ACTIVE,
  REJECTED: WORKFLOW_STATES.RNR_COLONY.REJECTED,
} as const

export type RnrColonyState = (typeof RNR_COLONY_STATES)[keyof typeof RNR_COLONY_STATES]

export const rnrColonyFlow: FlowDefinition = {
  flowCode: 'RNR_COLONY',
  moduleCode: MODULE_CODES.RNR_COLONY,
  initialState: RNR_COLONY_STATES.PENDING_APPROVAL,
  states: {
    [RNR_COLONY_STATES.PENDING_APPROVAL]: {
      code: RNR_COLONY_STATES.PENDING_APPROVAL,
      label: 'Pending Colony Proposal Approval',
      assignedRole: 'Project Agent',
      isInitial: true,
    },
    [RNR_COLONY_STATES.UNIT_SUBMITTED]: {
      code: RNR_COLONY_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted & Site Verified',
      assignedRole: 'Area Land Officer',
    },
    [RNR_COLONY_STATES.AREA_VETTING]: {
      code: RNR_COLONY_STATES.AREA_VETTING,
      label: 'Area Vetting & Technical Scrutiny',
      assignedRole: 'Area General Manager',
    },
    [RNR_COLONY_STATES.HQ_VETTING]: {
      code: RNR_COLONY_STATES.HQ_VETTING,
      label: 'HQ L&RE Vetting & Offline Sanction',
      assignedRole: 'GM LRE',
    },
    [RNR_COLONY_STATES.ACTIVE]: {
      code: RNR_COLONY_STATES.ACTIVE,
      label: 'Colony Approved & Active',
      assignedRole: 'Project Agent',
      isTerminal: true,
    },
    [RNR_COLONY_STATES.REJECTED]: {
      code: RNR_COLONY_STATES.REJECTED,
      label: 'Colony Proposal Rejected',
      assignedRole: 'GM LRE',
      isTerminal: true,
    },
  },
  transitions: [
    // 1. PENDING_APPROVAL -> UNIT_SUBMITTED
    {
      action: 'SUBMIT_UNIT',
      from: RNR_COLONY_STATES.PENDING_APPROVAL,
      to: RNR_COLONY_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.unit_office', 'Land Clerk', 'Surveyor', 'Colliery Manager', 'Project Agent', 'Unit Office', 'Super Administrator', 'Admin'],
      metadata: { label: 'Submit Colony Proposal for Area Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.PENDING_APPROVAL,
      to: RNR_COLONY_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.unit_office', 'Land Clerk', 'Surveyor', 'Colliery Manager', 'Project Agent', 'Unit Office', 'Super Administrator', 'Admin'],
      metadata: { label: 'Submit Colony Proposal for Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.PENDING_APPROVAL,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: ['tier.unit_office', 'Project Agent', 'Colliery Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Reject Draft Colony Proposal', variant: 'danger' },
    },

    // 2. UNIT_SUBMITTED -> AREA_VETTING / RETURN / REJECT
    {
      action: 'AREA_VET',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.AREA_VETTING,
      requiredRoles: ['tier.area_office', 'Area Land Officer', 'Area Land Cell Member', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Complete Area Land Cell Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.AREA_VETTING,
      requiredRoles: ['tier.area_office', 'Area Land Officer', 'Area Land Cell Member', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Complete Area Land Cell Vetting', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.PENDING_APPROVAL,
      requiredRoles: ['tier.unit_office', 'tier.area_office', 'Project Agent', 'Area Land Officer', 'Area Land Cell Member', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Unit Preparation', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: ['tier.area_office', 'Area Land Officer', 'Area Land Cell Member', 'Area General Manager', 'Super Administrator', 'Admin'],
      metadata: { label: 'Reject at Unit Submission Review', variant: 'danger' },
    },

    // 3. AREA_VETTING -> HQ_VETTING / RETURN / REJECT
    {
      action: 'APPROVE_AREA',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.HQ_VETTING,
      requiredRoles: ['tier.area_office', 'Area General Manager', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Approve at Area & Forward to HQ L&RE', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.HQ_VETTING,
      requiredRoles: ['tier.area_office', 'Area General Manager', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Approve at Area & Forward to HQ L&RE', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.area_office', 'Area General Manager', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Unit Submission', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.PENDING_APPROVAL,
      requiredRoles: ['tier.area_office', 'Area General Manager', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Colony Initiation', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: ['tier.area_office', 'Area General Manager', 'Area Land Officer', 'Super Administrator', 'Admin'],
      metadata: { label: 'Reject at Area Vetting', variant: 'danger' },
    },

    // 4. HQ_VETTING -> ACTIVE (requires offline CMD Sanction milestone; autoProgressable) / RETURN / REJECT
    {
      action: 'ACTIVATE_COLONY',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.ACTIVE,
      requiredRoles: ['tier.hq_office', 'GM LRE', 'Land Officer LRE', 'Super Administrator', 'Admin'],
      requiredMilestone: 'RNR_CMD_SANCTION',
      guards: ['milestoneRecorded', 'boardMilestoneIfRelaxation'],
      autoProgressable: true,
      metadata: { label: 'Activate Colony on CMD Administrative Sanction', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.ACTIVE,
      requiredRoles: ['tier.hq_office', 'GM LRE', 'Land Officer LRE', 'Super Administrator', 'Admin'],
      requiredMilestone: 'RNR_CMD_SANCTION',
      guards: ['milestoneRecorded', 'boardMilestoneIfRelaxation'],
      metadata: { label: 'Activate Colony on CMD Administrative Sanction', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.AREA_VETTING,
      requiredRoles: ['tier.hq_office', 'GM LRE', 'Land Officer LRE', 'Super Administrator', 'Admin'],
      metadata: { label: 'Return to Area Vetting', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: ['tier.hq_office', 'GM LRE', 'Land Officer LRE', 'Super Administrator', 'Admin'],
      metadata: { label: 'Reject at HQ L&RE Vetting', variant: 'danger' },
    },
  ],
}
