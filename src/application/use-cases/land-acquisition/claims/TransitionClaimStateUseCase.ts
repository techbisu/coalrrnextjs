import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import type { PromoteVerifiedClaimantUseCase } from '@/application/use-cases/paf/PromoteVerifiedClaimantUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { CLAIM_STATES } from '@/core/config/claims.config'

export interface TransitionClaimStateRequest {
  claim_id: string
  new_state: string
  actor_user_id: string
  remarks?: string
}

export interface TransitionClaimStateResponse {
  claim_id: string
  previous_state: string
  new_state: string
  promoted_paf_id?: string
}

export class TransitionClaimStateUseCase implements IUseCase<TransitionClaimStateRequest, TransitionClaimStateResponse> {
  constructor(
    private readonly claimRepo: IClaimRepository,
    private readonly promoteClaimantUseCase?: PromoteVerifiedClaimantUseCase
  ) {}

  async execute(request: TransitionClaimStateRequest): Promise<Result<TransitionClaimStateResponse>> {
    try {
      if (!request.claim_id) return Fail('validation.claim_id_required')
      if (!request.new_state) return Fail('validation.new_state_required')

      const claim = await this.claimRepo.findById(request.claim_id)
      if (!claim) return Fail('claim.not_found')

      const previousState = claim.state

      // Update state in repository
      await this.claimRepo.update(request.claim_id, {
        state: request.new_state,
        updt_by: request.actor_user_id,
        updt_ts: new Date(),
      })

      let promotedPafId: string | undefined

      // When transitioning to PaymentEligible, auto-promote to PAF
      if (request.new_state === CLAIM_STATES.PAYMENT_ELIGIBLE) {
        if (this.promoteClaimantUseCase) {
          const promoRes = await this.promoteClaimantUseCase.execute({
            claim_id: request.claim_id,
            proposal_id: claim.proposal_id,
            proj_cd: claim.proj_cd,
            actor_user_id: request.actor_user_id,
            idempotent: true,
          })
          if (promoRes.isSuccess) {
            promotedPafId = promoRes.value.paf_id
          }
        }

        // Publish domain event so outbox/job dispatcher fires reactions
        try {
          await EventBus.publish({
            event_name: 'CLAIM_PAYMENT_ELIGIBLE',
            module: 'land-acquisition',
            entity_id: request.claim_id,
            user_id: request.actor_user_id,
            data: {
              claim_id: request.claim_id,
              proposal_id: claim.proposal_id,
              proj_cd: claim.proj_cd,
              state: CLAIM_STATES.PAYMENT_ELIGIBLE,
              previous_state: previousState,
              pan: claim.pan,
              pan_hash: claim.pan_hash,
              pan_last4: claim.pan_last4,
              owner_id: claim.owner_id,
            },
          })
        } catch (e) {
          console.warn('[TransitionClaimStateUseCase] EventBus publish failed:', e)
        }
      }

      return Ok({
        claim_id: request.claim_id,
        previous_state: previousState,
        new_state: request.new_state,
        promoted_paf_id: promotedPafId,
      })
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
