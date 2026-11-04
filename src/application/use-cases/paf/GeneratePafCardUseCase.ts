/**
 * GeneratePafCardUseCase
 *
 * Generates or regenerates a PAF identity card for a project-affected family.
 *
 * Versions:
 *   - IDENTITY: Generated at Form-I promotion (shows family head name, masked PAN, category, project, issuance date).
 *   - FULL: Regenerated at census lock (includes verified family members count, asset summaries, digital signature hash, QR code payload).
 *
 * Supersession:
 *   - If an active card exists, marks it as 'REPLACED' and links superseded_by to the new card.
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import crypto from 'crypto'

export interface GeneratePafCardRequest {
  paf_id: string
  version: 'IDENTITY' | 'FULL'
  actor_user_id: string
  card_type?: 'ORIGINAL' | 'DUPLICATE' | 'REPLACEMENT'
}

export interface GeneratePafCardResponse {
  card_id: string
  card_no: string
  card_type: 'ORIGINAL' | 'DUPLICATE' | 'REPLACEMENT'
  card_status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'REPLACED'
  version: 'IDENTITY' | 'FULL'
  qr_code_data: string | null
  card_data: Record<string, unknown>
}

export class GeneratePafCardUseCase implements IUseCase<GeneratePafCardRequest, GeneratePafCardResponse> {
  constructor(private readonly pafRepo: IPafFamilyRepository) {}

  async execute(
    request: GeneratePafCardRequest,
    tx?: unknown
  ): Promise<Result<GeneratePafCardResponse>> {
    try {
      if (!request.paf_id) {
        return Fail('validation.paf_id_required')
      }

      // 1. Fetch family detail
      const family = await this.pafRepo.findById(request.paf_id)
      if (!family) {
        return Fail('paf.not_found')
      }

      // 2. Check for existing active card to establish supersession chain
      const activeCard = this.pafRepo.getActiveCardByPafId
        ? await this.pafRepo.getActiveCardByPafId(request.paf_id, tx)
        : await this.pafRepo.getActiveCard(request.paf_id, tx)
      const cardType = request.card_type ?? (activeCard ? 'REPLACEMENT' : 'ORIGINAL')

      // 3. Generate unique card number (bounded within 60 chars)
      const cleanPaf = family.paf_id.replace(/^PAF\//, '').replace(/\//g, '-')
      const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase()
      const cardNo = `PAF-CARD-${family.proj_cd}-${cleanPaf}-${request.version[0]}-${randomSuffix}`.slice(0, 60)

      const nowTs = nowEpoch()
      const issuanceIso = new Date(Number(nowTs)).toISOString()

      let cardData: Record<string, unknown>
      let signatureHash: string

      if (request.version === 'IDENTITY') {
        const sigPayload = {
          paf_id: family.paf_id,
          head: family.family_head_name,
          pan_last4: family.pan_last4,
          category: family.category,
          proj_cd: family.proj_cd,
          version: 'IDENTITY',
          issued_ts: Number(nowTs),
        }
        signatureHash = crypto.createHash('sha256').update(JSON.stringify(sigPayload)).digest('hex')

        cardData = {
          version: 'IDENTITY',
          paf_id: family.paf_id,
          proposal_id: family.proposal_id,
          proj_cd: family.proj_cd,
          family_head_name: family.family_head_name,
          pan_masked: `••••${family.pan_last4}`,
          category: family.category,
          issuance_date: issuanceIso,
          digital_signature_hash: signatureHash,
        }
      } else {
        // FULL version
        const membersCount = family.members ? family.members.length : 0
        const assetsCount = family.assets ? family.assets.length : 0

        const assetByClass = (family.assets ?? []).reduce((acc: Record<string, number>, a) => {
          acc[a.asset_class] = (acc[a.asset_class] || 0) + 1
          return acc
        }, {})

        const memberRosterSummary = (family.members ?? []).map((m) => ({
          member_id: m.member_id,
          member_name: m.member_name,
          relation: m.relation,
          age: m.age,
          gender: m.gender,
          pan_masked: m.pan_last4 ? `••••${m.pan_last4}` : null,
          is_dependent: m.is_dependent,
        }))

        const sigPayload = {
          paf_id: family.paf_id,
          head: family.family_head_name,
          pan_last4: family.pan_last4,
          category: family.category,
          proj_cd: family.proj_cd,
          members_count: membersCount,
          assets_count: assetsCount,
          version: 'FULL',
          issued_ts: Number(nowTs),
        }
        signatureHash = crypto.createHash('sha256').update(JSON.stringify(sigPayload)).digest('hex')

        cardData = {
          version: 'FULL',
          paf_id: family.paf_id,
          proposal_id: family.proposal_id,
          proj_cd: family.proj_cd,
          family_head_name: family.family_head_name,
          pan_masked: `••••${family.pan_last4}`,
          category: family.category,
          verified_family_members_count: membersCount,
          member_roster_summary: memberRosterSummary,
          asset_summaries: {
            total_assets: assetsCount,
            by_class: assetByClass,
          },
          issuance_date: issuanceIso,
          digital_signature_hash: signatureHash,
        }
      }

      // QR Code payload contains essential identity verification data + signature hash
      const qrCodeData = JSON.stringify({
        paf_id: family.paf_id,
        card_no: cardNo,
        version: request.version,
        head: family.family_head_name,
        pan_last4: family.pan_last4,
        sig: signatureHash,
      })

      const newCardId = crypto.randomUUID()

      // 4. Create new active card
      const createRes = await this.pafRepo.createCard(
        {
          card_id: newCardId,
          paf_id: request.paf_id,
          card_no: cardNo,
          card_type: cardType,
          card_status: 'ACTIVE',
          issued_ts: nowTs,
          issued_by: request.actor_user_id,
          card_data: cardData,
          qr_code_data: qrCodeData,
          entry_by: request.actor_user_id,
          entry_ts: nowTs,
        },
        tx
      )

      if (createRes.isFailure) {
        return Fail(createRes.error)
      }

      // 5. Supersede previous active card if present — must not leave two ACTIVE
      if (activeCard) {
        const supersedeRes = await this.pafRepo.supersedeCard(
          activeCard.card_id,
          newCardId,
          request.actor_user_id,
          tx
        )
        if (supersedeRes.isFailure) {
          return Fail(supersedeRes.error)
        }
      }

      return Ok({
        card_id: newCardId,
        card_no: cardNo,
        card_type: cardType,
        card_status: 'ACTIVE',
        version: request.version,
        qr_code_data: qrCodeData,
        card_data: cardData,
      })
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
