/**
 * 4-Way Convergence Verification Engine (Module 8 / C8 / BR-4 / BR-5).
 *
 * Statutory 4-Way Convergence Formula (C8):
 * Convergence <=> AwardPublished /\ PaymentEligible /\ Possession TAKEN (or DP bypass) /\ Census LOCKED
 *
 * - Pillar 1 (Award): payroll.compensation_payroll.state = 'AwardPublished' (or status = 'AWARD_GENERATED')
 * - Pillar 2 (Claim): claims.form_i_claim.claim_state = 'PaymentEligible'
 * - Pillar 3 (Possession):
 *     - For CBA Act (Mode 1) and RFCTLARR (Mode 2): poss_status = 'TAKEN'
 *     - For Direct Purchase (Mode 6): Physical possession bypassed per BR-4 (private deed execution allows payout)
 * - Pillar 4 (PAF Census): paf.paf_family.census_state = 'LOCKED'
 */

import {
  ConvergenceCandidateInput,
  ConvergenceDiagnosis,
  ConvergenceBatchResult,
  IConvergenceService,
} from '../interfaces/IConvergenceService'
import { IConvergenceRepository } from '../interfaces/IConvergenceRepository'

export const CONVERGENCE_PILLARS = {
  AWARD_NOT_PUBLISHED: 'AWARD_NOT_PUBLISHED',
  CLAIM_NOT_PAYMENT_ELIGIBLE: 'CLAIM_NOT_PAYMENT_ELIGIBLE',
  POSSESSION_NOT_TAKEN: 'POSSESSION_NOT_TAKEN',
  CENSUS_NOT_LOCKED: 'CENSUS_NOT_LOCKED',
} as const

const PUBLISHED_AWARD_STATES = new Set([
  'AwardPublished',
  'AWARD_GENERATED',
  'published',
  'approved',
])

const PAYMENT_ELIGIBLE_CLAIM_STATES = new Set([
  'PaymentEligible',
  'Paid',
  'TribunalDeposited',
])

export class ConvergenceService implements IConvergenceService {
  constructor(private readonly repository?: IConvergenceRepository) {}

  /**
   * Pure deterministic evaluator for candidate data.
   * Atomically evaluates all 4 pillars and returns detailed diagnosis.
   */
  evaluateCandidate(candidate: ConvergenceCandidateInput): ConvergenceDiagnosis {
    // Mode resolution
    const acqMode = candidate.acq_mode_id != null ? Number(candidate.acq_mode_id) : undefined
    const isDirectPurchase = Boolean(candidate.is_direct_purchase || acqMode === 6)

    // Pillar 1: Award Published
    const awardState = candidate.award_state?.trim() || ''
    const awardPublished = PUBLISHED_AWARD_STATES.has(awardState)

    // Pillar 2: Claim Payment Eligible
    const claimState = candidate.claim_state?.trim() || ''
    const paymentEligible = PAYMENT_ELIGIBLE_CLAIM_STATES.has(claimState)

    // Pillar 3: Possession Taken (or Direct Purchase Bypass)
    let possessionTaken = false
    let isDirectPurchaseBypass = false

    if (isDirectPurchase) {
      // Statutory BR-4: Private sale deed execution allows payout prior to physical handover
      isDirectPurchaseBypass = true
      possessionTaken = true
    } else {
      isDirectPurchaseBypass = false
      const possStatus = candidate.possession_status?.trim() || ''
      possessionTaken = possStatus === 'TAKEN' || possStatus === 'SIGNED_LOCKED'
    }

    // Pillar 4: PAF Census Locked
    const censusState = candidate.census_state?.trim() || ''
    const censusLocked = censusState === 'LOCKED'

    // Missing pillars tracking
    const missingPillars: string[] = []
    if (!awardPublished) {
      missingPillars.push(CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED)
    }
    if (!paymentEligible) {
      missingPillars.push(CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE)
    }
    if (!possessionTaken) {
      missingPillars.push(CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN)
    }
    if (!censusLocked) {
      missingPillars.push(CONVERGENCE_PILLARS.CENSUS_NOT_LOCKED)
    }

    const isConverged =
      awardPublished && paymentEligible && possessionTaken && censusLocked

    return {
      is_converged: isConverged,
      missing_pillars: missingPillars,
      details: {
        award_published: awardPublished,
        payment_eligible: paymentEligible,
        possession_taken: possessionTaken,
        census_locked: censusLocked,
        is_direct_purchase_bypass: isDirectPurchaseBypass,
      },
    }
  }

