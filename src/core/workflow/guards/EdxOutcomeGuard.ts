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
  GAZETTE_S4_PENDING: {
    exchangeType: 'MOC_GAZETTE_S4',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_4_NOTIFIED', 'SECTION_4_NOTIFICATION', 'MOC_GAZETTE_S4'],
  },
  GAZETTE_S4_PUBLISHED: {
    exchangeType: 'MOC_GAZETTE_S4',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_4_NOTIFIED', 'SECTION_4_NOTIFICATION', 'MOC_GAZETTE_S4'],
  },
  GAZETTE_S7_PENDING: {
    exchangeType: 'MOC_GAZETTE_S7',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_7_NOTIFIED', 'SECTION_7_NOTIFICATION', 'MOC_GAZETTE_S7'],
  },
  GAZETTE_S7_PUBLISHED: {
    exchangeType: 'MOC_GAZETTE_S7',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_7_NOTIFIED', 'SECTION_7_NOTIFICATION', 'MOC_GAZETTE_S7'],
  },
  GAZETTE_S9_PENDING: {
    exchangeType: 'MOC_GAZETTE_S9',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_9_NOTIFIED', 'SECTION_9_NOTIFICATION', 'MOC_GAZETTE_S9'],
  },
  GAZETTE_S9_PUBLISHED: {
    exchangeType: 'MOC_GAZETTE_S9',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_9_NOTIFIED', 'SECTION_9_NOTIFICATION', 'MOC_GAZETTE_S9'],
  },
  GAZETTE_S11_PENDING: {
    exchangeType: 'MOC_GAZETTE_S11',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_11_NOTIFIED', 'SECTION_11_NOTIFICATION', 'MOC_GAZETTE_S11'],
  },
  GAZETTE_S11_PUBLISHED: {
    exchangeType: 'MOC_GAZETTE_S11',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['SEC_11_NOTIFIED', 'SECTION_11_NOTIFICATION', 'MOC_GAZETTE_S11'],
  },
  DIRECTOR_CONSENT_PENDING: {
    exchangeType: 'DIRECTOR_CONSENT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'CONSENTED'],
    milestoneCodes: ['DIRECTOR_CONSENT'],
  },
  DIRECTOR_CONSENT: {
    exchangeType: 'DIRECTOR_CONSENT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'CONSENTED'],
    milestoneCodes: ['DIRECTOR_CONSENT'],
  },
  CMD_SANCTION_PENDING: {
    exchangeType: 'CMD_SANCTION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'SANCTIONED'],
    milestoneCodes: ['ADMIN_APPROVAL', 'CMD_SANCTION', 'BOARD_SANCTION'],
  },
  CMD_SANCTION: {
    exchangeType: 'CMD_SANCTION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'SANCTIONED'],
    milestoneCodes: ['ADMIN_APPROVAL', 'CMD_SANCTION', 'BOARD_SANCTION'],
  },
  BOARD_ESCALATION: {
    exchangeType: 'BOARD_DEVIATION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'REJECTED'],
    milestoneCodes: ['BOARD_DEVIATION', 'BOARD_SANCTION'],
  },
  STATE_LA_APPLICATION_PENDING: {
    exchangeType: 'STATE_LA_APPLICATION',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'ACCEPTED', 'SUBMITTED', 'RECORDED'],
    milestoneCodes: ['STATE_LA_APPLICATION'],
  },
  COST_DEPOSIT_PENDING: {
    exchangeType: 'STATE_COST_DEPOSIT',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'DEPOSITED', 'CONFIRMED', 'RECORDED'],
    milestoneCodes: ['STATE_COST_DEPOSIT'],
  },
  SEC19_PENDING: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  SEC19_PUBLISHED: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  STATE_RFCTLARR_19_PENDING: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  STATE_RFCTLARR_19_PUBLISHED: {
    exchangeType: 'STATE_RFCTLARR_19',
    requiredStatus: 'RECORDED',
    allowedOutcomes: ['APPROVED', 'PUBLISHED', 'NOTIFIED'],
    milestoneCodes: ['RFT_S19_NOTIFIED', 'SEC_19_NOTIFIED', 'STATE_RFCTLARR_19', 'SECTION_19_NOTIFICATION'],
  },
  DEED_EXECUTED: {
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
  GAZETTE_S4_PENDING: ['ADMINISTRATIVE_APPROVAL', 'return_to_previous'],
  GAZETTE_S4_PUBLISHED: ['GAZETTE_S4_PENDING', 'ADMINISTRATIVE_APPROVAL', 'return_to_previous'],
  GAZETTE_S7_PENDING: ['SEC7_PREPARATION', 'return_to_previous'],
  GAZETTE_S7_PUBLISHED: ['GAZETTE_S7_PENDING', 'SEC7_PREPARATION', 'return_to_previous'],
  GAZETTE_S9_PENDING: ['CENSUS_IN_PROGRESS', 'return_to_previous'],
  GAZETTE_S9_PUBLISHED: ['GAZETTE_S9_PENDING', 'CENSUS_IN_PROGRESS', 'return_to_previous'],
  GAZETTE_S11_PENDING: ['GAZETTE_S9_PUBLISHED', 'return_to_previous'],
  GAZETTE_S11_PUBLISHED: ['GAZETTE_S11_PENDING', 'GAZETTE_S9_PUBLISHED', 'return_to_previous'],
  DIRECTOR_CONSENT_PENDING: ['HQ_VETTING', 'return_to_previous'],
  DIRECTOR_CONSENT: ['HQ_VETTING', 'return_to_previous'],
  CMD_SANCTION_PENDING: ['DIRECTOR_CONSENT_PENDING', 'DIRECTOR_CONSENT', 'return_to_previous'],
  CMD_SANCTION: ['DIRECTOR_CONSENT_PENDING', 'DIRECTOR_CONSENT', 'return_to_previous'],
  STATE_LA_APPLICATION_PENDING: ['ADMINISTRATIVE_APPROVAL', 'return_to_previous'],
  COST_DEPOSIT_PENDING: ['STATE_LA_APPLICATION_PENDING', 'return_to_previous'],
  SEC19_PENDING: ['COST_DEPOSIT_PENDING', 'return_to_previous'],
  SEC19_PUBLISHED: ['SEC19_PENDING', 'COST_DEPOSIT_PENDING', 'return_to_previous'],
  STATE_RFCTLARR_19_PENDING: ['COST_DEPOSIT_PENDING', 'return_to_previous'],
  STATE_RFCTLARR_19_PUBLISHED: ['STATE_RFCTLARR_19_PENDING', 'COST_DEPOSIT_PENDING', 'return_to_previous'],
  DEED_EXECUTION_PENDING: ['RATE_FINALIZED', 'NEGOTIATION_IN_PROGRESS', 'return_to_previous'],
  DEED_EXECUTED: ['DEED_EXECUTION_PENDING', 'RATE_FINALIZED', 'return_to_previous'],
  BOARD_ESCALATION: ['AREA_VETTING', 'return_to_previous'],
}

