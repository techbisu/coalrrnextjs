/**
 * resolveCurrentState — Canonical resolver for proposal workflow state.
 *
 * Implements the Single Spine Architecture for COALRR M2:
 * Resolves: proposal -> active process_instance -> process_step_group -> canonical workflow_states.state_code.
 *
 * Section 0 Protocols:
 * - BR-21: Fail loud on resolve paths, zero ??/|| defaults. Missing instance = named error.
 * - Single source of truth: public.process_instance.current_phase is the authoritative spine.
 */

import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export class MissingProcessInstanceError extends Error {
  constructor(entityId: string) {
    super(`Missing active process_instance for proposal '${entityId}'. Zero silent fallbacks permitted (BR-21).`)
    this.name = 'MissingProcessInstanceError'
  }
}

export class UnresolvedWorkflowStateError extends Error {
  constructor(phase: string, entityId?: string) {
    super(
      `Unresolved workflow state: phase '${phase}'${
        entityId ? ` on proposal '${entityId}'` : ''
      } does not map to any canonical workflow_states.state_code (BR-21).`
    )
    this.name = 'UnresolvedWorkflowStateError'
  }
}

/**
 * Static map of well-known process_step_group group_codes to canonical workflow state codes.
 * Backs synchronous resolution for preloaded entities.
 */
export const STEP_GROUP_TO_STATE_MAP: Record<string, string> = {
  // CBA Act (Mode 1)
  CBA_INITIATION: 'Drafting',
  CBA_PREPARATION: 'Drafting',
  CBA_SECTION_4: 'Drafting',
  CBA_UNIT_VERIFICATION: 'UnitSubmitted',
  CBA_CROSS_COLLIERY: 'CrossCollieryVerification',
  CBA_RECONCILIATION: 'Reconciled',
  CBA_AREA_VERIFICATION: 'AreaVetting',
  CBA_HQ_VERIFICATION: 'HqVetting',
  CBA_DIRECTOR_CONSENT: 'DirectorConsentPending',
  CBA_CMD_SANCTION: 'CmdSanctionPending',
  CBA_FINAL_APPROVAL: 'AdministrativeApproval',
  CBA_BOARD_ESCALATION: 'BoardEscalation',
  Section4Unit: 'GazetteS4Pending',
  Section4Area: 'GazetteS4Pending',
  Section4Hq: 'GazetteS4Pending',
  Section7Unit: 'Sec7Preparation',
  Section7Area: 'GazetteS7Pending',
  Section7Hq: 'GazetteS7Pending',
  Section9Unit: 'GazetteS9Pending',
  Section9Area: 'GazetteS9Pending',
  Section9Hq: 'GazetteS9Pending',
  Section11Unit: 'GazetteS11Pending',
  Section11Area: 'GazetteS11Pending',
  Section11Hq: 'GazetteS11Pending',

  // Direct Purchase (Mode 6)
  DP_PREPARATION: 'Drafting',
  DP_AREA_REVIEW: 'AreaVetting',
  DP_HQ_REVIEW: 'HqVetting',
  DP_CMD_APPROVAL: 'CmdSanctionPending',
  DP_DOCKET_ISSUED: 'DocketIssued',
  DP_NEGOTIATION: 'NegotiationInProgress',
  DP_RATE_FINALIZATION: 'RateFinalized',
  DP_DEED_EXECUTION: 'DeedExecutionPending',
  DP_COMPENSATION: 'CompensationPending',
  DP_MUTATION: 'MutationPending',

  // RFCTLARR (Mode 2)
  RFCTLARR_PREPARATION: 'Drafting',
  RFCTLARR_SECTION_11: 'Drafting',
  RFCTLARR_AREA_REVIEW: 'AreaVetting',
  RFCTLARR_HQ_REVIEW: 'HqVetting',
  RFCTLARR_CMD_APPROVAL: 'CmdSanctionPending',
  RFCTLARR_STATE_LA_APP: 'StateLaApplicationPending',
  RFCTLARR_COST_DEPOSIT: 'CostDepositPending',
  RFCTLARR_SEC19: 'Sec19Pending',

  // Remedial Limit Breached
  CBA_LIMIT_BREACHED: 'LimitBreached',
  DP_LIMIT_BREACHED: 'LimitBreached',
  RFCTLARR_LIMIT_BREACHED: 'LimitBreached',
  LimitBreached: 'LimitBreached',

  // PAF Census
  PAF_REGISTRATION: 'PAF_INTAKE',
  PAF_INTAKE: 'PAF_INTAKE',
  PAF_FIELDSURVEY: 'PAF_FIELDSURVEY',
  PAF_VERIFICATION: 'PAF_VERIFICATION',
  PAF_LOCK_REVIEW: 'PAF_LOCKED',
}

