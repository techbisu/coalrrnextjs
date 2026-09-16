/**
 * OnClaimPaymentEligibleHandler
 *
 * Handler triggered when a claim reaches 'PaymentEligible' state.
 * Executes PromoteVerifiedClaimantUseCase to promote verified claimant to PAF census.
 * Handles existing PAF records cleanly and idempotently.
 */
import type { PromoteVerifiedClaimantUseCase, PromoteVerifiedClaimantRequest } from '@/application/use-cases/paf/PromoteVerifiedClaimantUseCase'
import { Ok, type Result } from '@/core/result/Result'

export class OnClaimPaymentEligibleHandler {
  constructor(private readonly promoteUseCase: PromoteVerifiedClaimantUseCase) {}

  async handle(request: PromoteVerifiedClaimantRequest): Promise<Result<{ paf_id: string }>> {
    const result = await this.promoteUseCase.execute({
      ...request,
      idempotent: true,
    })

    if (result.isSuccess) {
      return result
    }

    // Defensive fallback if duplicate error string is returned
    if (result.error && result.error.startsWith('paf.duplicate_pan_in_proposal:')) {
      const existingId = result.error.split(':')[1]
      return Ok({ paf_id: existingId })
    }

    return result
  }

  async execute(request: PromoteVerifiedClaimantRequest): Promise<Result<{ paf_id: string }>> {
    return this.handle(request)
  }
}
