/**
 * src/application/use-cases/employment/RevokeContributionUseCase.ts
 *
 * Revoke a nominee pool contribution inside ITransactionManager.
 * Blocks revocation on CONSUMED/CANCELLED pool, APPOINTED/APPLICATION_SUBMITTED application.
 * Cleans orphaned Form-A attachments and aligns recalculatePoolProgress with M114.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { RevokeContributionSchema } from '@/shared/schemas/nominee-pool.schema'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { employmentConfig } from '@/core/config/employment.config'
import { nowEpoch } from '@/shared/utils/epoch'

export interface RevokeContributionDTO {
  contribution_id: string
  reason: string
  actor_id?: string
  pool_id?: string
}

export type RevokeContributionRequest = RevokeContributionDTO

export class RevokeContributionUseCase implements IUseCase<RevokeContributionDTO, { success: boolean }, string> {
  constructor(
    private readonly poolRepository: INomineePoolRepository,
    private readonly txManager: ITransactionManager
  ) {}

  async execute(request: RevokeContributionDTO): Promise<Result<{ success: boolean }, string>> {
    const parsed = RevokeContributionSchema.safeParse(request)
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0].message)
    }
    const data = parsed.data

    try {
      return await this.txManager.runInTransaction(async (tx) => {
        const client = tx as any

        // Load contribution
        const contribution = await client.employment_nominee_pool_contribution.findUnique({
          where: { id: data.contribution_id },
          select: { id: true, pool_id: true, status: true },
        })
        if (!contribution) {
          return Result.fail('CONTRIBUTION_NOT_FOUND')
        }

        // Validate optional pool_id match
        if (data.pool_id && contribution.pool_id !== data.pool_id) {
          return Result.fail('CONTRIBUTION_POOL_MISMATCH: Contribution does not belong to specified pool')
        }

        // Load pool
        const pool = await client.employment_nominee_pool.findUnique({
          where: { pool_id: contribution.pool_id },
          select: { pool_id: true, status: true },
        })
        if (!pool) {
          return Result.fail('POOL_NOT_FOUND')
        }

        // Block revocation on CONSUMED or CANCELLED pool
        if (pool.status === employmentConfig.poolStatuses.CONSUMED || pool.status === employmentConfig.poolStatuses.CANCELLED) {
          return Result.fail(`Cannot revoke contribution on pool in ${pool.status} status`)
        }

        // Block revocation if contribution is CONSUMED
        if (contribution.status === employmentConfig.contributionStatuses.CONSUMED) {
          return Result.fail('Cannot revoke a consumed contribution')
        }

        // Block revocation if an active non-terminal application exists
        const existingApp = await client.application.findFirst({
          where: { pool_id: contribution.pool_id },
          select: { application_id: true, state: true },
        })
        if (existingApp && (existingApp.state === 'APPOINTED' || existingApp.state === 'APPLICATION_SUBMITTED')) {
          return Result.fail(`Cannot revoke contribution: application in ${existingApp.state} state (defense-in-depth)`)
        }

        // Delete/unlink revoked contribution's Form-A file_attachment
        await client.file_attachment.deleteMany({
          where: {
            entity_type: { in: ['nominee_pool_contribution', 'NOMINEE_POOL_CONTRIBUTION'] },
            entity_id: data.contribution_id,
          },
        })

        // Revoke the contribution
        await client.employment_nominee_pool_contribution.update({
          where: { id: data.contribution_id },
          data: {
            status: employmentConfig.contributionStatuses.REVOKED,
            revoked_reason: data.reason,
            revoked_at: nowEpoch(),
            updt_by: data.actor_id || 'system',
            updt_ts: nowEpoch(),
          },
        })

        // Align recalculatePoolProgress with M114 fn_update_pool_progress()
        // Preserving APPLICATION_SUBMITTED, CONSUMED, CANCELLED; downgrading THRESHOLD_MET->FORMING if below minPoolAcreage
        const remainingContributions = await client.employment_nominee_pool_contribution.findMany({
          where: {
            pool_id: contribution.pool_id,
            status: employmentConfig.contributionStatuses.ACTIVE,
          },
          select: { id: true, share_acres: true },
        })
        const newTotal = remainingContributions.reduce(
          (acc: number, c: any) => acc + Number(c.share_acres || 0),
          0
        )
        const newThresholdMet = newTotal >= employmentConfig.minPoolAcreage
        const newStatus = pool.status === employmentConfig.poolStatuses.APPLICATION_SUBMITTED
          ? employmentConfig.poolStatuses.APPLICATION_SUBMITTED
          : newTotal < employmentConfig.minPoolAcreage
            ? employmentConfig.poolStatuses.FORMING
            : employmentConfig.poolStatuses.THRESHOLD_MET

        await client.employment_nominee_pool.update({
          where: { pool_id: contribution.pool_id },
          data: {
            pooled_acreage: newTotal.toString(),
            threshold_met: newThresholdMet,
            apply_button_unlocked: newThresholdMet,
            status: newStatus,
            updt_by: data.actor_id || 'system',
            updt_ts: nowEpoch(),
          },
        })

        // Publish outbox event inside tx
        await EventBus.publish({
          event_name: 'CONTRIBUTION_REVOKED',
          module: 'employment',
          user_id: String(data.actor_id || 'system'),
          entity_id: contribution.pool_id,
          data: {
            contribution_id: data.contribution_id,
            pool_id: contribution.pool_id,
            reason: data.reason,
            actor_id: data.actor_id || 'system',
            new_status: newStatus,
          },
        }, tx)

        return Result.ok({ success: true })
      })
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
