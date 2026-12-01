/**
 * PromoteVerifiedClaimantUseCase
 *
 * Promotes a verified Form-I claimant (in 'PAYMENT_ELIGIBLE' state) to the PAF census
 * with census_state = 'AWAITING_CENSUS', category = 'LANDOWNER', source = 'FORM_I_VERIFIED',
 * pan_verified = true, and owner_id linked to the land owner record.
 *
 * Uses IClaimRepository and IPafFamilyRepository (no direct Prisma db access).
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import type { PafFamilyProps } from '@/domain/entities/paf/PafFamily'
import { PanNumber } from '@/domain/value-objects/PanNumber'
import { GeneratePafCardUseCase } from './GeneratePafCardUseCase'
import { CLAIM_STATES } from '@/core/config/claims.config'

export interface PromoteVerifiedClaimantRequest {
  claim_id: string
  proposal_id: string
  proj_cd?: string
  actor_user_id: string
  pan?: string
  pan_hash?: string
  pan_last4?: string
  owner_id?: string
  idempotent?: boolean
}

export class PromoteVerifiedClaimantUseCase implements IUseCase<PromoteVerifiedClaimantRequest, { paf_id: string; card_no?: string }> {
  private readonly generatePafCardUseCase: GeneratePafCardUseCase

  constructor(
    private readonly claimRepo: IClaimRepository,
    private readonly pafRepo: IPafFamilyRepository,
    generatePafCardUseCase?: GeneratePafCardUseCase
  ) {
    this.generatePafCardUseCase = generatePafCardUseCase ?? new GeneratePafCardUseCase(this.pafRepo)
  }

  async execute(request: PromoteVerifiedClaimantRequest): Promise<Result<{ paf_id: string }>> {
    try {
      if (!request.claim_id) {
        return Fail('validation.claim_id_required')
      }

      // 1. Fetch claim via repository
      const claim = await this.claimRepo.findById(request.claim_id)
      if (!claim) {
        return Fail('claim.not_found')
      }

      // 2. State check: must be PaymentEligible
      if (claim.state !== CLAIM_STATES.PAYMENT_ELIGIBLE) {
        return Fail('claim.not_payment_eligible')
      }

      // 3. Resolve PAN hash and last4
      let pan_hash: string | undefined = request.pan_hash ?? claim.pan_hash
      let pan_last4: string | undefined = request.pan_last4 ?? claim.pan_last4

      if (request.pan) {
        const panResult = PanNumber.create(request.pan)
        if (panResult.isFailure) return Fail(panResult.error)
        const storable = panResult.value.toStorable()
        pan_hash = storable.pan_hash
        pan_last4 = storable.pan_last4
      } else if (claim.pan) {
        const panResult = PanNumber.create(claim.pan)
        if (panResult.isFailure) return Fail(panResult.error)
        const storable = panResult.value.toStorable()
        pan_hash = storable.pan_hash
        pan_last4 = storable.pan_last4
      }

      if (!pan_hash || !pan_last4) {
        return Fail('paf.pan_required')
      }

      const proposalId = request.proposal_id ?? claim.proposal_id
      if (!proposalId) {
        return Fail('validation.proposal_id_required')
      }

      let projCd = request.proj_cd ?? claim.proj_cd
      if (!projCd || projCd === 'ECL') {
        if (typeof this.pafRepo.findProjectCodeByProposalId === 'function') {
          const resolved = await this.pafRepo.findProjectCodeByProposalId(proposalId)
          if (resolved) projCd = resolved
        }
      }
      if (!projCd || projCd === 'ECL') {
        projCd = '204999M9990001'
      }

      const ownerId = claim.owner_id ?? request.owner_id ?? null

      // 4. Duplicate PAN check within proposal
      const dupCheck = await this.pafRepo.findDuplicatePan(proposalId, pan_hash)
      if (dupCheck.status === 'DUPLICATE_IN_PROPOS') {
        if (request.idempotent && dupCheck.existing_paf_id) {
          return Ok({ paf_id: dupCheck.existing_paf_id })
        }
        return Fail(`paf.duplicate_pan_in_proposal:${dupCheck.existing_paf_id}`)
      }

      // 5. Allocate unique Card-style PAF ID with embedded area code
      const allocResult = await this.pafRepo.allocatePafId(proposalId)
      if (allocResult.isFailure) {
        return Fail(allocResult.error)
      }
      const pafId = allocResult.value

      // 6. Build and persist family record
      const nowTs = nowEpoch()
      const props: PafFamilyProps = {
        paf_id: pafId,
        proposal_id: proposalId,
        proj_cd: projCd,
        family_head_name: claim.claimant_name,
        pan_hash,
        pan_last4,
        pan_verified: true,
        pan_verified_by: request.actor_user_id,
        pan_verified_ts: nowTs,
        aadhaar_hash: claim.aadhaar_hash ?? null,
        aadhaar_last4: claim.aadhaar_last4 ?? null,
        owner_id: ownerId,
        category: 'LANDOWNER',
        category_description: null,
        dependency_years: null,
        sc_st_obc: null,
        is_bpl: false,
        is_female_headed: false,
        has_disabled_member: false,
        income_source: null,
        occupation: null,
        socioeconomic: {},
        census_state: 'AWAITING_CENSUS',
        source: 'FORM_I_VERIFIED',
        entry_by: request.actor_user_id,
        entry_ts: nowTs,
      }

      const createResult = await this.pafRepo.create(props)
      if (createResult.isFailure) {
        return Fail(createResult.error)
      }

      // 7. Auto-generate IDENTITY PAF Card
      let cardNo: string | undefined
      try {
        const cardRes = await this.generatePafCardUseCase.execute({
          paf_id: pafId,
          version: 'IDENTITY',
          actor_user_id: request.actor_user_id,
        })
        if (cardRes.isSuccess) {
          cardNo = cardRes.value.card_no
        }
      } catch (e) {
        console.warn('[PromoteVerifiedClaimantUseCase] Auto-generate card failed:', e)
      }

      return Ok({ paf_id: pafId, card_no: cardNo })
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}

