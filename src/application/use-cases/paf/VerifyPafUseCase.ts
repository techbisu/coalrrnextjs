/**
 * VerifyPafUseCase
 *
 * Requires pan_verified=true (officer has physically checked PAN card).
 * Guards: no FLAGGED assets without justification.
 * Transitions FIELDSURVEY → VERIFICATION.
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { VerifyPafSchema } from '@/shared/schemas/paf.schema'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

export interface VerifyPafRequest {
  paf_id: string
  actor_user_id: string
  pan_verified: boolean
  comments?: string
}

export class VerifyPafUseCase implements IUseCase<VerifyPafRequest, { new_state: string }> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: VerifyPafRequest): Promise<Result<{ new_state: string }>> {
    const parsed = VerifyPafSchema.safeParse({ pan_verified: request.pan_verified, comments: request.comments })
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    // Check no FLAGGED assets without justification
    const flaggedWithoutJustification = (detail.assets ?? []).filter(
      (a) =>
        a.freeze_status === 'FLAGGED' &&
        a.asset_state !== 'REMOVED' &&
        (!a.justification || String(a.justification).trim() === ''),
    )
    if (flaggedWithoutJustification.length > 0) {
      return Fail('paf.flagged_assets_require_justification')
    }

    // Retry-safe: state already advanced, only the workflow projection may lag.
    const alreadyVerified = detail.census_state === 'VERIFICATION'

    if (!alreadyVerified) {
      // Mark PAN verified first
      const ts = nowEpoch()
      const markResult = await this.repo.markPanVerified(
        request.paf_id,
        request.actor_user_id,
        ts,
      )
      if (markResult.isFailure) return Fail(markResult.error)

      // Reconstitute with updated state
      const family = PafFamily.reconstitute({
        ...detail,
        pan_verified: true,
        pan_verified_by: request.actor_user_id,
        pan_verified_ts: ts,
      })

      const verifyResult = family.verify(request.actor_user_id)
      if (verifyResult.isFailure) return Fail(verifyResult.error)

      const updateResult = await this.repo.updateCensusState(
        request.paf_id,
        'VERIFICATION',
        request.actor_user_id,
      )
      if (updateResult.isFailure) return Fail(updateResult.error)
    }

    // Workflow transition — its Result is authoritative, never discarded.
        const workflowResult = await pafWorkflowService.verifyPaf(
          request.paf_id,
          request.actor_user_id,
        )
        if (workflowResult.isFailure) return Fail(workflowResult.error)

        await pafWorkflowService.onPhaseTransitioned(request.paf_id)

        // Publish PAF_VERIFIED domain event
        try {
          const { EventBus } = await import('@/core/notifications/EventBus')
          await EventBus.publish({
            event_name: 'PAF_VERIFIED',
            module: 'paf',
            entity_id: request.paf_id,
            user_id: request.actor_user_id,
            data: {
              paf_id: request.paf_id,
              new_state: 'VERIFICATION',
              pan_verified: request.pan_verified,
              actor_user_id: request.actor_user_id,
            },
          })
        } catch (eventErr: any) {
          console.warn('[VerifyPafUseCase] EventBus publish warning:', eventErr?.message)
        }

        return Ok({ new_state: 'VERIFICATION' })
  }
}
