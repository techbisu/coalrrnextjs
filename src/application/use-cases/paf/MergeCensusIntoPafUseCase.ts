/**
 * MergeCensusIntoPafUseCase
 *
 * Enriches an existing PAF record (created via Form-I promotion in 'AWAITING_CENSUS' state)
 * with the census survey data:
 *   - Step 2: family members
 *   - Step 3: physical assets
 *   - Step 4: socio-economic data & vulnerability
 *
 * Identity fields are strictly PRESERVED:
 *   - pan_hash, pan_last4, owner_id, category ('LANDOWNER'), source ('FORM_I_VERIFIED')
 *
 * Auto-links paf_family_member.owner_id when a member's PAN matches a master.land_owner record.
 * Transitions census_state: 'AWAITING_CENSUS' -> 'VERIFICATION'.
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, CreateMemberDto, CreateAssetDto } from '@/modules/paf/interfaces/IPafFamilyRepository'
import type { Step2Input, Step3Input, Step4Input } from '@/shared/schemas/paf.schema'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'
import { AssetId } from '@/domain/value-objects/PafId'
import { randomUUID } from 'crypto'
import { PAF_EXEMPT_ASSET_CLASSES } from '@/core/config/paf.config'

export interface MergeCensusIntoPafRequest {
  paf_id: string
  proposal_id?: string
  actor_user_id: string
  step2?: Step2Input
  step3?: Step3Input
  step4?: Step4Input
  sync_id?: string
  client_ts?: number
}

export class MergeCensusIntoPafUseCase implements IUseCase<MergeCensusIntoPafRequest, { paf_id: string }> {
  constructor(private readonly pafRepo: IPafFamilyRepository) {}

  async execute(request: MergeCensusIntoPafRequest): Promise<Result<{ paf_id: string }>> {
    try {
      if (!request.paf_id) {
        return Fail('validation.paf_id_required')
      }

      // 1. Fetch existing PAF family record
      const existing = await this.pafRepo.findById(request.paf_id)
      if (!existing) {
        return Fail('paf.not_found')
      }

      // 2. Validate current census_state: must be AWAITING_CENSUS
      if (existing.census_state !== 'AWAITING_CENSUS') {
        return Fail('paf.invalid_state_for_merge')
      }

      const nowTs = nowEpoch()

      // 3. Step 2: Merge Members & Auto-link owner_id
      if (request.step2?.members && request.step2.members.length > 0) {
        const memberDtos: CreateMemberDto[] = []

        for (const m of request.step2.members) {
          const memberId = m.member_id || randomUUID()
          let pan_hash: string | null = null
          let pan_last4: string | null = null
          let memberOwnerId: string | null = null

          if (m.pan) {
            const panRes = PanNumber.create(m.pan)
            if (panRes.isSuccess) {
              const storable = panRes.value.toStorable()
              pan_hash = storable.pan_hash
              pan_last4 = storable.pan_last4

              // Auto-link paf_family_member.owner_id when member's PAN matches a master.land_owner record
              const ownerRecord = await this.pafRepo.findLandOwnerByPanHash(pan_hash)
              if (ownerRecord) {
                memberOwnerId = ownerRecord.owner_id
              }
            }
          }

          let aadhaar_hash: string | null = null
          let aadhaar_last4: string | null = null
          if (m.aadhaar) {
            const hashed = hashAadhaar(m.aadhaar)
            aadhaar_hash = hashed.aadhaar_hash
            aadhaar_last4 = hashed.aadhaar_last4
          }

          memberDtos.push({
            member_id: memberId,
            paf_id: request.paf_id,
            member_name: m.member_name,
            relation: m.relation,
            age: m.age ?? null,
            gender: m.gender ?? null,
            aadhaar_hash,
            aadhaar_last4,
            pan_hash,
            pan_last4,
            is_dependent: m.is_dependent ?? true,
            owner_id: memberOwnerId,
            entry_by: request.actor_user_id,
            entry_ts: nowTs,
          })
        }

        const saveMembersRes = await this.pafRepo.saveMembers(request.paf_id, memberDtos)
        if (saveMembersRes.isFailure) {
          return Fail(saveMembersRes.error)
        }
      }

      // 4. Step 3: Merge Assets
      if (request.step3?.assets && request.step3.assets.length > 0) {
        const existingAssetsMap = new Map((existing.assets ?? []).map((ea) => [ea.asset_id, ea]))

        const assetDtos: CreateAssetDto[] = request.step3.assets.map((a, idx) => {
          const assetId = a.asset_id || AssetId.fromParts(request.paf_id, idx + 1).value
          const existingAsset = assetId ? existingAssetsMap.get(assetId) : undefined

          let freezeStatus = (a as any).freeze_status
          if (!freezeStatus) {
            if (existingAsset?.freeze_status) {
              freezeStatus = existingAsset.freeze_status
            } else {
              freezeStatus = PAF_EXEMPT_ASSET_CLASSES.has(a.asset_class as any) ? 'EXEMPT' : 'PENDING'
            }
          }

          const justification = (a as any).justification !== undefined
            ? (a as any).justification
            : (existingAsset?.justification ?? null)

          return {
            asset_id: assetId,
            paf_id: request.paf_id,
            asset_class: a.asset_class,
            asset_type: a.asset_type,
            description: a.description ?? null,
            schedule_id: a.schedule_id ?? null,
            mouza_lgd: a.mouza_lgd ?? null,
            plot_no: a.plot_no ?? null,
            geometry: (a as any).geometry ?? undefined,
            quantity: a.quantity,
            unit: a.unit,
            dimensions: (a as any).dimensions ?? undefined,
            freeze_status: freezeStatus,
            justification,
            entry_by: request.actor_user_id,
            entry_ts: nowTs,
          }
        })

        const saveAssetsRes = await this.pafRepo.saveAssets(request.paf_id, assetDtos)
        if (saveAssetsRes.isFailure) {
          return Fail(saveAssetsRes.error)
        }
      }

      // 5. Step 4: Merge Socio-Economic & Dependency (Preserve identity fields)
      const patchData: any = {
        updt_by: request.actor_user_id,
      }

      if (request.step4) {
        if (request.step4.dependency_years !== undefined) {
          patchData.dependency_years = request.step4.dependency_years
        }
        const existingSocio = (existing.socioeconomic as Record<string, unknown>) ?? {}
        patchData.socioeconomic = {
          ...existingSocio,
          ...(request.step4.socioeconomic ?? {}),
          ...(request.step4.land_elsewhere !== undefined ? { land_elsewhere: request.step4.land_elsewhere } : {}),
          ...(request.step4.monthly_income_band ? { monthly_income_band: request.step4.monthly_income_band } : {}),
          ...(request.step4.house_type ? { house_type: request.step4.house_type } : {}),
        }
      }

      const draftRes = await this.pafRepo.saveDraft(request.paf_id, patchData)
      if (draftRes.isFailure) {
        return Fail(draftRes.error)
      }

      // 6. Transition census_state: 'AWAITING_CENSUS' -> 'VERIFICATION'
      const stateRes = await this.pafRepo.updateCensusState(request.paf_id, 'VERIFICATION', request.actor_user_id)
      if (stateRes.isFailure) {
        return Fail(stateRes.error)
      }

      return Ok({ paf_id: request.paf_id })
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
