/**
 * SavePafDraftUseCase
 *
 * Partial PATCH on a PAF family (INTAKE or FIELDSURVEY only).
 * PAN cannot be changed via PATCH — it must go through a new registration (supersession).
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

import { PafFamilyPatchSchema, type PafFamilyPatchInput } from '@/shared/schemas/paf.schema'


// Generate UUID v4 for new member/asset IDs
function uuid(): string {
  return crypto.randomUUID();
}

export type SavePafDraftRequest = PafFamilyPatchInput & {
  paf_id: string
  actor_user_id: string
}

export class SavePafDraftUseCase implements IUseCase<SavePafDraftRequest, void> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: SavePafDraftRequest): Promise<Result<void>> {
    // Validate patch payload
    const parsed = PafFamilyPatchSchema.safeParse(request)
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    // Build a flat patch object from step data
    const patch: Record<string, unknown> = {
      updt_by: request.actor_user_id,
      updt_ts: nowEpoch(),
    }

    const s1 = parsed.data.step1
    if (s1) {
      if (s1.family_head_name) patch.family_head_name = s1.family_head_name
      if (s1.category) patch.category = s1.category
      if (s1.sc_st_obc !== undefined) patch.sc_st_obc = s1.sc_st_obc
      if (s1.is_bpl !== undefined) patch.is_bpl = s1.is_bpl
      if (s1.is_female_headed !== undefined) patch.is_female_headed = s1.is_female_headed
      if (s1.has_disabled_member !== undefined) patch.has_disabled_member = s1.has_disabled_member
      if (s1.income_source !== undefined) patch.income_source = s1.income_source
      if (s1.occupation !== undefined) patch.occupation = s1.occupation
      if (
        s1.bank_name !== undefined ||
        s1.account_number !== undefined ||
        s1.ifsc_code !== undefined ||
        s1.branch_name !== undefined ||
        s1.account_type !== undefined ||
        s1.verification_file_id !== undefined ||
        s1.pan_card_file_id !== undefined ||
        s1.caste_cert_file_id !== undefined ||
        s1.bpl_cert_file_id !== undefined ||
        s1.disability_cert_file_id !== undefined ||
        s1.passbook_file_id !== undefined
      ) {
        const existing = typeof this.repo.findById === 'function' ? await this.repo.findById(request.paf_id) : null
        const currentSocio = ((existing?.socioeconomic || {}) as Record<string, unknown>)
        const currentBank = ((currentSocio.bank_details || {}) as Record<string, unknown>)
        patch.socioeconomic = {
          ...currentSocio,
          ...(s1.pan_card_file_id !== undefined ? { pan_card_file_id: s1.pan_card_file_id } : {}),
          ...(s1.caste_cert_file_id !== undefined ? { caste_cert_file_id: s1.caste_cert_file_id } : {}),
          ...(s1.bpl_cert_file_id !== undefined ? { bpl_cert_file_id: s1.bpl_cert_file_id } : {}),
          ...(s1.disability_cert_file_id !== undefined ? { disability_cert_file_id: s1.disability_cert_file_id } : {}),
          ...(s1.passbook_file_id !== undefined ? { passbook_file_id: s1.passbook_file_id } : {}),
          bank_details: {
            ...currentBank,
            ...(s1.bank_name !== undefined ? { bank_name: s1.bank_name } : {}),
            ...(s1.account_number !== undefined ? { account_number: s1.account_number } : {}),
            ...(s1.ifsc_code !== undefined ? { ifsc_code: s1.ifsc_code } : {}),
            ...(s1.branch_name !== undefined ? { branch_name: s1.branch_name } : {}),
            ...(s1.account_type !== undefined ? { account_type: s1.account_type } : {}),
            ...(s1.verification_file_id !== undefined ? { verification_file_id: s1.verification_file_id } : {}),
            ...(s1.passbook_file_id !== undefined ? { passbook_file_id: s1.passbook_file_id } : {}),
          },
        }
      }
      // NOTE: pan and aadhaar are NOT patchable — they go through a full supersession
    }

    const s4 = parsed.data.step4
    if (s4) {
      if (s4.dependency_years !== undefined) patch.dependency_years = s4.dependency_years
      if (s4.income_source !== undefined) patch.income_source = s4.income_source
      const existing = typeof this.repo.findById === 'function' ? await this.repo.findById(request.paf_id) : null
      const currentSocio = ((existing?.socioeconomic || patch.socioeconomic || {}) as Record<string, unknown>)
      patch.socioeconomic = {
        ...currentSocio,
        ...(s4.monthly_income_band !== undefined ? { monthly_income_band: s4.monthly_income_band } : {}),
        ...(s4.house_type !== undefined ? { house_type: s4.house_type } : {}),
        ...(s4.land_elsewhere !== undefined ? { land_elsewhere: s4.land_elsewhere } : {}),
        ...(s4.land_elsewhere_details !== undefined ? { land_elsewhere_details: s4.land_elsewhere_details } : {}),
        ...(s4.residence_proof_file_id !== undefined ? { residence_proof_file_id: s4.residence_proof_file_id } : {}),
        ...(s4.socioeconomic || {}),
      }
    }


    // Step 2: Members
    const s2 = (request as any).step2
    if (s2?.members && Array.isArray(s2.members)) {
      const nowTs = nowEpoch()
      const memberDtos = s2.members.map((m: any) => ({
        member_id: m.member_id || uuid(),
        paf_id: request.paf_id,
        member_name: m.member_name,
        relation: m.relation,
        age: m.age ?? null,
        gender: m.gender ?? null,
        aadhaar_hash: undefined,
        aadhaar_last4: m.aadhaar?.includes('•') ? m.aadhaar.slice(-4) : undefined,
        pan_hash: undefined,
        pan_last4: m.pan?.includes('•') ? m.pan.slice(-4) : undefined,
        is_dependent: m.is_dependent ?? true,
        entry_by: request.actor_user_id,
        entry_ts: nowTs,
      }))
      const memberResult = await this.repo.saveMembers(request.paf_id, memberDtos)
      if (memberResult.isFailure) return memberResult
    }

    // Step 3: Assets
    const s3 = (request as any).step3
    if (s3?.assets && Array.isArray(s3.assets)) {
      const nowTs = nowEpoch()
      const assetDtos = s3.assets.map((a: any) => {
        const photoFileId = a.photo_file_id || a.dimensions?.photo_file_id || null
        const photoFileIds = a.photo_file_ids || a.dimensions?.photo_file_ids || (photoFileId ? [photoFileId] : [])
        const dimensions = {
          ...(a.dimensions || {}),
          ...(photoFileId ? { photo_file_id: photoFileId } : {}),
          ...(photoFileIds.length > 0 ? { photo_file_ids: photoFileIds } : {}),
        }
        return {
          asset_id: a.asset_id || uuid(),
          paf_id: request.paf_id,
          asset_class: a.asset_class,
          asset_type: a.asset_type,
          description: a.description ?? null,
          schedule_id: a.schedule_id ?? null,
          mouza_lgd: a.mouza_lgd ?? null,
          plot_no: a.plot_no ?? null,
          geometry: a.geometry ?? undefined,
          quantity: a.quantity ?? 1,
          unit: a.unit ?? 'EACH',
          dimensions: Object.keys(dimensions).length > 0 ? dimensions : undefined,
          freeze_status: a.freeze_status ?? 'PENDING',
          entry_by: request.actor_user_id,
          entry_ts: nowTs,
        }
      })
      const assetResult = await this.repo.saveAssets(request.paf_id, assetDtos)
      if (assetResult.isFailure) return assetResult
    }

    return this.repo.saveDraft(request.paf_id, patch as any)
  }
}
