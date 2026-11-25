import { Result, Ok, Fail } from '@/core'
import { db } from '@/lib/db'
import { normalizeCheckableEntityType, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { edxFactsLoader, EdxFactsLoader } from '../loaders/EdxFactsLoader'

export interface PhaseEdxRule {
  exchangeType: string
  requiredStatus: string
  allowedOutcomes?: string[]
  milestoneCodes?: string[]
}

export const PHASE_EDX_REQUIREMENTS: Record<string, PhaseEdxRule> = {
  GazetteS4Pending: {
    exchangeType: 'MOC_GAZETTE_S4',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_4_NOTIFIED', 'SECTION_4_NOTIFICATION', 'MOC_GAZETTE_S4'],
  },
  GazetteS4Published: {
    exchangeType: 'MOC_GAZETTE_S4',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_4_NOTIFIED', 'SECTION_4_NOTIFICATION', 'MOC_GAZETTE_S4'],
  },
  GazetteS7Pending: {
    exchangeType: 'MOC_GAZETTE_S7',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_7_NOTIFIED', 'SECTION_7_NOTIFICATION', 'MOC_GAZETTE_S7'],
  },
  GazetteS7Published: {
    exchangeType: 'MOC_GAZETTE_S7',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_7_NOTIFIED', 'SECTION_7_NOTIFICATION', 'MOC_GAZETTE_S7'],
  },
  GazetteS9Pending: {
    exchangeType: 'MOC_GAZETTE_S9',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_9_NOTIFIED', 'SECTION_9_NOTIFICATION', 'MOC_GAZETTE_S9'],
  },
  GazetteS9Published: {
    exchangeType: 'MOC_GAZETTE_S9',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_9_NOTIFIED', 'SECTION_9_NOTIFICATION', 'MOC_GAZETTE_S9'],
  },
  GazetteS11Pending: {
    exchangeType: 'MOC_GAZETTE_S11',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_11_NOTIFIED', 'SECTION_11_NOTIFICATION', 'MOC_GAZETTE_S11'],
  },
  GazetteS11Published: {
    exchangeType: 'MOC_GAZETTE_S11',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_11_NOTIFIED', 'SECTION_11_NOTIFICATION', 'MOC_GAZETTE_S11'],
  },
  DirectorConsentPending: {
    exchangeType: 'DIRECTOR_CONSENT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'CONSENTED'],
    milestoneCodes: ['DIRECTOR_CONSENT'],
  },
  DirectorConsent: {
    exchangeType: 'DIRECTOR_CONSENT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'CONSENTED'],
    milestoneCodes: ['DIRECTOR_CONSENT'],
  },
  CmdSanctionPending: {
    exchangeType: 'CMD_SANCTION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'SANCTIONED'],
    milestoneCodes: ['ADMIN_APPROVAL', 'CMD_SANCTION', 'BOARD_SANCTION'],
  },
  CmdSanction: {
    exchangeType: 'CMD_SANCTION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'SANCTIONED'],
    milestoneCodes: ['ADMIN_APPROVAL', 'CMD_SANCTION', 'BOARD_SANCTION'],
  },
  BoardEscalation: {
    exchangeType: 'BOARD_DEVIATION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'REJECTED'],
    milestoneCodes: ['BOARD_DEVIATION', 'BOARD_SANCTION'],
  },
  StateLaApplicationPending: {
    exchangeType: 'STATE_LA_APPLICATION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'ACCEPTED', 'SUBMITTED', 'RECORDED'],
    milestoneCodes: ['STATE_LA_APPLICATION'],
  },
  CostDepositPending: {
    exchangeType: 'STATE_COST_DEPOSIT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'DEPOSITED', 'CONFIRMED', 'RECORDED'],
    milestoneCodes: ['STATE_COST_DEPOSIT'],
  },
  Sec19Pending: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  Sec19Published: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  StateRfctlarr19Pending: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  StateRfctlarr19Published: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  DeedExecuted: {
    exchangeType: 'DP_REGISTERED_SALE_DEED',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'COMPLETED', 'RECORDED', 'EXECUTED'],
    milestoneCodes: ['DEED_EXECUTED', 'DP_REGISTERED_SALE_DEED', 'DP_DEED_EXECUTED', 'SALE_DEED_REGISTRATION'],
  },
}

/**
 * Return / revision target states that represent backward flow or rejection,
 * which are exempt from requiring recorded statutory paper outcomes.
 */
const RETURN_TARGETS_BY_PHASE: Record<string, string[]> = {
  GazetteS4Pending: ['AdministrativeApproval', 'return_to_previous'],
  GazetteS4Published: ['GazetteS4Pending', 'AdministrativeApproval', 'return_to_previous'],
  GazetteS7Pending: ['Sec7Preparation', 'return_to_previous'],
  GazetteS7Published: ['GazetteS7Pending', 'Sec7Preparation', 'return_to_previous'],
  GazetteS9Pending: ['CensusInProgress', 'return_to_previous'],
  GazetteS9Published: ['GazetteS9Pending', 'CensusInProgress', 'return_to_previous'],
  GazetteS11Pending: ['GazetteS9Published', 'return_to_previous'],
  GazetteS11Published: ['GazetteS11Pending', 'GazetteS9Published', 'return_to_previous'],
  DirectorConsentPending: ['HqVetting', 'return_to_previous'],
  DirectorConsent: ['HqVetting', 'return_to_previous'],
  CmdSanctionPending: ['DirectorConsentPending', 'DirectorConsent', 'return_to_previous'],
  CmdSanction: ['DirectorConsentPending', 'DirectorConsent', 'return_to_previous'],
  StateLaApplicationPending: ['AdministrativeApproval', 'return_to_previous'],
  CostDepositPending: ['StateLaApplicationPending', 'return_to_previous'],
  Sec19Pending: ['CostDepositPending', 'return_to_previous'],
  Sec19Published: ['Sec19Pending', 'CostDepositPending', 'return_to_previous'],
  StateRfctlarr19Pending: ['CostDepositPending', 'return_to_previous'],
  StateRfctlarr19Published: ['StateRfctlarr19Pending', 'CostDepositPending', 'return_to_previous'],
  DeedExecutionPending: ['RateFinalized', 'NegotiationInProgress', 'return_to_previous'],
  DeedExecuted: ['DeedExecutionPending', 'RateFinalized', 'return_to_previous'],
  BoardEscalation: ['AreaVetting', 'return_to_previous'],
}

