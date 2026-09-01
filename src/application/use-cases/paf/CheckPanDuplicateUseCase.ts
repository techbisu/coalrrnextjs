/**
 * CheckPanDuplicateUseCase
 *
 * Hashes PAN server-side, checks for same-proposal and cross-proposal duplicates.
 * Rate-limited at the route level. The full PAN never leaves this use case.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafDuplicatePanResult } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { PanCheckRequestSchema, type PanCheckRequestInput } from '@/shared/schemas/paf.schema'
import { PanNumber } from '@/domain/value-objects/PanNumber'

export class CheckPanDuplicateUseCase implements IUseCase<PanCheckRequestInput, PafDuplicatePanResult> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: PanCheckRequestInput): Promise<Result<PafDuplicatePanResult>> {
    const parsed = PanCheckRequestSchema.safeParse(request)
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    // Hash PAN server-side — never log the plain value
    const panResult = PanNumber.create(parsed.data.pan as string)
    if (panResult.isFailure) return Fail(panResult.error)
    const { pan_hash } = panResult.value.toStorable()

    const result = await this.repo.findDuplicatePan(parsed.data.proposal_id, pan_hash)
    return Ok(result)
  }
}
