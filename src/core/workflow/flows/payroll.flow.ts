/**
 * src/core/workflow/flows/payroll.flow.ts
 *
 * Compensation Payroll State Machine (7-Tier Statutory Lifecycle).
 * Module: COMPENSATION_PAYROLL (Module 4)
 * Aligned with WORKFLOW_STATES SSoT and Coal India statutory framework.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import type { FlowDefinition } from '../spine/types'

export const PAYROLL_STATES = {
  DRAFTING: WORKFLOW_STATES.COMPENSATION_PAYROLL.DRAFTING,
  UNIT_SUBMITTED: WORKFLOW_STATES.COMPENSATION_PAYROLL.UNIT_SUBMITTED,
  AREA_VETTING: WORKFLOW_STATES.COMPENSATION_PAYROLL.AREA_VETTING,
  HQ_VETTING: WORKFLOW_STATES.COMPENSATION_PAYROLL.HQ_VETTING,
  DIRECTOR_CONSENT: WORKFLOW_STATES.COMPENSATION_PAYROLL.DIRECTOR_CONSENT,
  CMD_SANCTION: WORKFLOW_STATES.COMPENSATION_PAYROLL.CMD_SANCTION,
  AWARD_PUBLISHED: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED,
  REJECTED: WORKFLOW_STATES.COMPENSATION_PAYROLL.REJECTED,
  // Backward compatibility alias
  DRAFT: WORKFLOW_STATES.COMPENSATION_PAYROLL.DRAFTING,
} as const

export type PayrollState = (typeof PAYROLL_STATES)[keyof typeof PAYROLL_STATES]

export const payrollFlow: FlowDefinition = {
  flowCode: 'COMPENSATION_PAYROLL',
  moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
  initialState: PAYROLL_STATES.DRAFTING,
  states: {
    [PAYROLL_STATES.DRAFTING]: {
      code: PAYROLL_STATES.DRAFTING,
      label: 'Draft Compensation Roll',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
      phase_category: 'INITIAL',
    },
    [PAYROLL_STATES.UNIT_SUBMITTED]: {
      code: PAYROLL_STATES.UNIT_SUBMITTED,
      label: 'Unit Submitted & Anti-Duplication Signed',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
      phase_category: 'DRAFTING',
    },
    [PAYROLL_STATES.AREA_VETTING]: {
      code: PAYROLL_STATES.AREA_VETTING,
      label: 'Area Office Vetting',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
      phase_category: 'VETTING',
    },
    [PAYROLL_STATES.HQ_VETTING]: {
      code: PAYROLL_STATES.HQ_VETTING,
      label: 'HQ L&RE Vetting & Valuation Scrutiny',
      assignedRole: ROLE_NAMES.LAND_OFFICER_LRE,
      phase_category: 'VETTING',
    },
    [PAYROLL_STATES.DIRECTOR_CONSENT]: {
      code: PAYROLL_STATES.DIRECTOR_CONSENT,
      label: 'Director Consent (Offline Milestone)',
      assignedRole: ROLE_NAMES.GM_LRE,
      phase_category: 'VETTING',
    },
    [PAYROLL_STATES.CMD_SANCTION]: {
      code: PAYROLL_STATES.CMD_SANCTION,
      label: 'CMD Administrative Sanction (Offline Milestone)',
      assignedRole: ROLE_NAMES.GM_LRE,
      phase_category: 'APPROVED',
    },
    [PAYROLL_STATES.AWARD_PUBLISHED]: {
      code: PAYROLL_STATES.AWARD_PUBLISHED,
      label: 'Statutory Land Compensation Award Published',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
      phase_category: 'DISBURSEMENT',
    },
    [PAYROLL_STATES.REJECTED]: {
      code: PAYROLL_STATES.REJECTED,
      label: 'Compensation Payroll Rejected',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
      phase_category: 'REJECTED',
    },
  },
  transitions: [
    // 1. Drafting -> UnitSubmitted
    {
      action: 'submit_unit',
      from: PAYROLL_STATES.DRAFTING,
      to: PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['antiDuplicationSigned', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_STATES.DRAFTING,
      to: PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['antiDuplicationSigned', 'checklistComplete'],
      metadata: { label: 'Submit for Unit Review', variant: 'primary' },
    },

    // 2. UnitSubmitted -> AreaVetting
    {
      action: 'forward_area',
      from: PAYROLL_STATES.UNIT_SUBMITTED,
      to: PAYROLL_STATES.AREA_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_FINANCE_MANAGER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Forward to Area Office for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_STATES.UNIT_SUBMITTED,
      to: PAYROLL_STATES.AREA_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_FINANCE_MANAGER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Forward to Area Office for Vetting', variant: 'primary' },
    },

    // 3. AreaVetting -> HqVetting
    {
      action: 'forward_hq',
      from: PAYROLL_STATES.AREA_VETTING,
      to: PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete', 'valuationReconciled'],
      metadata: { label: 'Forward to HQ for Vetting', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_STATES.AREA_VETTING,
      to: PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete', 'valuationReconciled'],
      metadata: { label: 'Forward to HQ for Vetting', variant: 'primary' },
    },

    // 4. HqVetting -> DirectorConsent
    {
      action: 'submit_directors',
      from: PAYROLL_STATES.HQ_VETTING,
      to: PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Submit Physical File for Director Consent', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_STATES.HQ_VETTING,
      to: PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Submit Physical File for Director Consent', variant: 'primary' },
    },

    // 5. DirectorConsent -> CmdSanction (offline milestone recorded by HQ L&RE)
    {
      action: 'submit_cmd',
      from: PAYROLL_STATES.DIRECTOR_CONSENT,
      to: PAYROLL_STATES.CMD_SANCTION,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      requiredMilestone: 'DIRECTOR_CONSENT',
      autoProgressable: true,
      metadata: { label: 'Record Director Consent & Submit for CMD Sanction', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_STATES.DIRECTOR_CONSENT,
      to: PAYROLL_STATES.CMD_SANCTION,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['checklistComplete'],
      metadata: { label: 'Record Director Consent & Submit for CMD Sanction', variant: 'primary' },
    },

    // 6. CmdSanction -> AwardPublished (Terminal milestone state for M4)
    {
      action: 'publish_award',
      from: PAYROLL_STATES.CMD_SANCTION,
      to: PAYROLL_STATES.AWARD_PUBLISHED,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['milestoneRecorded', 'checklistComplete'],
      requiredMilestone: 'CMD_SANCTION',
      autoProgressable: true,
      metadata: { label: 'Publish Land Compensation Award', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAYROLL_STATES.CMD_SANCTION,
      to: PAYROLL_STATES.AWARD_PUBLISHED,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      guards: ['milestoneRecorded', 'checklistComplete'],
      requiredMilestone: 'CMD_SANCTION',
      metadata: { label: 'Publish Land Compensation Award', variant: 'primary' },
    },

    // 7. Returns (RETURN)
    {
      action: 'RETURN',
      from: PAYROLL_STATES.UNIT_SUBMITTED,
      to: PAYROLL_STATES.DRAFTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.UNIT_SURVEYOR,
        ROLE_NAMES.LAND_CLERK,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Drafting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_STATES.AREA_VETTING,
      to: PAYROLL_STATES.UNIT_SUBMITTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_FINANCE_MANAGER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Unit Submitted', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_STATES.AREA_VETTING,
      to: PAYROLL_STATES.DRAFTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_FINANCE_MANAGER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Drafting for Recalculation', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_STATES.HQ_VETTING,
      to: PAYROLL_STATES.AREA_VETTING,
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
      from: PAYROLL_STATES.DIRECTOR_CONSENT,
      to: PAYROLL_STATES.HQ_VETTING,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to HQ Vetting', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAYROLL_STATES.CMD_SANCTION,
      to: PAYROLL_STATES.DIRECTOR_CONSENT,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Return to Director Consent', variant: 'warning' },
    },

    // 8. Rejections (REJECT) — operational tiers only (UNIT, AREA, HQ L&RE)
    {
      action: 'REJECT',
      from: PAYROLL_STATES.UNIT_SUBMITTED,
      to: PAYROLL_STATES.REJECTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        ROLE_NAMES.COLLIERY_MANAGER,
        ROLE_NAMES.PROJECT_AGENT,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Reject Compensation Payroll', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: PAYROLL_STATES.AREA_VETTING,
      to: PAYROLL_STATES.REJECTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.AREA_OFFICE,
        ROLE_NAMES.AREA_LAND_OFFICER,
        ROLE_NAMES.AREA_GENERAL_MANAGER,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Reject Compensation Payroll', variant: 'danger' },
    },
    {
      action: 'REJECT',
      from: PAYROLL_STATES.HQ_VETTING,
      to: PAYROLL_STATES.REJECTED,
      requiredRoles: [
        TIER_PERMISSION_CODES.HQ_OFFICE,
        ROLE_NAMES.LAND_OFFICER_LRE,
        ROLE_NAMES.GM_LRE,
        ROLE_NAMES.SUPER_ADMINISTRATOR,
      ],
      metadata: { label: 'Reject Compensation Payroll', variant: 'danger' },
    },
  ],
}
