import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Fail, Ok, type Result } from '@/core/result/Result'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import type { ApproveClaimUseCase } from './ApproveClaimUseCase'
import {
  CLAIM_ADJUDICATION_AREA_TOLERANCE,
  CLAIM_MATCH_STATUS,
  CLAIM_STATES,
} from '@/core/config/claims.config'
import { isClaimInactive, isClaimUnverified } from '@/shared/utils/claim.utils'

export interface AdjudicateUnverifiedClaimRequest {
  claim_id: string
  /** Existing UNCLAIMED share_register slice to link. Omit to trigger a register amendment demand. */
  share_reg_id?: string
  remarks?: string
  actor_user_id: string
  /** Officer confirmation to override PAN/area mismatches (audit logged). */
  officer_override?: boolean
  /** Officer ID who authorized the override (for audit). */
  override_authorized_by?: string
}

export interface AdjudicateUnverifiedClaimResponse {
  claim_id: string
  claim_code: string
  share_reg_id: string
  match_status: string
  state: string
}

/**
 * The ONLY path from match_status='UNVERIFIED' to 'MATCH'.
 *
 * Fully validated here (read-only), then executed by ApproveClaimUseCase with an
 * `adjudication` payload: the slice link, match_status flip, owner/bank sync and
 * title clearance all commit inside one transaction, so a failed approval can never
 * leave a claim half-linked.
 *
 * When no suitable slice exists the claim is refused with
 * `claims.share_register_amendment_required` — a surveyor/register amendment must be
 * processed first; a citizen declaration never fabricates a register row.
 */
export class AdjudicateUnverifiedClaimUseCase
  implements IUseCase<AdjudicateUnverifiedClaimRequest, AdjudicateUnverifiedClaimResponse>
{
  constructor(
    private readonly claimRepository: IClaimRepository,
    private readonly approveClaimUseCase?: ApproveClaimUseCase
  ) {}

  async execute(
    request: AdjudicateUnverifiedClaimRequest
  ): Promise<Result<AdjudicateUnverifiedClaimResponse>> {
    try {
      if (!request.claim_id) return Fail('validation.claim_id_required')

      const claim =
        typeof this.claimRepository.findClaimById === 'function'
          ? await this.claimRepository.findClaimById(request.claim_id)
          : await this.claimRepository.findById(request.claim_id)
      if (!claim) return Fail('claim.not_found')

      if (!isClaimUnverified(claim.match_status)) {
        return Fail(
          'claims.adjudication_not_required: This claim is not UNVERIFIED; it has already been adjudicated or was filed against the share register.'
        )
      }
      if (isClaimInactive(claim.state)) {
        return Fail('claims.claim_already_finalised: This claim is already Rejected, Withdrawn or CANCELLED.')
      }

      if (!request.share_reg_id) {
        return Fail(
          'claims.share_register_amendment_required: No share-register slice was selected. The claimant is absent from the register — process a surveyor/register amendment and re-submit the adjudication; the register is never fabricated from a citizen claim.'
        )
      }

      if (typeof this.claimRepository.findShareRegisterWithKhatian !== 'function') {
        return Fail('claims.share_register_lookup_unavailable: Claim repository cannot resolve share-register slices.')
      }
      const slice: any = await this.claimRepository.findShareRegisterWithKhatian(request.share_reg_id)
      if (!slice) {
        return Fail('claims.share_register_slice_not_found: The selected share-register slice does not exist.')
      }
      if (String(slice.share_status || '').toUpperCase() !== 'UNCLAIMED') {
        return Fail(
          `claims.share_register_slice_not_available: Slice ${slice.share_reg_id} is '${slice.share_status}', not UNCLAIMED.`
        )
      }

      // Slice must belong to one of the plots this claim declares.
      const claimSchedules = (claim.form_i_claim_plot || [])
        .map((p: any) => String(p.plot_schedule_id || ''))
        .filter(Boolean)
      if (claimSchedules.length > 0 && slice.schedule_id != null && !claimSchedules.includes(String(slice.schedule_id))) {
        return Fail(
          'claims.share_register_slice_plot_mismatch: The selected register slice belongs to a different plot schedule than the claim.'
        )
      }

      // Identity: a PAN-bound slice must belong to the claimant.
      const slicePanHash = String(slice.pan_hash || '').toLowerCase().trim()
      const claimPanHash = String(claim.citizen_id_hash || '').toLowerCase().trim()
      if (slicePanHash && claimPanHash && slicePanHash !== claimPanHash) {
        if (!request.officer_override) {
          return Fail(
            'claims.share_register_slice_owner_mismatch: The selected register slice is recorded against a different PAN than the claimant. Use officer_override to proceed with adjudication.'
          )
        }
        // Log the override for audit
        console.warn('[AdjudicateUnverifiedClaimUseCase] Officer override on PAN mismatch', {
          claim_id: request.claim_id,
          share_reg_id: request.share_reg_id,
          slice_pan_hash: slicePanHash,
          claim_pan_hash: claimPanHash,
          officer_user_id: request.actor_user_id,
          override_authorized_by: request.override_authorized_by,
        })
      }

      // Area: the declared share can never exceed the slice it is being linked to.
      const declaredAcres = (claim.form_i_claim_plot || []).reduce(
        (sum: number, p: any) => sum + (Number(p.own_share_acres) || 0),
        0
      )
      const sliceAcres = Number(slice.khatian_share?.share_acres ?? slice.share_acres ?? 0)
      if (sliceAcres > 0 && declaredAcres > sliceAcres + CLAIM_ADJUDICATION_AREA_TOLERANCE) {
        if (!request.officer_override) {
          return Fail(
            `claims.adjudication_area_exceeds_slice: Declared share ${declaredAcres.toFixed(4)} ac exceeds the register slice ${sliceAcres.toFixed(4)} ac. Use officer_override to proceed with adjudication.`
          )
        }
        // Log the override for audit
        console.warn('[AdjudicateUnverifiedClaimUseCase] Officer override on area tolerance', {
          claim_id: request.claim_id,
          share_reg_id: request.share_reg_id,
          declared_acres: declaredAcres,
          slice_acres: sliceAcres,
          tolerance: CLAIM_ADJUDICATION_AREA_TOLERANCE,
          officer_user_id: request.actor_user_id,
          override_authorized_by: request.override_authorized_by,
        })
      }

      if (!this.approveClaimUseCase) {
        return Fail(
          'claims.adjudication_engine_unavailable: Title clearance engine is not configured; adjudication cannot be committed.'
        )
      }

      const actor = request.actor_user_id || 'system'
      const provenance = {
        share_reg_id: String(slice.share_reg_id),
        schedule_id: slice.schedule_id != null ? String(slice.schedule_id) : null,
        declared_acres: declaredAcres,
        slice_acres: sliceAcres,
        remarks: request.remarks?.trim() || null,
        actor_user_id: actor,
        adjudicated_at: new Date().toISOString(),
        previous_match_status: claim.match_status || null,
      }

      // Single atomic commit: link + MATCH flip + owner/bank sync + TitleCleared.
      const approval = await this.approveClaimUseCase.execute({
        claim_id: claim.id,
        approved_by: actor,
        heir_verified: false,
        adjudication: { share_reg_id: String(slice.share_reg_id), provenance },
      })
      if (approval.isFailure) return Fail(approval.error as string)

      return Ok({
        claim_id: claim.id,
        claim_code: claim.claim_code,
        share_reg_id: String(slice.share_reg_id),
        match_status: CLAIM_MATCH_STATUS.MATCH,
        state: CLAIM_STATES.TITLE_CLEARED,
      })
    } catch (e: any) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
