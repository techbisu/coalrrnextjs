/**
 * 4-Way Convergence Verification Engine (Module 8 / C8 / BR-4 / BR-5).
 *
 * Statutory 4-Way Convergence Formula (C8):
 * Convergence <=> AwardPublished /\ PaymentEligible /\ Possession TAKEN (or DP bypass) /\ Census LOCKED
 *
 * - Pillar 1 (Award): payroll.compensation_payroll.state = 'AwardPublished' (or status = 'AWARD_GENERATED')
 * - Pillar 2 (Claim): claims.form_i_claim.claim_state = 'PaymentEligible'
 * - Pillar 3 (Possession & Encroachment Clear):
 *     - For CBA Act (Mode 1) and RFCTLARR (Mode 2): poss_status = 'TAKEN' AND no active encroachments on plot
 *     - If active encroachments exist (DETECTED, PP_ACT_NOTICE_1_SERVED, EVICTION_ORDERED, POLICE_REQUISITIONED),
 *       Pillar 3 fails closed with ENCROACHMENT_ACTIVE_BLOCKER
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
import { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository'
import { isActiveEncroachmentStatus } from '@/shared/schemas/encroachment.schema'

export const CONVERGENCE_PILLARS = {
  AWARD_NOT_PUBLISHED: 'AWARD_NOT_PUBLISHED',
  CLAIM_NOT_PAYMENT_ELIGIBLE: 'CLAIM_NOT_PAYMENT_ELIGIBLE',
  POSSESSION_NOT_TAKEN: 'POSSESSION_NOT_TAKEN',
  CENSUS_NOT_LOCKED: 'CENSUS_NOT_LOCKED',
  ENCROACHMENT_ACTIVE_BLOCKER: 'ENCROACHMENT_ACTIVE_BLOCKER',
  POSSESSION_COMPROMISED_BY_ENCROACHMENT: 'POSSESSION_COMPROMISED_BY_ENCROACHMENT',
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
  constructor(
    private readonly repository?: IConvergenceRepository,
    private readonly encroachmentRepo?: IEncroachmentRepository
  ) {}

  /**
   * Pure deterministic evaluator for candidate data.
   * Atomically evaluates all 4 pillars and returns detailed diagnosis.
   */
  evaluateCandidate(candidate: ConvergenceCandidateInput): ConvergenceDiagnosis {
    // Mode resolution & BR-4 Direct Purchase bypass
    const acqMode = candidate.acq_mode_id != null ? Number(candidate.acq_mode_id) : undefined
    const acqModeStr = candidate.acq_mode?.toUpperCase()
    const hasDeedRegNo = Boolean(candidate.deed_reg_no && candidate.deed_reg_no.trim().length > 0)

    // Statutory BR-4: Direct Purchase transactions bypass pre-payment possession gate (Pillar 3)
    // when a registered sale deed exists (deed_reg_no IS NOT NULL)
    let skipPillar3 = false
    if (acqModeStr === 'DP' && hasDeedRegNo) {
      skipPillar3 = true
    } else if (candidate.skip_pillar_3 === true) {
      skipPillar3 = true
    } else if (candidate.is_direct_purchase || acqMode === 6) {
      skipPillar3 = true
    }

    const isDirectPurchase = Boolean(candidate.is_direct_purchase || acqMode === 6 || acqModeStr === 'DP')

    // Pillar 1: Award Published
    const awardState = candidate.award_state?.trim() || ''
    const awardPublished = PUBLISHED_AWARD_STATES.has(awardState)

    // Pillar 2: Claim Payment Eligible
    const claimState = candidate.claim_state?.trim() || ''
    const paymentEligible = PAYMENT_ELIGIBLE_CLAIM_STATES.has(claimState)

    // Active Encroachment Resolution
    let hasActiveEncroachments = false
    if (candidate.has_active_encroachments !== undefined && candidate.has_active_encroachments !== null) {
      hasActiveEncroachments = Boolean(candidate.has_active_encroachments)
    } else if (candidate.encroachment_count !== undefined && candidate.encroachment_count !== null) {
      hasActiveEncroachments = candidate.encroachment_count > 0
    } else if (candidate.active_encroachments && candidate.active_encroachments.length > 0) {
      hasActiveEncroachments = true
    } else if (candidate.encroachments && candidate.encroachments.length > 0) {
      hasActiveEncroachments = candidate.encroachments.some((e) =>
        isActiveEncroachmentStatus(e.eviction_status)
      )
    }

    // Pillar 3: Possession Taken & Free of Encroachment (or Direct Purchase Bypass)
    let possessionTaken = false
    let isDirectPurchaseBypass = false
    let encroachmentFree = true

    if (skipPillar3) {
      // Statutory BR-4: Private sale deed execution allows payout prior to physical handover
      // Direct Purchase Mode 6 / DP with deed_reg_no bypasses physical possession and encroachment blockers
      isDirectPurchaseBypass = true
      possessionTaken = true
      encroachmentFree = true
    } else {
      isDirectPurchaseBypass = false
      const possStatus = candidate.possession_status?.trim() || ''
      const isStatusTaken = possStatus === 'TAKEN' || possStatus === 'SIGNED_LOCKED'

      if (isStatusTaken && hasActiveEncroachments) {
        // Physical possession recorded but compromised by active encroachments -> Pillar 3 fails!
        possessionTaken = false
        encroachmentFree = false
      } else if (isStatusTaken) {
        possessionTaken = true
        encroachmentFree = true
      } else {
        possessionTaken = false
        encroachmentFree = !hasActiveEncroachments
      }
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
    if (!skipPillar3) {
      if (hasActiveEncroachments) {
        missingPillars.push(CONVERGENCE_PILLARS.ENCROACHMENT_ACTIVE_BLOCKER)
      }
      const possStatus = candidate.possession_status?.trim() || ''
      const isStatusTaken = possStatus === 'TAKEN' || possStatus === 'SIGNED_LOCKED'
      if (!isStatusTaken) {
        missingPillars.push(CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN)
      }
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
        skip_pillar_3: skipPillar3,
        encroachment_free: encroachmentFree,
      },
    }
  }

  private async enrichCandidateWithEncroachments(
    candidate: ConvergenceCandidateInput
  ): Promise<ConvergenceCandidateInput> {
    if (!this.encroachmentRepo) {
      return candidate
    }

    if (candidate.has_active_encroachments !== undefined && candidate.has_active_encroachments !== null) {
      return candidate
    }

    if (candidate.plot_id) {
      const active = await this.encroachmentRepo.findActiveByPlotIds([candidate.plot_id])
      return {
        ...candidate,
        has_active_encroachments: active.length > 0,
        encroachment_count: active.length,
        active_encroachments: active.map((a) => a.encroachment_id),
      }
    }

    if (candidate.proposal_id) {
      const records = await this.encroachmentRepo.findByProposalId(candidate.proposal_id)
      const active = records.filter((r) => isActiveEncroachmentStatus(r.eviction_status))
      return {
        ...candidate,
        has_active_encroachments: active.length > 0,
        encroachment_count: active.length,
        active_encroachments: active.map((a) => a.encroachment_id),
      }
    }

    return candidate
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
          encroachment_free: true,
        },
      }
    }

    const enriched = await this.enrichCandidateWithEncroachments(candidate)
    return this.evaluateCandidate(enriched)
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
          encroachment_free: true,
        },
      }
    }

    const enriched = await this.enrichCandidateWithEncroachments(candidate)
    return this.evaluateCandidate(enriched)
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
      for (const rawLine of input.lines) {
        totalLines++
        const key = rawLine.payroll_line_id || rawLine.claim_id || `line_${totalLines}`
        const line = await this.enrichCandidateWithEncroachments(rawLine)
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
      for (const rawCandidate of candidates) {
        totalLines++
        const key = rawCandidate.claim_id || rawCandidate.payroll_line_id || `proposal_item_${totalLines}`
        const candidate = await this.enrichCandidateWithEncroachments(rawCandidate)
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
