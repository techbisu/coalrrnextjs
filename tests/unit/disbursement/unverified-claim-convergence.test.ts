import { describe, it, expect } from 'vitest'
import { ConvergenceService, CONVERGENCE_PILLARS } from '@/modules/disbursement/services/ConvergenceService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_STATES } from '@/core/config/claims.config'

const BASE_CANDIDATE = {
  award_state: 'AWARD_PUBLISHED',
  claim_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
  possession_status: 'TAKEN',
  census_state: 'LOCKED',
  acq_mode_id: ACQ_MODE_ID.CBA,
}

describe('ConvergenceService — UNVERIFIED claim lockout', () => {
  it('fails Pillar 2 for an UNVERIFIED claim even when its state is PaymentEligible', () => {
    const diagnosis = new ConvergenceService().evaluateCandidate({
      ...BASE_CANDIDATE,
      match_status: 'UNVERIFIED',
    })

    expect(diagnosis.details.payment_eligible).toBe(false)
    expect(diagnosis.details.claim_unverified).toBe(true)
    expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE)
    expect(diagnosis.is_converged).toBe(false)
  })

  it('converges the same candidate once adjudication flips match_status to MATCH', () => {
    const diagnosis = new ConvergenceService().evaluateCandidate({
      ...BASE_CANDIDATE,
      match_status: 'MATCH',
      claim_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
    })

    expect(diagnosis.details.payment_eligible).toBe(true)
    expect(diagnosis.details.claim_unverified).toBe(false)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.is_converged).toBe(true)
  })
})