/** Normalize a phase/group code for case-insensitive, underscore-insensitive comparison. */
function normalizePhaseCode(code: string): string {
  return code.toUpperCase().replace(/_/g, '');
}

/** MICRO group code -> MACRO state mapping (handles step group codes like SECTION_4_HQ). */
const MICRO_TO_MACRO_MAPPING: Record<string, string> = {
  SECTION_4_HQ: 'GAZETTE_S4_PENDING',
  SEC4_PREPARATION: 'GAZETTE_S4_PENDING',
  SECTION_7_HQ: 'GAZETTE_S7_PENDING',
  SEC7_PREPARATION: 'GAZETTE_S7_PENDING',
  SECTION_9_HQ: 'GAZETTE_S9_PENDING',
  CENSUS_IN_PROGRESS: 'GAZETTE_S9_PENDING',
  SECTION_11_HQ: 'GAZETTE_S11_PENDING',
};

/** Resolve any phase/group code (MICRO or MACRO, any case) to its canonical MACRO state key. */
function resolveMacroPhase(phase: string): string {
  const normalized = normalizePhaseCode(phase)
  // 1. Check if input matches a MICRO mapping key (e.g. 'Section4Hq' → 'SECTION_4_HQ')
  const mappedKey = Object.keys(MICRO_TO_MACRO_MAPPING).find(k => normalizePhaseCode(k) === normalized)
  if (mappedKey) return MICRO_TO_MACRO_MAPPING[mappedKey]
  // 2. Check if input matches a MACRO mapping value (e.g. 'GazetteS4Pending' → 'GAZETTE_S4_PENDING')
  const mappedValue = Object.values(MICRO_TO_MACRO_MAPPING).find(v => normalizePhaseCode(v) === normalized)
  if (mappedValue) return mappedValue
  // 3. Return as-is (will fail lookup in PHASE_EDX_REQUIREMENTS → Ok(true) for non-statutory phases)
  return phase
}

export class EdxOutcomeGuard {
  constructor(private readonly loader: EdxFactsLoader = edxFactsLoader) { }

  /**
   * Retrieves the statutory exchange requirement for a given phase if one exists.
   */
  getRequirement(phase: string): PhaseEdxRule | undefined {
    // Case-insensitive, underscore-insensitive lookup on PHASE_EDX_REQUIREMENTS keys.
    // Handles mixed-case input like 'Section4Hq' or 'GazetteS4Pending' as well as
    // canonical UPPER_SNAKE_CASE like 'GAZETTE_S4_PENDING'.
    const normalized = normalizePhaseCode(phase)
    const key = Object.keys(PHASE_EDX_REQUIREMENTS).find(k => normalizePhaseCode(k) === normalized)
    return key ? PHASE_EDX_REQUIREMENTS[key] : undefined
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
    targetPhase?: string,
    tx?: any
  ): Promise<Result<boolean>> {
    const client = (tx ?? db) as any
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
    const macroPhase = resolveMacroPhase(currentPhase)
    const requirement = PHASE_EDX_REQUIREMENTS[macroPhase]
    if (!requirement) {
      return Ok(true)
    }

    // If targetPhase indicates a backward/return transition, exempt from statutory outcome check
    if (targetPhase) {
      const knownReturns = RETURN_TARGETS_BY_PHASE[macroPhase]
      const normalizedTarget = normalizePhaseCode(targetPhase)
      if (
        knownReturns?.some(r => normalizePhaseCode(r) === normalizedTarget) ||
        normalizedTarget === normalizePhaseCode('return_to_previous') ||
        targetPhase.toLowerCase().includes('return') ||
        targetPhase.toLowerCase().includes('recall')
      ) {
        return Ok(true)
      }
    }

    // ── 1. Primary Source of Truth: public.manual_milestone ────────────────
    if (requirement.milestoneCodes && requirement.milestoneCodes.length > 0 && client?.manual_milestone?.findFirst) {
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

        const milestone = await client.manual_milestone.findFirst({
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
    const facts = await this.loader.loadFacts(entityType, entityId, tx)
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
