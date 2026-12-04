/**
 * src/core/workflow/flows/paf.flow.ts
 *
 * Project Affected Family (PAF) Baseline Census State Machine (11 states)
 * Module: PAF_CENSUS
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { FlowDefinition } from '../spine/types'

/**
 * Flow code for the per-family PAF census record machine.
 *
 * Distinct from the roll-level `PAF_CENSUS` machine below: that one models the
 * publication of a census roll (draft publication, objection window, final
 * sanction), while this one models a single `paf.paf_family` record moving
 * INTAKE -> FIELDSURVEY -> VERIFICATION -> LOCKED.
 *
 * The state codes here are the canonical vocabulary already used by the
 * database (`workflow_state`, `process_step_group`, `paf_family.census_state`),
 * by `PafWorkflowService`, and by `resolveCurrentState`.
 */
export const PAF_FAMILY_FLOW_CODE = 'PAF_FAMILY_CENSUS'

export const PAF_FAMILY_STATES = {
  INTAKE: WORKFLOW_STAGE.PAF_INTAKE,
  FIELDSURVEY: WORKFLOW_STAGE.PAF_FIELDSURVEY,
  VERIFICATION: WORKFLOW_STAGE.PAF_VERIFICATION,
  LOCKED: WORKFLOW_STAGE.PAF_LOCKED,
} as const

export type PafFamilyWorkflowState =
  (typeof PAF_FAMILY_STATES)[keyof typeof PAF_FAMILY_STATES]

/**
 * Canonical per-family PAF census machine.
 *
 * Authorization is deliberately NOT encoded as `requiredRoles` here: the API
 * layer already enforces the canonical `paf.*` permissions via `authorizeApi`,
 * and duplicating role names in a second vocabulary is exactly the drift this
 * fix removes. Guards are DB-backed and fail closed.
 */
