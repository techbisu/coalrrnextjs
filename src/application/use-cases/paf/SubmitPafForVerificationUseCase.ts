/**
 * SubmitPafForVerificationUseCase
 *
 * Guards: checklist satisfied, PAN present (not LGCY), dependency_years ok.
 * Transitions INTAKE → FIELDSURVEY.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { SubmitForVerificationSchema } from '@/shared/schemas/paf.schema'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

export interface SubmitPafForVerificationRequest {
  paf_id: string
  actor_user_id: string
  comments?: string
}

export class SubmitPafForVerificationUseCase
  implements IUseCase<SubmitPafForVerificationRequest, { new_state: string }>
{
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: SubmitPafForVerificationRequest): Promise<Result<{ new_state: string }>> {
    const parsed = SubmitForVerificationSchema.safeParse({ comments: request.comments })
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    // Reconstitute domain entity
    const family = PafFamily.reconstitute({ ...detail })

    // Domain guard
    const submitResult = family.submitForVerification(request.actor_user_id)
    if (submitResult.isFailure) return Fail(submitResult.error)

    // Persist state change
    const updateResult = await this.repo.updateCensusState(
      request.paf_id,
      'FIELDSURVEY',
      request.actor_user_id,
    )
    if (updateResult.isFailure) return Fail(updateResult.error)

    // Workflow transition
    await pafWorkflowService.submitForVerification(request.paf_id, request.actor_user_id)
    await pafWorkflowService.onPhaseTransitioned(request.paf_id)

    return Ok({ new_state: 'FIELDSURVEY' })
  }
}
