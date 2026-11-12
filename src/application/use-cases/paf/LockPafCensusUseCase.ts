/**
 * LockPafCensusUseCase
 *
 * Terminal transition: VERIFICATION -> LOCKED.
 *
 * Guarantees
 * ----------
 * 1. Fail-closed prerequisites (Contract C9):
 *    - family head PAN verified
 *    - no FLAGGED asset without an officer justification
 *    - domain aggregate must be in VERIFICATION
 *    (roster/asset completeness is enforced as spine edge guards
 *     `pafMembersVerified` / `pafAssetsRecorded` / `pafNoUnresolvedFlaggedAssets`.)
 * 2. Atomicity (Contract C9b): the census_state flip, the FULL PAF card creation,
 *    the supersession of the previous card, and the `PafCensusLockedEvent` outbox
 *    row commit in ONE transaction. A failure anywhere leaves the family exactly
 *    as it was — never LOCKED without an ACTIVE FULL card.
 * 3. Idempotency: locking an already-LOCKED family that holds an ACTIVE FULL card
 *    is a no-op success (safe client retry).
 *
 * The workflow-spine projection is applied after the commit. It is deliberately
 * non-blocking: R&R (M7) reads `paf_family.census_state`, never `process.state`,
 * so a projection hiccup must not hold up payroll compilation.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { LockPafSchema } from '@/shared/schemas/paf.schema'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'
import { GeneratePafCardUseCase } from './GeneratePafCardUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { PAF_FREEZE_STATUSES } from '@/core/config/paf.config'

const FLAGGED = PAF_FREEZE_STATUSES[2]

/** Internal sentinel: rolls the surrounding transaction back and carries the public error. */
class LockTransactionError extends Error {
  constructor(public readonly reason: string) {
    super(reason)
    this.name = 'LockTransactionError'
  }
}

export interface LockPafCensusRequest {
  paf_id: string
  actor_user_id: string
  comments?: string
}

export interface LockPafCensusResponse {
  new_state: string
  card_no?: string
  card_id?: string
  /** false when the census is locked but the workflow-spine projection failed. */
  workflow_synced: boolean
}

export class LockPafCensusUseCase
  implements IUseCase<LockPafCensusRequest, LockPafCensusResponse>
{
  private readonly generateCardUseCase: GeneratePafCardUseCase

  constructor(
    private readonly repo: IPafFamilyRepository,
    generateCardUseCase?: GeneratePafCardUseCase
  ) {
    this.generateCardUseCase = generateCardUseCase ?? new GeneratePafCardUseCase(this.repo)
  }

  async execute(
    request: LockPafCensusRequest
  ): Promise<Result<LockPafCensusResponse>> {
    const parsed = LockPafSchema.safeParse({ comments: request.comments })
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }
    if (!request.paf_id) return Fail('validation.paf_id_required')
    if (!request.actor_user_id) return Fail('validation.actor_required')

    const detail = await this.repo.findById(request.paf_id)
    if (!detail) return Fail('paf.not_found')

    // ---- Idempotent retry: already locked with an ACTIVE FULL card ----------
    if (detail.census_state === 'LOCKED') {
      const active = await this.repo.getActiveCardByPafId(request.paf_id)
      const activeVersion = (active?.card_data as Record<string, unknown> | undefined)?.version
      if (active && activeVersion === 'FULL') {
        return Ok({
          new_state: 'LOCKED',
          card_no: active.card_no,
          card_id: active.card_id,
          workflow_synced: true,
        })
      }
      return Fail('paf.locked_without_active_card')
    }

    // ---- Fail-closed prerequisites -----------------------------------------
    if (!detail.pan_verified) {
      return Fail('paf.pan_verification_required')
    }

    const unresolvedFlagged = (detail.assets ?? []).some(
      (a) =>
        a.freeze_status === FLAGGED &&
        a.asset_state !== 'REMOVED' &&
        (!a.justification || a.justification.trim() === '')
    )
    if (unresolvedFlagged) {
      return Fail('paf.cannot_lock_with_unresolved_flagged_assets')
    }

    // Domain aggregate guard (VERIFICATION only)
    const family = PafFamily.reconstitute({ ...detail })
    const lockResult = family.lock(request.actor_user_id)
    if (lockResult.isFailure) return Fail(lockResult.error)

    // ---- Atomic commit: card + state + outbox -------------------------------
    const runInTransaction = <T>(fn: (tx?: unknown) => Promise<T>): Promise<T> =>
      this.repo.transaction
        ? this.repo.transaction(fn)
        : fn(undefined)

    let card: { card_no: string; card_id: string }

    try {
      card = await runInTransaction(async (tx) => {
        const cardPayload = {
          paf_id: request.paf_id,
          version: 'FULL' as const,
          actor_user_id: request.actor_user_id,
        }
        const cardResult = tx
          ? await this.generateCardUseCase.execute(cardPayload, tx)
          : await this.generateCardUseCase.execute(cardPayload)
        if (cardResult.isFailure) {
          throw new LockTransactionError(cardResult.error)
        }

        const updateResult = tx
          ? await this.repo.updateCensusState(request.paf_id, 'LOCKED', request.actor_user_id, tx)
          : await this.repo.updateCensusState(request.paf_id, 'LOCKED', request.actor_user_id)
        if (updateResult.isFailure) {
          throw new LockTransactionError(updateResult.error)
        }

        // Same transaction -> the outbox row can never be lost while the census
                // is committed as LOCKED.
                const event = {
                  event_name: 'CENSUS_LOCKED',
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
                }
        if (tx) {
          await EventBus.publish(event, tx as never)
        } else {
          await EventBus.publish(event)
        }

        return {
          card_no: cardResult.value.card_no,
          card_id: cardResult.value.card_id,
        }
      })
    } catch (e: any) {
      if (e instanceof LockTransactionError) return Fail(e.reason)
      return Fail(e?.message ?? 'paf.lock_failed')
    }

    // ---- Workflow spine projection (post-commit, non-blocking for M7) ------
    const wfResult = await pafWorkflowService.lockPaf(
      request.paf_id,
      request.actor_user_id
    )
    if (wfResult.isFailure) {
      console.error(
        '[LockPafCensusUseCase] census locked but workflow projection failed:',
        wfResult.error
      )
    }
    await pafWorkflowService.onPhaseTransitioned(request.paf_id)

    return Ok({
      new_state: 'LOCKED',
      card_no: card.card_no,
      card_id: card.card_id,
      workflow_synced: wfResult.isSuccess,
    })
  }
}
