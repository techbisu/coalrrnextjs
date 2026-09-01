/**
 * SavePafDraftUseCase
 *
 * Partial PATCH on a PAF family (INTAKE or FIELDSURVEY only).
 * PAN cannot be changed via PATCH — it must go through a new registration (supersession).
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { PafFamilyPatchSchema, type PafFamilyPatchInput } from '@/shared/schemas/paf.schema'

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
      updt_ts: BigInt(Date.now()),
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
      // NOTE: pan and aadhaar are NOT patchable — they go through a full supersession
    }

    const s4 = parsed.data.step4
    if (s4) {
      if (s4.dependency_years !== undefined) patch.dependency_years = s4.dependency_years
      if (s4.socioeconomic) patch.socioeconomic = s4.socioeconomic
    }

    return this.repo.saveDraft(request.paf_id, patch as any)
  }
}
