import { describe, it, expect, beforeEach } from 'vitest'
import {
  ConvergenceService,
  CONVERGENCE_PILLARS,
} from '@/modules/disbursement/services/ConvergenceService'
import {
  ConvergenceGate,
  ConvergenceError,
} from '@/modules/disbursement/services/ConvergenceGate'
import { ConvergenceCandidateInput } from '@/modules/disbursement/interfaces/IConvergenceService'
import { PrismaEncroachmentRepository } from '@/infrastructure/persistence/repositories/PrismaEncroachmentRepository'

describe('Convergence Gate Encroachment Hardening (Pillar 3 & Statutory Invariants)', () => {
  let encroachmentRepo: PrismaEncroachmentRepository
  let convergenceService: ConvergenceService

  beforeEach(() => {
    encroachmentRepo = new PrismaEncroachmentRepository(new Map())
    encroachmentRepo.clear()
    convergenceService = new ConvergenceService(undefined, encroachmentRepo)
  })

  // 1. Candidate plot with TAKEN possession + 0 encroachments -> Convergence passes
  it('passes 4-way convergence when possession is TAKEN and there are 0 active encroachments', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-clean-01',
      proposal_id: '11111111-1111-1111-1111-111111111111',
      plot_id: 'plot-clean-01',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 1, // CBA Act Mode 1
      has_active_encroachments: false,
      encroachment_count: 0,
    }

    const diagnosis = convergenceService.evaluateCandidate(candidate)

    expect(diagnosis.is_converged).toBe(true)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.details.possession_taken).toBe(true)
    expect(diagnosis.details.encroachment_free).toBe(true)
    expect(diagnosis.details.award_published).toBe(true)
    expect(diagnosis.details.payment_eligible).toBe(true)
    expect(diagnosis.details.census_locked).toBe(true)

    // Assertion helper passes cleanly
    expect(() => ConvergenceGate.assertConverged(diagnosis, candidate.claim_id!)).not.toThrow()
  })

  // 2. Candidate plot with TAKEN possession + 1 active encroachment -> Convergence fails closed
  it('fails closed when possession is TAKEN but 1 active encroachment exists on plot', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-encroached-02',
      proposal_id: '11111111-1111-1111-1111-111111111111',
      plot_id: 'plot-encroached-02',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 1, // CBA Act
      has_active_encroachments: true,
      encroachment_count: 1,
    }

    const diagnosis = convergenceService.evaluateCandidate(candidate)

    expect(diagnosis.is_converged).toBe(false)
    expect(diagnosis.details.possession_taken).toBe(false)
    expect(diagnosis.details.encroachment_free).toBe(false)
    expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.ENCROACHMENT_ACTIVE_BLOCKER)

    // Assert that ConvergenceGate throws ConvergenceError with the missing pillar
    expect(() => ConvergenceGate.assertConverged(diagnosis, candidate.claim_id!)).toThrow(
      ConvergenceError
    )
  })

  // 3. Candidate plot with active encroachment list items in DETECTED or PP_ACT_NOTICE_1_SERVED
  it('detects active status from encroachments array and halts disbursement', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-encroached-03',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 2, // RFCTLARR
      encroachments: [
        { eviction_status: 'PP_ACT_NOTICE_1_SERVED' },
      ],
    }

    const diagnosis = convergenceService.evaluateCandidate(candidate)

    expect(diagnosis.is_converged).toBe(false)
    expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.ENCROACHMENT_ACTIVE_BLOCKER)
  })

  // 4. Candidate plot with resolved (CLOSED / DEMOLISHED_VACATED) encroachment -> Convergence passes
  it('passes 4-way convergence when previous encroachments are resolved (CLOSED)', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-resolved-04',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 1,
      encroachments: [
        { eviction_status: 'CLOSED' },
      ],
    }

    const diagnosis = convergenceService.evaluateCandidate(candidate)

    expect(diagnosis.is_converged).toBe(true)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.details.possession_taken).toBe(true)
    expect(diagnosis.details.encroachment_free).toBe(true)
    expect(() => ConvergenceGate.assertConverged(diagnosis, candidate.claim_id!)).not.toThrow()
  })

  // 5. Direct Purchase Mode 6 bypasses encroachment blocker as designed by statute
  it('bypasses physical possession and encroachment blockers for Direct Purchase (Mode 6)', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-direct-purchase-05',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING', // Physical handover not yet done
      census_state: 'LOCKED',
      acq_mode_id: 6, // Direct Purchase Mode 6
      has_active_encroachments: true, // Even if encroachment exists on ground
      encroachment_count: 2,
    }

    const diagnosis = convergenceService.evaluateCandidate(candidate)

    expect(diagnosis.is_converged).toBe(true)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.details.is_direct_purchase_bypass).toBe(true)
    expect(diagnosis.details.possession_taken).toBe(true)
    expect(diagnosis.details.encroachment_free).toBe(true)
    expect(() => ConvergenceGate.assertConverged(diagnosis, candidate.claim_id!)).not.toThrow()
  })
})
