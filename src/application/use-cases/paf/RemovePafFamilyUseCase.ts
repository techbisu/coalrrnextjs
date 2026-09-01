/**
 * RemovePafFamilyUseCase
 *
 * Soft-delete (supersession) for records in INTAKE/FIELDSURVEY only.
 * Locked records cannot be superseded.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { randomUUID } from 'crypto'

export interface RemovePafFamilyRequest {
  paf_id: string
  actor_user_id: string
  reason: string
}

export class RemovePafFamilyUseCase implements IUseCase<RemovePafFamilyRequest, void> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: RemovePafFamilyRequest): Promise<Result<void>> {
    if (!request.paf_id) return Fail('validation.required')
    if (!request.reason || request.reason.trim().length < 5) return Fail('validation.min_length_5')

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    if (detail.census_state === 'LOCKED') return Fail('paf.locked_no_edit')
    if (detail.census_state === 'VERIFICATION') return Fail('paf.in_verification_no_delete')

    // Supersede with a tombstone marker (not a new PAF ID)
    const tombstone = `DEL/${request.paf_id}/${Date.now()}`
    return this.repo.supersede(request.paf_id, tombstone, request.actor_user_id)
  }
}
