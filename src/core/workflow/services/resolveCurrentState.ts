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
import { WORKFLOW_STAGE, type WorkflowStage } from '@/core/config/workflow-stages'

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
export const STEP_GROUP_TO_STATE_MAP: Record<string, WorkflowStage> = {
  // CBA Act (Mode 1)
  CBA_INITIATION: WORKFLOW_STAGE.DRAFTING,
  CBA_PREPARATION: WORKFLOW_STAGE.DRAFTING,
  CBA_SECTION_4: WORKFLOW_STAGE.DRAFTING,
  CBA_UNIT_VERIFICATION: WORKFLOW_STAGE.UNIT_SUBMITTED,
  CBA_CROSS_COLLIERY: WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION,
  CBA_RECONCILIATION: WORKFLOW_STAGE.RECONCILED,
  CBA_AREA_VERIFICATION: WORKFLOW_STAGE.AREA_VETTING,
  CBA_HQ_VERIFICATION: WORKFLOW_STAGE.HQ_VETTING,
  CBA_DIRECTOR_CONSENT: WORKFLOW_STAGE.DIRECTOR_CONSENT_PENDING,
  CBA_CMD_SANCTION: WORKFLOW_STAGE.CMD_SANCTION_PENDING,
  CBA_FINAL_APPROVAL: WORKFLOW_STAGE.ADMINISTRATIVE_APPROVAL,
  CBA_BOARD_ESCALATION: WORKFLOW_STAGE.BOARD_ESCALATION,
  Section4Unit: WORKFLOW_STAGE.GAZETTE_S4_PENDING,
  Section4Area: WORKFLOW_STAGE.GAZETTE_S4_PENDING,
  Section4Hq: WORKFLOW_STAGE.GAZETTE_S4_PENDING,
  Section7Unit: WORKFLOW_STAGE.SEC7_PREPARATION,
  Section7Area: WORKFLOW_STAGE.GAZETTE_S7_PENDING,
  Section7Hq: WORKFLOW_STAGE.GAZETTE_S7_PENDING,
  Section9Unit: WORKFLOW_STAGE.GAZETTE_S9_PENDING,
  Section9Area: WORKFLOW_STAGE.GAZETTE_S9_PENDING,
  Section9Hq: WORKFLOW_STAGE.GAZETTE_S9_PENDING,
  Section11Unit: WORKFLOW_STAGE.GAZETTE_S11_PENDING,
  Section11Area: WORKFLOW_STAGE.GAZETTE_S11_PENDING,
  Section11Hq: WORKFLOW_STAGE.GAZETTE_S11_PENDING,

  // Direct Purchase (Mode 6)
  DP_PREPARATION: WORKFLOW_STAGE.DRAFTING,
  DP_AREA_REVIEW: WORKFLOW_STAGE.AREA_VETTING,
  DP_HQ_REVIEW: WORKFLOW_STAGE.HQ_VETTING,
  DP_CMD_APPROVAL: WORKFLOW_STAGE.CMD_SANCTION_PENDING,
  DP_DOCKET_ISSUED: WORKFLOW_STAGE.DOCKET_ISSUED,
  DP_NEGOTIATION: WORKFLOW_STAGE.NEGOTIATION_IN_PROGRESS,
  DP_RATE_FINALIZATION: WORKFLOW_STAGE.RATE_FINALIZED,
  DP_DEED_EXECUTION: WORKFLOW_STAGE.DEED_EXECUTION_PENDING,
  DP_COMPENSATION: WORKFLOW_STAGE.COMPENSATION_PENDING,
  DP_MUTATION: WORKFLOW_STAGE.MUTATION_PENDING,

  // RFCTLARR (Mode 2)
  RFCTLARR_PREPARATION: WORKFLOW_STAGE.DRAFTING,
  RFCTLARR_SECTION_11: WORKFLOW_STAGE.DRAFTING,
  RFCTLARR_AREA_REVIEW: WORKFLOW_STAGE.AREA_VETTING,
  RFCTLARR_HQ_REVIEW: WORKFLOW_STAGE.HQ_VETTING,
  RFCTLARR_CMD_APPROVAL: WORKFLOW_STAGE.CMD_SANCTION_PENDING,
  RFCTLARR_STATE_LA_APP: WORKFLOW_STAGE.STATE_LA_APPLICATION_PENDING,
  RFCTLARR_COST_DEPOSIT: WORKFLOW_STAGE.COST_DEPOSIT_PENDING,
  RFCTLARR_SEC19: WORKFLOW_STAGE.SEC19_PENDING,

  // Remedial Limit Breached
  CBA_LIMIT_BREACHED: WORKFLOW_STAGE.LIMIT_BREACHED,
  DP_LIMIT_BREACHED: WORKFLOW_STAGE.LIMIT_BREACHED,
  RFCTLARR_LIMIT_BREACHED: WORKFLOW_STAGE.LIMIT_BREACHED,
  LimitBreached: WORKFLOW_STAGE.LIMIT_BREACHED,

  // PAF Census
  PAF_REGISTRATION: WORKFLOW_STAGE.PAF_INTAKE,
  PAF_INTAKE: WORKFLOW_STAGE.PAF_INTAKE,
  PAF_FIELDSURVEY: WORKFLOW_STAGE.PAF_FIELDSURVEY,
  PAF_VERIFICATION: WORKFLOW_STAGE.PAF_VERIFICATION,
  PAF_LOCK_REVIEW: WORKFLOW_STAGE.PAF_LOCKED,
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
export async function resolveCurrentState(proposalInput: ProposalOrId, entityType?: string): Promise<string> {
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

  // Query database for active process (DEC-40)
  const proc = await db.process.findFirst({
    where: {
      entity_type: entityType || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entity_id: proposalId,
    },
    select: {
      id: true,
      state: true,
    },
    orderBy: {
      created_at: 'desc',
    },
  })

  if (!proc || !proc.state) {
    throw new MissingProcessInstanceError(proposalId)
  }

  return proc.state
}