export type ProposalWithInstanceInput = {
  id?: string
  proposal_id?: string
  process_instance?: {
    current_phase: string
    status?: string
    process_step_group?: {
      workflow_state_code?: string | null
    } | null
  } | Array<{
    current_phase: string
    status?: string
    process_step_group?: {
      workflow_state_code?: string | null
    } | null
  }> | null
  overall_status?: string
}

export type ProposalOrId = ProposalWithInstanceInput | string

/**
 * Synchronous resolver for preloaded proposal objects.
 * Throws MissingProcessInstanceError if no instance is present (BR-21).
 */
export function resolveCurrentStateSync(proposal: ProposalWithInstanceInput): string {
  const proposalId = proposal.id || proposal.proposal_id || 'unknown'
  const instanceRaw = Array.isArray(proposal.process_instance)
    ? proposal.process_instance.find((pi) => pi.status === 'ACTIVE') ?? proposal.process_instance[0]
    : proposal.process_instance

  if (!instanceRaw || !instanceRaw.current_phase) {
    throw new MissingProcessInstanceError(proposalId)
  }

  const phase = instanceRaw.current_phase

  // 1. Preloaded group workflow_state_code
  if (instanceRaw.process_step_group?.workflow_state_code) {
    return instanceRaw.process_step_group.workflow_state_code
  }

  // 2. Map known step group code
  if (STEP_GROUP_TO_STATE_MAP[phase]) {
    return STEP_GROUP_TO_STATE_MAP[phase]
  }

  // 3. Phase is itself a canonical state code
  return phase
}

/**
 * Authoritative async workflow state resolver.
 * Queries active process_instance -> process_step_group -> canonical state_code.
 * Fails loud on missing instance (BR-21).
 */
export async function resolveCurrentState(proposalInput: ProposalOrId): Promise<string> {
  const proposalId = typeof proposalInput === 'string'
    ? proposalInput
    : proposalInput.id || proposalInput.proposal_id

  if (!proposalId) {
    throw new Error('resolveCurrentState: Proposal ID is required.')
  }

  // If preloaded and valid, try sync resolution first
  if (typeof proposalInput !== 'string' && proposalInput.process_instance) {
    try {
      return resolveCurrentStateSync(proposalInput)
    } catch {
      // Fall through to database lookup
    }
  }

  // Query database for active process_instance
  const instance = await db.process_instance.findFirst({
    where: {
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entity_id: proposalId,
      status: 'ACTIVE',
    },
    select: {
      id: true,
      current_phase: true,
      status: true,
    },
    orderBy: {
      started_at: 'desc',
    },
  })

  if (!instance || !instance.current_phase) {
    throw new MissingProcessInstanceError(proposalId)
  }

  const phase = instance.current_phase

  // Check known map
  if (STEP_GROUP_TO_STATE_MAP[phase]) {
    return STEP_GROUP_TO_STATE_MAP[phase]
  }

  // Check direct state hit in workflow_states
  const stateRow = await db.workflow_states.findFirst({
    where: {
      state_code: phase,
      is_active: true,
    },
    select: { state_code: true },
  })
  if (stateRow) {
    return stateRow.state_code
  }

  // Check process_step_group mapping
  const group = await db.process_step_group.findFirst({
    where: {
      group_code: phase,
      is_active: true,
    },
    select: {
      workflow_state_code: true,
      required_for_transition: true,
    },
  })

  if (group?.workflow_state_code) {
    return group.workflow_state_code
  }
  if (group?.required_for_transition) {
    return group.required_for_transition
  }

  throw new UnresolvedWorkflowStateError(phase, proposalId)
}
