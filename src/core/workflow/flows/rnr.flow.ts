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
      guards: ['checklistComplete'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.DRAFTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: ['tier.unit_office', 'Surveyor', 'RevenueOfficer', 'ProjectOfficer', 'Admin'],
      guards: ['checklistComplete'],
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

    // 12. CmdSanction -> Rejected
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: ['tier.board', 'CMD', 'GeneralManager', 'Admin'],
      metadata: { label: 'Reject R&R Payroll', variant: 'danger' },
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
