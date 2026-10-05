/**
 * AddPafMemberUseCase
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafMemberRow } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { AddMemberSchema, type FamilyMemberInput } from '@/shared/schemas/paf.schema'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'
import { randomUUID } from 'crypto'

export type AddPafMemberRequest = FamilyMemberInput & {
  paf_id: string
  actor_user_id: string
}

export class AddPafMemberUseCase implements IUseCase<AddPafMemberRequest, PafMemberRow> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: AddPafMemberRequest): Promise<Result<PafMemberRow>> {
    const parsed = AddMemberSchema.safeParse(request)
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const data = parsed.data

    // Guard: family must not be locked
    const family = await this.repo.findById(request.paf_id)
    if (!family) return Fail('paf.not_found')
    if (family.census_state === 'LOCKED') return Fail('paf.locked_no_edit')

    // Hash PAN if provided for adult members
    let pan_hash: string | null = null
    let pan_last4: string | null = null
    if (data.pan && typeof data.pan === 'string' && data.pan.trim() !== '') {
      const panResult = PanNumber.create(data.pan as string)
      if (panResult.isFailure) return Fail(panResult.error)
      const storable = panResult.value.toStorable()
      pan_hash = storable.pan_hash
      pan_last4 = storable.pan_last4
    }

    // Hash Aadhaar if provided
    let aadhaar_hash: string | null = null
    let aadhaar_last4: string | null = null
    if (data.aadhaar && typeof data.aadhaar === 'string') {
      const h = hashAadhaar(data.aadhaar as string)
      aadhaar_hash = h.aadhaar_hash
      aadhaar_last4 = h.aadhaar_last4
    }

    return this.repo.addMember({
      member_id: randomUUID(),
      paf_id: request.paf_id,
      member_name: data.member_name,
      relation: data.relation,
      age: data.age ?? null,
      gender: data.gender ?? null,
      aadhaar_hash,
      aadhaar_last4,
      pan_hash,
      pan_last4,
      is_dependent: data.is_dependent ?? true,
      entry_by: request.actor_user_id,
      entry_ts: nowEpoch(),
    })
  }
}
