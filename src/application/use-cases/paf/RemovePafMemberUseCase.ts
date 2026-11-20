/**
 * RemovePafMemberUseCase
 *
 * Removes a family member from a PAF census record prior to census lock.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

export interface RemovePafMemberRequest {
  paf_id: string
  member_id: string
  actor_user_id: string
}

export class RemovePafMemberUseCase implements IUseCase<RemovePafMemberRequest, void> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: RemovePafMemberRequest): Promise<Result<void>> {
    if (!request.paf_id || !request.member_id) return Fail('validation.required')

    const family = await this.repo.findById(request.paf_id)
    if (!family) return Fail('paf.not_found')
    if (family.census_state === 'LOCKED') return Fail('paf.locked_no_edit')

    const member = (family.members ?? []).find((m) => m.member_id === request.member_id)
    if (!member) return Fail('paf.member_not_found')

    return this.repo.removeMember(request.member_id, request.actor_user_id)
  }
}