  async checkClaim(claimId: string): Promise<ConvergenceDiagnosis> {
    if (!this.repository) {
      throw new Error('ConvergenceRepository is required for database-backed claim verification')
    }

    const candidate = await this.repository.getClaimConvergenceData(claimId)
    if (!candidate) {
      return {
        is_converged: false,
        missing_pillars: [
          CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED,
          CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE,
          CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN,
          CONVERGENCE_PILLARS.CENSUS_NOT_LOCKED,
        ],
        details: {
          award_published: false,
          payment_eligible: false,
          possession_taken: false,
          census_locked: false,
          is_direct_purchase_bypass: false,
        },
      }
    }

    return this.evaluateCandidate(candidate)
  }

  async checkLine(payrollLineId: string): Promise<ConvergenceDiagnosis> {
    if (!this.repository) {
      throw new Error('ConvergenceRepository is required for database-backed line verification')
    }

    const candidate = await this.repository.getLineConvergenceData(payrollLineId)
    if (!candidate) {
      return {
        is_converged: false,
        missing_pillars: [
          CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED,
          CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE,
          CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN,
          CONVERGENCE_PILLARS.CENSUS_NOT_LOCKED,
        ],
        details: {
          award_published: false,
          payment_eligible: false,
          possession_taken: false,
          census_locked: false,
          is_direct_purchase_bypass: false,
        },
      }
    }

    return this.evaluateCandidate(candidate)
  }

  async validateBatch(input: {
    proposal_id?: string
    lines?: ConvergenceCandidateInput[]
    claim_ids?: string[]
  }): Promise<ConvergenceBatchResult> {
    const results: Record<string, ConvergenceDiagnosis> = {}
    let convergedCount = 0
    let totalLines = 0

    // 1. Process candidate lines provided directly in payload
    if (input.lines && input.lines.length > 0) {
      for (const line of input.lines) {
        totalLines++
        const key = line.payroll_line_id || line.claim_id || `line_${totalLines}`
        const diagnosis = this.evaluateCandidate(line)
        results[key] = diagnosis
        if (diagnosis.is_converged) {
          convergedCount++
        }
      }
    }

    // 2. Process claim_ids if provided
    if (input.claim_ids && input.claim_ids.length > 0) {
      for (const claimId of input.claim_ids) {
        totalLines++
        const diagnosis = await this.checkClaim(claimId)
        results[claimId] = diagnosis
        if (diagnosis.is_converged) {
          convergedCount++
        }
      }
    }

    // 3. Fallback: if proposal_id provided without specific lines or claims
    if (totalLines === 0 && input.proposal_id && this.repository) {
      const candidates = await this.repository.getProposalClaimsConvergenceData(input.proposal_id)
      for (const candidate of candidates) {
        totalLines++
        const key = candidate.claim_id || candidate.payroll_line_id || `proposal_item_${totalLines}`
        const diagnosis = this.evaluateCandidate(candidate)
        results[key] = diagnosis
        if (diagnosis.is_converged) {
          convergedCount++
        }
      }
    }

    const unconvergedCount = totalLines - convergedCount
    const allConverged = totalLines > 0 && unconvergedCount === 0

    return {
      all_converged: allConverged,
      total_lines: totalLines,
      converged_count: convergedCount,
      unconverged_count: unconvergedCount,
      results,
    }
  }
}