export const pafFamilyFlow: FlowDefinition = {
  flowCode: PAF_FAMILY_FLOW_CODE,
  moduleCode: MODULE_CODES.PAF_CENSUS,
  initialState: PAF_FAMILY_STATES.INTAKE,
  states: {
    [PAF_FAMILY_STATES.INTAKE]: {
      code: PAF_FAMILY_STATES.INTAKE,
      label: 'PAF Intake',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [PAF_FAMILY_STATES.FIELDSURVEY]: {
      code: PAF_FAMILY_STATES.FIELDSURVEY,
      label: 'Field Survey Submitted',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [PAF_FAMILY_STATES.VERIFICATION]: {
      code: PAF_FAMILY_STATES.VERIFICATION,
      label: 'Area Officer Verification',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [PAF_FAMILY_STATES.LOCKED]: {
      code: PAF_FAMILY_STATES.LOCKED,
      label: 'Census Locked',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'PAF_SUBMIT_FIELD_SURVEY',
      from: PAF_FAMILY_STATES.INTAKE,
      to: PAF_FAMILY_STATES.FIELDSURVEY,
      metadata: { label: 'Submit Biometric & Structure Field Survey', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAF_FAMILY_STATES.INTAKE,
      to: PAF_FAMILY_STATES.FIELDSURVEY,
      metadata: { label: 'Submit Biometric & Structure Field Survey', variant: 'primary' },
    },
    {
      action: 'PAF_RETURN_TO_INTAKE',
      from: PAF_FAMILY_STATES.FIELDSURVEY,
      to: PAF_FAMILY_STATES.INTAKE,
      metadata: { label: 'Return Survey for Correction', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAF_FAMILY_STATES.FIELDSURVEY,
      to: PAF_FAMILY_STATES.INTAKE,
      metadata: { label: 'Return Survey for Correction', variant: 'warning' },
    },
    {
      action: 'PAF_FORWARD_VERIFICATION',
      from: PAF_FAMILY_STATES.FIELDSURVEY,
      to: PAF_FAMILY_STATES.VERIFICATION,
      guards: ['pafAssetsRecorded', 'pafNoUnresolvedFlaggedAssets', 'checklistComplete'],
      metadata: { label: 'Forward for Area Officer Statutory Verification', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PAF_FAMILY_STATES.FIELDSURVEY,
      to: PAF_FAMILY_STATES.VERIFICATION,
      guards: ['pafAssetsRecorded', 'pafNoUnresolvedFlaggedAssets', 'checklistComplete'],
      metadata: { label: 'Forward for Area Officer Statutory Verification', variant: 'primary' },
    },
    {
      action: 'PAF_RETURN_TO_SURVEY',
      from: PAF_FAMILY_STATES.VERIFICATION,
      to: PAF_FAMILY_STATES.FIELDSURVEY,
      metadata: { label: 'Return Verification for Discrepancy Survey', variant: 'warning' },
    },
    {
      action: 'RETURN',
      from: PAF_FAMILY_STATES.VERIFICATION,
      to: PAF_FAMILY_STATES.FIELDSURVEY,
      metadata: { label: 'Return Verification for Discrepancy Survey', variant: 'warning' },
    },
    {
      action: 'PAF_LOCK_CENSUS_RECORD',
      from: PAF_FAMILY_STATES.VERIFICATION,
      to: PAF_FAMILY_STATES.LOCKED,
      guards: [
        'pafPanVerified',
        'pafMembersVerified',
        'pafAssetsRecorded',
        'pafNoUnresolvedFlaggedAssets',
        'checklistComplete',
      ],
      metadata: { label: 'GM Final Review & Seal PAF Card', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: PAF_FAMILY_STATES.VERIFICATION,
      to: PAF_FAMILY_STATES.LOCKED,
      guards: [
        'pafPanVerified',
        'pafMembersVerified',
        'pafAssetsRecorded',
        'pafNoUnresolvedFlaggedAssets',
        'checklistComplete',
      ],
      metadata: { label: 'GM Final Review & Seal PAF Card', variant: 'secondary' },
    },
  ],
}

/**
 * Roll-level census publication machine (draft publish -> objections -> sanction).
 * Retained for the roll lifecycle; NOT used for per-family records.
 */
export const PAF_CENSUS_STATES = {
  DRAFT: 'DRAFT',
  ENUMERATION_STARTED: 'ENUMERATION_STARTED',
  SOCIO_ECONOMIC_SURVEYED: 'SOCIO_ECONOMIC_SURVEYED',
  HOMESTEAD_CLASSIFIED: 'HOMESTEAD_CLASSIFIED',
  DRAFT_PUBLISHED: 'DRAFT_PUBLISHED',
  OBJECTION_PERIOD_OPEN: 'OBJECTION_PERIOD_OPEN',
  OBJECTIONS_DISPOSED: 'OBJECTIONS_DISPOSED',
  FINAL_CENSUS_APPROVED: 'FINAL_CENSUS_APPROVED',
  CARDS_ISSUED: 'CARDS_ISSUED',
  LOCKED: 'LOCKED',
  SUPERSEDED: 'SUPERSEDED',
} as const

export type PafCensusState = (typeof PAF_CENSUS_STATES)[keyof typeof PAF_CENSUS_STATES]

export const pafCensusFlow: FlowDefinition = {
  flowCode: 'PAF_CENSUS',
  moduleCode: MODULE_CODES.PAF_CENSUS,
  initialState: PAF_CENSUS_STATES.DRAFT,
  states: {
    [PAF_CENSUS_STATES.DRAFT]: {
      code: PAF_CENSUS_STATES.DRAFT,
      label: 'Draft Census Roll',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
    },
    [PAF_CENSUS_STATES.ENUMERATION_STARTED]: {
      code: PAF_CENSUS_STATES.ENUMERATION_STARTED,
      label: 'Field Enumeration In Progress',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED]: {
      code: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      label: 'Socio-Economic Profiling Captured',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
    },
    [PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED]: {
      code: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      label: 'Displaced vs Affected Classified',
      assignedRole: ROLE_NAMES.LAND_CLERK,
    },
    [PAF_CENSUS_STATES.DRAFT_PUBLISHED]: {
      code: PAF_CENSUS_STATES.DRAFT_PUBLISHED,
      label: 'Draft Census Gazette Published',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
    },
    [PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN]: {
      code: PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN,
      label: 'Public Objection Period Open (30 Days)',
      assignedRole: ROLE_NAMES.AREA_LAND_OFFICER,
    },
    [PAF_CENSUS_STATES.OBJECTIONS_DISPOSED]: {
      code: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      label: 'Objections Formally Disposed',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED]: {
      code: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      label: 'Final PAF Census Roll Sanctioned',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [PAF_CENSUS_STATES.CARDS_ISSUED]: {
      code: PAF_CENSUS_STATES.CARDS_ISSUED,
      label: 'QR Entitlement Identity Cards Issued',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
    },
    [PAF_CENSUS_STATES.LOCKED]: {
      code: PAF_CENSUS_STATES.LOCKED,
      label: 'Census Roll Cryptographically Sealed',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
      isTerminal: true,
    },
    [PAF_CENSUS_STATES.SUPERSEDED]: {
      code: PAF_CENSUS_STATES.SUPERSEDED,
      label: 'Census Superseded by Re-survey',
      assignedRole: ROLE_NAMES.SUPER_ADMINISTRATOR,
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'START_ENUMERATION',
      from: PAF_CENSUS_STATES.DRAFT,
      to: PAF_CENSUS_STATES.ENUMERATION_STARTED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Start Door-to-Door Enumeration', variant: 'primary' },
    },
    {
      action: 'SURVEY_SOCIO_ECONOMIC',
      from: PAF_CENSUS_STATES.ENUMERATION_STARTED,
      to: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Capture Socio-Economic Profiles', variant: 'primary' },
    },
    {
      action: 'CLASSIFY_HOMESTEAD',
      from: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      to: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Classify Structure & Displaced Status', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      to: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.LAND_CLERK, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for Enumeration Rectification', variant: 'warning' },
    },
    {
      action: 'PUBLISH_DRAFT',
      from: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      to: PAF_CENSUS_STATES.DRAFT_PUBLISHED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Publish Preliminary Census List', variant: 'primary' },
    },
    {
      action: 'OPEN_OBJECTIONS',
      from: PAF_CENSUS_STATES.DRAFT_PUBLISHED,
      to: PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Open Statutory Objection Window', variant: 'primary' },
    },
    {
      action: 'DISPOSE_OBJECTIONS',
      from: PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN,
      to: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Dispose Claims & Objections', variant: 'primary' },
    },
    {
      action: 'APPROVE_FINAL',
      from: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      to: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Sanction Final Census', variant: 'primary' },
    },
    {
      action: 'ISSUE_CARDS',
      from: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      to: PAF_CENSUS_STATES.CARDS_ISSUED,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Issue Digital Smart Cards', variant: 'primary' },
    },
    {
      action: 'LOCK_CENSUS',
      from: PAF_CENSUS_STATES.CARDS_ISSUED,
      to: PAF_CENSUS_STATES.LOCKED,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      guards: ['pafPanVerified', 'pafMembersVerified'],
      metadata: { label: 'Lock Census Roll', variant: 'secondary' },
    },
    {
      action: 'SUPERSEDE',
      from: PAF_CENSUS_STATES.LOCKED,
      to: PAF_CENSUS_STATES.SUPERSEDED,
      requiredRoles: [ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Supersede Census Record', variant: 'danger' },
    },
  ],
}
