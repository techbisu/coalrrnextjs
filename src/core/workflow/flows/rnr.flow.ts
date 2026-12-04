/**
 * src/core/workflow/flows/rnr.flow.ts
 *
 * Rehabilitation & Resettlement (R&R) State Machines
 * 1. RNR_PAYROLL: Monetary Entitlements & Statutory Award (8 canonical states)
 * 2. RNR_ALLOTMENT: Resettlement Colony Plot Allotment (10 states)
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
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
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [RNR_PAYROLL_STATES.UNIT_SUBMITTED]: {
      code: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted & Verified',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
    },
    [RNR_PAYROLL_STATES.AREA_VETTING]: {
      code: RNR_PAYROLL_STATES.AREA_VETTING,
      label: 'Area Office Vetting',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [RNR_PAYROLL_STATES.HQ_VETTING]: {
      code: RNR_PAYROLL_STATES.HQ_VETTING,
      label: 'HQ L&RE Vetting & Legal Review',
      assignedRole: ROLE_NAMES.LAND_OFFICER_LRE,
    },
    [RNR_PAYROLL_STATES.DIRECTOR_CONSENT]: {
      code: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      label: 'Director Consent (Offline Milestone)',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [RNR_PAYROLL_STATES.CMD_SANCTION]: {
      code: RNR_PAYROLL_STATES.CMD_SANCTION,
      label: 'CMD Administrative Sanction (Offline Milestone)',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [RNR_PAYROLL_STATES.RNR_AWARD_APPROVED]: {
      code: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
      label: 'Statutory R&R Award Approved',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
    [RNR_PAYROLL_STATES.REJECTED]: {
      code: RNR_PAYROLL_STATES.REJECTED,
      label: 'R&R Payroll Rejected',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    // 1. Drafting -> UnitSubmitted
    {
      action: 'submit_unit',
      from: RNR_PAYROLL_STATES.DRAFTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete', 'antiDuplicationSigned'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.DRAFTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete', 'antiDuplicationSigned'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },

    // 2. UnitSubmitted -> AreaVetting
    {
      action: 'forward_area',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Forward to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Forward to Area Office for Vetting', variant: 'primary' },
    },

    // 3. UnitSubmitted -> Drafting (return)
    {
      action: 'return_draft',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.DRAFTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      to: RNR_PAYROLL_STATES.DRAFTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },

    // 4. AreaVetting -> HqVetting
    {
      action: 'forward_hq',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Forward to HQ for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Forward to HQ for Vetting', variant: 'primary' },
    },

    // 5. AreaVetting -> UnitSubmitted (return)
    {
      action: 'return_unit',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Unit Submitted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Unit Submitted', variant: 'warning' },
    },

    // 6. HqVetting -> DirectorConsent
    {
      action: 'consent_director',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Submit Physical File for Director Consent', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Submit Physical File for Director Consent', variant: 'primary' },
    },

    // 7. HqVetting -> AreaVetting (return)
    {
      action: 'return_area',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Area Office', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.AREA_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Area Office', variant: 'warning' },
    },

    // 8. DirectorConsent -> CmdSanction (offline milestone recorded by HQ L&RE)
    {
      action: 'sanction_cmd',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.CMD_SANCTION,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      requiredMilestone: 'DIRECTOR_CONSENT',
      autoProgressable: true,
      metadata: { label: 'Record Director Consent & Submit for CMD Sanction', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.CMD_SANCTION,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Record Director Consent & Submit for CMD Sanction', variant: 'primary' },
    },

    // 9. DirectorConsent -> HqVetting (return)
    {
      action: 'return_hq',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      to: RNR_PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to HQ Vetting', variant: 'warning' },
    },

    // 10. CmdSanction -> RnRAwardApproved (offline milestone recorded by HQ L&RE)
    {
      action: 'approve_award',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      requiredMilestone: 'CMD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Approve Statutory R&R Award', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Approve Statutory R&R Award', variant: 'primary' },
    },

    // 11. CmdSanction -> DirectorConsent (return)
    {
      action: 'return_director',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Director Consent', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_PAYROLL_STATES.CMD_SANCTION,
      to: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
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
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE],
      metadata: { label: 'Reject at Unit Review', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.AREA_VETTING,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE],
      metadata: { label: 'Reject at Area Vetting', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: RNR_PAYROLL_STATES.HQ_VETTING,
      to: RNR_PAYROLL_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE],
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
      assignedRole: ROLE_NAMES.LAND_CLERK,
      isInitial: true,
    },
    [RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED]: {
      code: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      label: 'PAF Identity Card Verified',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
    },
    [RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED]: {
      code: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      label: 'Displaced Homestead Loss Confirmed',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED]: {
      code: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      label: 'Colony Master Plan Plot Drafted',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [RNR_ALLOTMENT_STATES.PLOT_SELECTED]: {
      code: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      label: 'Specific Colony Plot Earmarked',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED]: {
      code: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      label: 'Statutory Allotment Order Drafted',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [RNR_ALLOTMENT_STATES.SANCTIONED]: {
      code: RNR_ALLOTMENT_STATES.SANCTIONED,
      label: 'Allotment Sanctioned by GM',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [RNR_ALLOTMENT_STATES.POSSESSION_GIVEN]: {
      code: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      label: 'Physical Possession Handed Over',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
    },
    [RNR_ALLOTMENT_STATES.CLOSED]: {
      code: RNR_ALLOTMENT_STATES.CLOSED,
      label: 'Colony Title Deed Registered & Closed',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
      isTerminal: true,
    },
    [RNR_ALLOTMENT_STATES.CANCELLED]: {
      code: RNR_ALLOTMENT_STATES.CANCELLED,
      label: 'Allotment Cancelled / Withdrawn',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
      isTerminal: true,
    },
  },
  transitions: [
    // 1. DRAFT -> PAF_ELIGIBILITY_VERIFIED
    {
      action: 'VERIFY_PAF',
      from: RNR_ALLOTMENT_STATES.DRAFT,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pafEligibilityVerified', 'onePlotPerPafCleared'],
      metadata: { label: 'Verify PAF Identity & Eligibility', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.DRAFT,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel Draft Docket', variant: 'danger' },
    },

    // 2. PAF_ELIGIBILITY_VERIFIED -> DISPLACED_STATUS_CONFIRMED / RETURN / CANCEL
    {
      action: 'CONFIRM_DISPLACED',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pafEligibilityVerified'],
      metadata: { label: 'Confirm Displaced Status', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.DRAFT,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Draft Docket', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel Ineligible Application', variant: 'danger' },
    },

    // 3. DISPLACED_STATUS_CONFIRMED -> COLONY_PLOT_DRAFTED / RETURN / CANCEL
    {
      action: 'DRAFT_PLOT',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Map Colony Plot', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for PAF Verification', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel Docket', variant: 'danger' },
    },

    // 4. COLONY_PLOT_DRAFTED -> PLOT_SELECTED / RETURN / CANCEL
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for Re-verification', variant: 'warning' },
    },
    {
      action: 'SELECT_PLOT',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pafEligibilityVerified', 'onePlotPerPafCleared', 'plotVacant'],
      metadata: { label: 'Earmark Plot Number', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel Docket', variant: 'danger' },
    },

    // 5. PLOT_SELECTED -> ALLOTMENT_ORDER_DRAFTED / RETURN (releases plot) / CANCEL (releases plot)
    {
      action: 'DRAFT_ORDER',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Draft Allotment Order', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return & Release Selected Plot', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel & Release Reserved Plot', variant: 'danger' },
    },

    // 6. ALLOTMENT_ORDER_DRAFTED -> SANCTIONED / RETURN / CANCEL
    {
      action: 'SANCTION',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.SANCTIONED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pafEligibilityVerified', 'onePlotPerPafCleared', 'plotVacant'],
      metadata: { label: 'Sanction Allotment', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Plot Selection', variant: 'warning' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel & Release Reserved Plot', variant: 'danger' },
    },

    // 7. SANCTIONED -> POSSESSION_GIVEN / RETURN / CANCEL
    {
      action: 'RETURN',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Plot Selection', variant: 'warning' },
    },
    {
      action: 'HANDOVER_POSSESSION',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['civicAmenitiesCertified'],
      metadata: { label: 'Hand Over Plot Possession', variant: 'primary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.SANCTIONED,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Cancel Sanctioned Allotment & Release Plot', variant: 'danger' },
    },

    // 8. POSSESSION_GIVEN -> CLOSED / CANCEL
    {
      action: 'CLOSE',
      from: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      to: RNR_ALLOTMENT_STATES.CLOSED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Register Deed & Close', variant: 'secondary' },
    },
    {
      action: 'CANCEL',
      from: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      to: RNR_ALLOTMENT_STATES.CANCELLED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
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
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
      isInitial: true,
    },
    [RNR_COLONY_STATES.UNIT_SUBMITTED]: {
      code: RNR_COLONY_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted & Site Verified',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [RNR_COLONY_STATES.AREA_VETTING]: {
      code: RNR_COLONY_STATES.AREA_VETTING,
      label: 'Area Vetting & Technical Scrutiny',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [RNR_COLONY_STATES.HQ_VETTING]: {
      code: RNR_COLONY_STATES.HQ_VETTING,
      label: 'HQ L&RE Vetting & Offline Sanction',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [RNR_COLONY_STATES.ACTIVE]: {
      code: RNR_COLONY_STATES.ACTIVE,
      label: 'Colony Approved & Active',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
      isTerminal: true,
    },
    [RNR_COLONY_STATES.REJECTED]: {
      code: RNR_COLONY_STATES.REJECTED,
      label: 'Colony Proposal Rejected',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    // 1. PENDING_APPROVAL -> UNIT_SUBMITTED
    {
      action: 'SUBMIT_UNIT',
      from: RNR_COLONY_STATES.PENDING_APPROVAL,
      to: RNR_COLONY_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Colony Proposal for Area Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.PENDING_APPROVAL,
      to: RNR_COLONY_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit Colony Proposal for Area Vetting', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.PENDING_APPROVAL,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.COLLIERY_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject Draft Colony Proposal', variant: 'danger' },
    },

    // 2. UNIT_SUBMITTED -> AREA_VETTING / RETURN / REJECT
    {
      action: 'AREA_VET',
      guards: ['checklistComplete'],
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_LAND_CELL_MEMBER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
    },
    {
      guards: ['checklistComplete'],
      action: 'FORWARD',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_LAND_CELL_MEMBER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Complete Area Land Cell Vetting', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.PENDING_APPROVAL,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_LAND_CELL_MEMBER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit Preparation', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.UNIT_SUBMITTED,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_LAND_CELL_MEMBER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject at Unit Submission Review', variant: 'danger' },
    },

    // 3. AREA_VETTING -> HQ_VETTING / RETURN / REJECT
    {
      action: 'APPROVE_AREA',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.HQ_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Approve at Area & Forward to HQ L&RE', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.HQ_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Approve at Area & Forward to HQ L&RE', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.UNIT_SUBMITTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Unit Submission', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.PENDING_APPROVAL,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Colony Initiation', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.AREA_VETTING,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject at Area Vetting', variant: 'danger' },
    },

    // 4. HQ_VETTING -> ACTIVE (requires offline CMD Sanction milestone; autoProgressable) / RETURN / REJECT
    {
      action: 'ACTIVATE_COLONY',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.ACTIVE,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requiredMilestone: 'RNR_CMD_SANCTION',
      guards: ['milestoneRecorded', 'boardMilestoneIfRelaxation'],
      autoProgressable: true,
      metadata: { label: 'Activate Colony on CMD Administrative Sanction', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.ACTIVE,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requiredMilestone: 'RNR_CMD_SANCTION',
      guards: ['milestoneRecorded', 'boardMilestoneIfRelaxation'],
      metadata: { label: 'Activate Colony on CMD Administrative Sanction', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.AREA_VETTING,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return to Area Vetting', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: RNR_COLONY_STATES.HQ_VETTING,
      to: RNR_COLONY_STATES.REJECTED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Reject at HQ L&RE Vetting', variant: 'danger' },
    },
  ],
}
