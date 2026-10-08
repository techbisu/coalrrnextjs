import { Result, Ok, Fail } from '@/core'
import { db } from '@/lib/db'
import { edxFactsLoader, EdxFactsLoader } from '../loaders/EdxFactsLoader'

export interface PhaseEdxRule {
  exchangeType: string
  requiredStatus: string
  allowedOutcomes?: string[]
}

export const PHASE_EDX_REQUIREMENTS: Record<string, PhaseEdxRule> = {
  GazetteS4Pending: {
    exchangeType: 'MOC_GAZETTE_S4',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
  },
  GazetteS7Pending: {
    exchangeType: 'MOC_GAZETTE_S7',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
  },
  GazetteS9Pending: {
    exchangeType: 'MOC_GAZETTE_S9',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
  },
  GazetteS11Pending: {
    exchangeType: 'MOC_GAZETTE_S11',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
  },
  DirectorConsentPending: {
    exchangeType: 'DIRECTOR_CONSENT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'CONSENTED'],
  },
  DirectorConsent: {
    exchangeType: 'DIRECTOR_CONSENT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'CONSENTED'],
  },
  CmdSanctionPending: {
    exchangeType: 'CMD_SANCTION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'SANCTIONED'],
  },
  CmdSanction: {
    exchangeType: 'CMD_SANCTION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'SANCTIONED'],
  },
  BoardEscalation: {
    exchangeType: 'BOARD_DEVIATION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'REJECTED'],
  },
  StateLaApplicationPending: {
    exchangeType: 'STATE_LA_APPLICATION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'ACCEPTED', 'SUBMITTED', 'RECORDED'],
  },
  CostDepositPending: {
    exchangeType: 'STATE_COST_DEPOSIT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'DEPOSITED', 'CONFIRMED', 'RECORDED'],
  },
  Sec19Pending: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
  },
}

/**
 * Return / revision target states that represent backward flow or rejection,
 * which are exempt from requiring recorded statutory paper outcomes.
 */
const RETURN_TARGETS_BY_PHASE: Record<string, string[]> = {
  GazetteS4Pending: ['AdministrativeApproval', 'return_to_previous'],
  GazetteS7Pending: ['Sec7Preparation', 'return_to_previous'],
  GazetteS9Pending: ['CensusInProgress', 'return_to_previous'],
  GazetteS11Pending: ['GazetteS9Published', 'return_to_previous'],
  DirectorConsentPending: ['HqVetting', 'return_to_previous'],
  DirectorConsent: ['HqVetting', 'return_to_previous'],
  CmdSanctionPending: ['DirectorConsentPending', 'DirectorConsent', 'return_to_previous'],
  CmdSanction: ['DirectorConsentPending', 'DirectorConsent', 'return_to_previous'],
  StateLaApplicationPending: ['AdministrativeApproval', 'return_to_previous'],
  CostDepositPending: ['StateLaApplicationPending', 'return_to_previous'],
  Sec19Pending: ['CostDepositPending', 'return_to_previous'],
  BoardEscalation: ['AreaVetting', 'return_to_previous'],
}

export class EdxOutcomeGuard {
  constructor(private readonly loader: EdxFactsLoader = edxFactsLoader) {}

  /**
   * Retrieves the statutory exchange requirement for a given phase if one exists.
   */
  getRequirement(phase: string): PhaseEdxRule | undefined {
    return PHASE_EDX_REQUIREMENTS[phase]
  }

  /**
   * Checks if a phase or transition requires an EDX paper outcome before advancing.
   * If targetPhase is provided, returns Ok(true) if the transition is a return/recall/rejection.
   * For forward transitions, verifies that the statutory exchange exists, has status 'RECORDED',
   * and an allowed outcome (e.g. 'APPROVED' / 'PUBLISHED' / 'NOTIFIED').
   */
  async checkPhaseEdxRequirement(
    entityType: string,
    entityId: string,
    currentPhase: string,
    targetPhase?: string
  ): Promise<Result<boolean>> {
    // In dev/test environments with explicit bypass configured, allow transition
    if (process.env.EDX_BYPASS_GUARDS === 'true' || process.env.EDX_MOCK_ALL_SUCCESS === 'true') {
      return Ok(true)
    }

    // Walk-hardened resolution: callers may pass the MICRO group code
    // (Section4Hq, CBA_PREPARATION, …) while the statutory requirements are
    // keyed by the MACRO FSM state (GazetteS4Pending, Drafting, …). Resolve
    // group → required_for_transition first; fall back to the literal key.
    let requirement = PHASE_EDX_REQUIREMENTS[currentPhase]
    if (!requirement) {
      const group = await db.process_step_group.findFirst({
        where: { group_code: currentPhase },
        select: { required_for_transition: true, workflow_state_code: true },
      })
      const targetState = group?.required_for_transition || group?.workflow_state_code
      if (targetState) {
        requirement = PHASE_EDX_REQUIREMENTS[targetState]
      }
    }
    if (!requirement) {
      return Ok(true)
    }

    // If targetPhase indicates a backward/return transition, exempt from statutory outcome check
    if (targetPhase) {
      const knownReturns = RETURN_TARGETS_BY_PHASE[currentPhase]
      if (
        knownReturns?.includes(targetPhase) ||
        targetPhase === 'return_to_previous' ||
        targetPhase.toLowerCase().includes('return') ||
        targetPhase.toLowerCase().includes('recall')
      ) {
        return Ok(true)
      }
    }

    const facts = await this.loader.loadFacts(entityType, entityId)
    const fact = facts[requirement.exchangeType]

    const hasRequiredStatus = fact?.status === requirement.requiredStatus
    const hasAllowedOutcome =
      !requirement.allowedOutcomes ||
      (fact?.outcomeCode != null && requirement.allowedOutcomes.includes(fact.outcomeCode.toUpperCase()))

    if (!hasRequiredStatus || !hasAllowedOutcome) {
      const allowedOutcomes = requirement.allowedOutcomes
      return Fail(
        `Cannot advance from phase "${currentPhase}"${targetPhase ? ` to "${targetPhase}"` : ''}: statutory exchange "${requirement.exchangeType}" requires status "${requirement.requiredStatus}"${
          allowedOutcomes ? ` with outcome in [${allowedOutcomes.join(', ')}]` : ''
        }. Current status: ${fact?.status || 'NOT_DISPATCHED'}, outcome: ${fact?.outcomeCode || 'NONE'}.`
      )
    }

    return Ok(true)
  }

  /**
   * Transition-level guard method checking both fromState and toState.
   */
  async checkTransitionEdxRequirement(
    entityType: string,
    entityId: string,
    fromState: string,
    toState: string
  ): Promise<Result<boolean>> {
    return this.checkPhaseEdxRequirement(entityType, entityId, fromState, toState)
  }
}

export const edxOutcomeGuard = new EdxOutcomeGuard()
