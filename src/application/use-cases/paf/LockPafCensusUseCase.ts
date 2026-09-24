/**
 * LockPafCensusUseCase
 *
 * Terminal transition: VERIFICATION → LOCKED.
 * Requires area_gm permission. Once locked, no edits are possible.
 *
 * Rules:
 *   - Verifies pan_verified === true
 *   - Verifies no asset has freeze_status === 'FLAGGED' without justification
 *   - Generates 'FULL' PAF Card
 *   - Dispatches PafCensusLockedEvent via EventBus
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { LockPafSchema } from '@/shared/schemas/paf.schema'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'
import { GeneratePafCardUseCase } from './GeneratePafCardUseCase'
import { EventBus } from '@/core/notifications/EventBus'

export interface LockPafCensusRequest {
  paf_id: string
  actor_user_id: string
  comments?: string
}

export interface LockPafCensusResponse {
  new_state: string
  card_no?: string
}

export class LockPafCensusUseCase implements IUseCase<LockPafCensusRequest, LockPafCensusResponse> {
  private readonly generateCardUseCase: GeneratePafCardUseCase

  constructor(
    private readonly repo: IPafFamilyRepository,
    generateCardUseCase?: GeneratePafCardUseCase
  ) {
    this.generateCardUseCase = generateCardUseCase ?? new GeneratePafCardUseCase(this.repo)
  }

  async execute(request: LockPafCensusRequest): Promise<Result<LockPafCensusResponse>> {
    const parsed = LockPafSchema.safeParse({ comments: request.comments })
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    // 1. Verify family pan_verified === true (else return Fail('paf.pan_verification_required'))
    if (!detail.pan_verified) {
      return Fail('paf.pan_verification_required')
    }

    // 2. Verify no asset has freeze_status === 'FLAGGED' without justification
    const unresolvedFlagged = (detail.assets || []).some(
      (a) => a.freeze_status === 'FLAGGED' && (!a.justification || a.justification.trim() === '')
    )
    if (unresolvedFlagged) {
      return Fail('paf.cannot_lock_with_unresolved_flagged_assets')
    }

    // 3. Reconstitute domain entity and apply lock guard
    const family = PafFamily.reconstitute({ ...detail })

    const lockResult = family.lock(request.actor_user_id)
    if (lockResult.isFailure) return Fail(lockResult.error)

    const updateResult = await this.repo.updateCensusState(request.paf_id, 'LOCKED', request.actor_user_id)
    if (updateResult.isFailure) return Fail(updateResult.error)

    // 4. Generate FULL card
    const cardResult = await this.generateCardUseCase.execute({
      paf_id: request.paf_id,
      version: 'FULL',
      actor_user_id: request.actor_user_id,
    })
    if (cardResult.isFailure) {
      return Fail(cardResult.error)
    }

    await pafWorkflowService.lockPaf(request.paf_id, request.actor_user_id)
    await pafWorkflowService.onPhaseTransitioned(request.paf_id)

    // 5. Dispatch PafCensusLockedEvent via EventBus
    try {
      await EventBus.publish({
        event_name: 'PafCensusLockedEvent',
        module: 'paf',
        entity_id: request.paf_id,
        user_id: request.actor_user_id,
        data: {
          paf_id: request.paf_id,
          proposal_id: detail.proposal_id,
          proj_cd: detail.proj_cd,
          actor_user_id: request.actor_user_id,
          card_no: cardResult.value.card_no,
          locked_ts: Date.now(),
        },
      })
    } catch (e) {
      console.warn('[LockPafCensusUseCase] EventBus.publish failed:', e)
    }

    return Ok({ new_state: 'LOCKED', card_no: cardResult.value.card_no })
  }
}
