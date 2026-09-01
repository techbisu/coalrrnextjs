/**
 * LockPafCensusUseCase
 *
 * Terminal transition: VERIFICATION → LOCKED.
 * Requires area_gm permission. Once locked, no edits are possible.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { LockPafSchema } from '@/shared/schemas/paf.schema'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

export interface LockPafCensusRequest {
  paf_id: string
  actor_user_id: string
  comments?: string
}

export class LockPafCensusUseCase implements IUseCase<LockPafCensusRequest, { new_state: string }> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: LockPafCensusRequest): Promise<Result<{ new_state: string }>> {
    const parsed = LockPafSchema.safeParse({ comments: request.comments })
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    // Reconstitute domain entity and apply lock guard
    const family = PafFamily.reconstitute({
      ...detail,
      
      
    })

    const lockResult = family.lock(request.actor_user_id)
    if (lockResult.isFailure) return Fail(lockResult.error)

    const updateResult = await this.repo.updateCensusState(request.paf_id, 'LOCKED', request.actor_user_id)
    if (updateResult.isFailure) return Fail(updateResult.error)

    await pafWorkflowService.lockPaf(request.paf_id, request.actor_user_id)

    return Ok({ new_state: 'LOCKED' })
  }
}
