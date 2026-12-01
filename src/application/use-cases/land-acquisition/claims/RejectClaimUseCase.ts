import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Fail, Ok, type Result } from '@/core/result/Result'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import {
  CLAIM_MATCH_STATUS,
  CLAIM_REJECTION_REASONS,
  CLAIM_STATES,
  isValidClaimRejectionReason,
} from '@/core/config/claims.config'
import { isClaimInactive, mergeClaimMatchDetail } from '@/shared/utils/claim.utils'
import { EventBus } from '@/core/notifications/EventBus'

export interface RejectClaimRequest {
  claim_id: string
  /** Key of CLAIM_REJECTION_REASONS, e.g. TITLE_DEFECT. */
  reason_code: string
  remarks: string
  actor_user_id: string
}

export interface RejectClaimResponse {
  claim_id: string
  claim_code: string
  state: string
  match_status: string
  share_slice_released: boolean
  window_closed: boolean
  freezes_cleared: boolean
}

/**
 * Records an audited rejection of a Form-I claim (both tracks).
 *
 * - state becomes 'Rejected' (re-file exempt per CLAIM_INACTIVE_STATES)
 * - match_status becomes 'REJECTED'
 * - reason/actor/timestamp provenance is merged into match_detail.rejection
 * - an occupied share_register slice is released back to UNCLAIMED, unless a
 *   payroll line already exists or the claim is PaymentEligible
 */
export class RejectClaimUseCase implements IUseCase<RejectClaimRequest, RejectClaimResponse> {
  constructor(private readonly claimRepository: IClaimRepository) {}

  async execute(request: RejectClaimRequest): Promise<Result<RejectClaimResponse>> {
    try {
      if (!request.claim_id) return Fail('validation.claim_id_required')
      if (!request.reason_code || !isValidClaimRejectionReason(request.reason_code)) {
        return Fail(
          `claims.invalid_rejection_reason: Unknown rejection reason. Allowed codes: ${Object.keys(CLAIM_REJECTION_REASONS).join(', ')}`
        )
      }
      if (!request.remarks || !request.remarks.trim()) {
        return Fail('claims.rejection_remarks_required: Rejection remarks are mandatory.')
      }

      const claim =
        typeof this.claimRepository.findClaimById === 'function'
          ? await this.claimRepository.findClaimById(request.claim_id)
          : await this.claimRepository.findById(request.claim_id)
      if (!claim) return Fail('claim.not_found')

      const previousState = String(claim.state || '')
      const previousMatchStatus = String(claim.match_status || '')

      if (isClaimInactive(previousState)) {
        return Fail('claims.claim_already_finalised: This claim is already Rejected, Withdrawn or CANCELLED.')
      }
      if (
        previousState === CLAIM_STATES.PAYMENT_ELIGIBLE ||
        previousState === CLAIM_STATES.APPROVED_FOR_COMPENSATION
      ) {
        return Fail(
          'claims.rejection_blocked_after_payment_eligibility: A claim that has reached payment eligibility cannot be rejected; reverse the award through the compensation/disbursement workflow instead.'
        )
      }

      const payrollLines =
        typeof this.claimRepository.countPayrollLinesForClaim === 'function'
          ? await this.claimRepository.countPayrollLinesForClaim(claim.id)
          : 0
      if (payrollLines > 0) {
        return Fail(
          'claims.rejection_blocked_after_payment_eligibility: A compensation payroll line already exists for this claim. Reverse the payroll before rejecting.'
        )
      }

      const rejection = {
        reason_code: request.reason_code,
        reason_i18n_key: (CLAIM_REJECTION_REASONS as Record<string, string>)[request.reason_code],
        remarks: request.remarks.trim(),
        actor_user_id: request.actor_user_id || 'system',
        rejected_at: new Date().toISOString(),
        previous_state: previousState || null,
        previous_match_status: previousMatchStatus || null,
      }

      await this.claimRepository.update(claim.id, {
        state: CLAIM_STATES.REJECTED,
        ecl_approval_status: 'REJECTED',
        match_status: CLAIM_MATCH_STATUS.REJECTED,
        match_detail: mergeClaimMatchDetail(claim.match_detail, { rejection }),
        updt_by: request.actor_user_id || 'system',
        updt_ts: new Date(),
      })

      const shareSliceReleased =
        typeof this.claimRepository.releaseClaimedShareSlice === 'function'
          ? await this.claimRepository.releaseClaimedShareSlice(claim.id)
          : false

      // Close any open Form-III publication window and deactivate dual freezes that were
      // created when the claim reached PUBLISHED (BR-08). Only meaningful for claims that
      // had those artefacts at time of rejection.
      const windowAndFreezes =
        typeof this.claimRepository.closeFinalisedClaimNoticeAndFreezes === 'function'
          ? await this.claimRepository.closeFinalisedClaimNoticeAndFreezes(claim.id)
          : { window_closed: false, freezes_cleared: false }

      try {
        await EventBus.publish({
          event_name: 'CLAIM_REJECTED',
          module: 'land-acquisition',
          entity_id: claim.id,
          user_id: request.actor_user_id || 'system',
          data: {
            claim_id: claim.id,
            claim_code: claim.claim_code,
            proposal_id: claim.proposal_id,
            reason_code: request.reason_code,
            previous_state: previousState || null,
            share_slice_released: shareSliceReleased,
          },
        })
      } catch (e) {
        console.warn('[RejectClaimUseCase] EventBus publish failed:', e)
      }

      return Ok({
        claim_id: claim.id,
        claim_code: claim.claim_code,
        state: CLAIM_STATES.REJECTED,
        match_status: CLAIM_MATCH_STATUS.REJECTED,
        share_slice_released: shareSliceReleased,
        window_closed: windowAndFreezes.window_closed,
        freezes_cleared: windowAndFreezes.freezes_cleared,
      })
    } catch (e: any) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