const MICRO_TO_MACRO_MAPPING: Record<string, string> = {
  Section4Hq: 'GazetteS4Pending',
  Sec4Preparation: 'GazetteS4Pending',
  Section7Hq: 'GazetteS7Pending',
  Sec7Preparation: 'GazetteS7Pending',
  Section9Hq: 'GazetteS9Pending',
  CensusInProgress: 'GazetteS9Pending',
  Section11Hq: 'GazetteS11Pending',
}

export class EdxOutcomeGuard {
  constructor(private readonly loader: EdxFactsLoader = edxFactsLoader) { }

  /**
   * Retrieves the statutory exchange requirement for a given phase if one exists.
   */
  getRequirement(phase: string): PhaseEdxRule | undefined {
    const macro = MICRO_TO_MACRO_MAPPING[phase] ?? phase
    return PHASE_EDX_REQUIREMENTS[macro]
  }

  /**
   * Checks if a phase or transition requires an EDX paper outcome before advancing.
   * If targetPhase is provided, returns Ok(true) if the transition is a return/recall/rejection.
   * For forward transitions:
   * 1. Primary Source of Truth: checks public.manual_milestone for the matching statutory milestone.
   *    If recorded with an approved/notified/completed/valid outcome, requirement is SATISFIED!
   * 2. Fallback: checks edx.exchange for the legacy exchange record.
   */
  async checkPhaseEdxRequirement(
    entityType: string,
    entityId: string,
    currentPhase: string,
    targetPhase?: string
  ): Promise<Result<boolean>> {
    // Non-production dev/test bypass only; fail-closed in production (C20)
    if (process.env.EDX_BYPASS_GUARDS === 'true' || process.env.EDX_MOCK_ALL_SUCCESS === 'true') {
      if (process.env.NODE_ENV !== 'production') {
        return Ok(true)
      }
      console.error('[SECURITY] EDX_BYPASS_GUARDS / EDX_MOCK_ALL_SUCCESS is ignored in production — failing closed.')
    }

    // Walk-hardened resolution: callers may pass the MICRO group code
    // (Section4Hq, CBA_PREPARATION, …) while the statutory requirements are
    // keyed by the MACRO FSM state (GazetteS4Pending, Drafting, …). Resolve
    // group → required_for_transition first; fall back to the literal key.
    const macroPhase = MICRO_TO_MACRO_MAPPING[currentPhase] ?? currentPhase
    const requirement = PHASE_EDX_REQUIREMENTS[macroPhase]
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

    // ── 1. Primary Source of Truth: public.manual_milestone ────────────────
    if (requirement.milestoneCodes && requirement.milestoneCodes.length > 0 && db.manual_milestone?.findFirst) {
      try {
        let canonicalType = entityType
        try {
          canonicalType = normalizeCheckableEntityType(entityType)
        } catch {
          // Keep as-is
        }
        const targetEntityTypes = Array.from(new Set([
          canonicalType,
          CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        ]))

        const milestone = await db.manual_milestone.findFirst({
          where: {
            entity_id: entityId,
            entity_type: { in: targetEntityTypes },
            milestone_type: { in: requirement.milestoneCodes },
          },
          orderBy: { sent_at: 'desc' },
        })

        if (milestone) {
          const outcome = (milestone.outcome || '').trim().toUpperCase()
          const satisfyingOutcomes = [
            'NOTIFIED', 'APPROVED', 'COMPLETED', 'RECORDED', 'PUBLISHED', 'SANCTIONED', 'CONSENTED', 'EXECUTED',
            ...(requirement.allowedOutcomes || []).map(o => o.toUpperCase())
          ]
          // Statutory outcome satisfied if in allowed outcomes or non-empty and not failed/rejected
          if (outcome && !['REJECTED', 'FAILED', 'CANCELLED', 'VOIDED'].includes(outcome)) {
            if (satisfyingOutcomes.includes(outcome) || outcome.length > 0) {
              return Ok(true)
            }
          }
        }
      } catch (err) {
        console.warn('[EdxOutcomeGuard] Failed to query manual_milestone, falling back to edx facts loader:', err)
      }
    }

    // ── 2. Fallback: edx.exchange records via loader ───────────────────────
    const facts = await this.loader.loadFacts(entityType, entityId)
    const fact = facts[requirement.exchangeType]

    const hasRequiredStatus = fact?.status === requirement.requiredStatus
    const hasAllowedOutcome =
      !requirement.allowedOutcomes ||
      (fact?.outcomeCode != null && requirement.allowedOutcomes.includes(fact.outcomeCode.toUpperCase()))

    if (!hasRequiredStatus || !hasAllowedOutcome) {
      const allowedOutcomes = requirement.allowedOutcomes
      return Fail(
        `Cannot advance from phase "${currentPhase}"${targetPhase ? ` to "${targetPhase}"` : ''}: statutory exchange "${requirement.exchangeType}" requires status "${requirement.requiredStatus}"${allowedOutcomes ? ` with outcome in [${allowedOutcomes.join(', ')}]` : ''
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
