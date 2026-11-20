/**
 * UpdatePafMemberUseCase
 *
 * Updates an existing family member on a PAF record before census lock.
 * Enforces lifecycle state rule: Mutations only permitted in INTAKE, FIELDSURVEY, or SUBMITTED.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafMemberRow, UpdateMemberDto } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'

export interface UpdatePafMemberRequest {
  paf_id: string
  member_id: string
  patch: {
    member_name?: string
    relation?: string
    age?: number | null
    gender?: string | null
    is_dependent?: boolean
    pan?: string | null
    aadhaar?: string | null
    owner_id?: string | null
  }
  actor_user_id: string
}

export class UpdatePafMemberUseCase implements IUseCase<UpdatePafMemberRequest, PafMemberRow> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: UpdatePafMemberRequest): Promise<Result<PafMemberRow>> {
    if (!request.paf_id || !request.member_id) return Fail('validation.required')

    const family = await this.repo.findById(request.paf_id)
    if (!family) return Fail('paf.not_found')
    if (family.census_state === 'LOCKED') return Fail('paf.locked_no_edit')

    const member = (family.members ?? []).find((m) => m.member_id === request.member_id)
    if (!member) return Fail('paf.member_not_found')

    const dto: UpdateMemberDto = {}
    const p = request.patch || {}

    if (p.member_name !== undefined) dto.member_name = p.member_name.trim()
    if (p.relation !== undefined) dto.relation = p.relation
    if (p.age !== undefined) dto.age = p.age != null ? Number(p.age) : null
    if (p.gender !== undefined) dto.gender = p.gender
    if (p.is_dependent !== undefined) dto.is_dependent = Boolean(p.is_dependent)
    if (p.owner_id !== undefined) dto.owner_id = p.owner_id

    // Process PAN if provided
    if (p.pan !== undefined) {
      if (p.pan && typeof p.pan === 'string' && p.pan.trim() !== '') {
        const panRes = PanNumber.create(p.pan)
        if (panRes.isFailure) return Fail(panRes.error)
        const storable = panRes.value.toStorable()
        dto.pan_hash = storable.pan_hash
        dto.pan_last4 = storable.pan_last4
      } else {
        dto.pan_hash = null
        dto.pan_last4 = null
      }
    }

    // Process Aadhaar if provided
    if (p.aadhaar !== undefined) {
      if (p.aadhaar && typeof p.aadhaar === 'string' && p.aadhaar.trim() !== '') {
        const h = hashAadhaar(p.aadhaar)
        dto.aadhaar_hash = h.aadhaar_hash
        dto.aadhaar_last4 = h.aadhaar_last4
      } else {
        dto.aadhaar_hash = null
        dto.aadhaar_last4 = null
      }
    }

    return this.repo.updateMember(request.member_id, dto)
  }
}
