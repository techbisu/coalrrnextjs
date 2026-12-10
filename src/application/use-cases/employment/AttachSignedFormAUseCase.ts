/**
 * src/application/use-cases/employment/AttachSignedFormAUseCase.ts
 *
 * Clean Architecture Use Case: Attach / Remove signed Form-A document on a
 * NOMINEE_POOL_CONTRIBUTION (BR-56). Runs inside ITransactionManager with
 * EventBus outbox write in the same transaction.
 *
 * Rules:
 *  - Pool must exist and status is NOT CONSUMED or CANCELLED
 *  - file_record must exist and NOT be tagged GENERATED_FORM_A_DRAFT
 *  - Contribution must belong to pool_id and have status ACTIVE (reject REVOKED/CONSUMED)
 *  - Upsert file_attachment for NOMINEE_POOL_CONTRIBUTION (contribution_id)
 *  - Stop auto-mirroring NOMINEE_POOL on partial multi-owner upload
 *    -> Mirror NOMINEE_POOL file_attachment ONLY when activeContribs.length <= 1
 *       OR 100% of ACTIVE contributions have signed Form-A attached
 *  - On remove: delete/unlink contribution's file_attachment (NEVER write file_id: null)
 *    and clear NOMINEE_POOL mirror if completeness drops below 100%
 *  - Audit via Container.auditService and publish EventBus.publish(..., tx)
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { employmentConfig } from '@/core/config/employment.config'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { randomUUID } from 'crypto'

export interface AttachSignedFormADTO {
  pool_id: string
  contribution_id?: string
  signed_form_a_doc_id: string | null
  actor_id: string
  action?: 'attach' | 'remove'
}

export type AttachSignedFormARequest = AttachSignedFormADTO

export class AttachSignedFormAUseCase implements IUseCase<AttachSignedFormADTO, { success: boolean }, string> {
  private poolRepository: INomineePoolRepository
  private employmentRepo: IEmploymentRepository
  private txManager: ITransactionManager

  constructor(
    poolRepository: INomineePoolRepository,
    employmentRepo: IEmploymentRepository,
    txManager?: ITransactionManager
  ) {
    this.poolRepository = poolRepository
    this.employmentRepo = employmentRepo
    this.txManager = txManager ?? (async () => {
      const { PrismaTransactionManager } = await import('@/infrastructure/persistence/PrismaTransactionManager')
      return new PrismaTransactionManager()
    })() as unknown as ITransactionManager
  }

  async execute(request: AttachSignedFormADTO): Promise<Result<{ success: boolean }, string>> {
    const { pool_id, contribution_id, signed_form_a_doc_id, actor_id, action } = request
    const isRemove = action === 'remove' || signed_form_a_doc_id === null

    if (!pool_id) {
      return Result.fail('pool_id is required')
    }

    try {
      return await this.txManager.runInTransaction(async (tx) => {
        const client = tx as any

        // 1. Verify pool exists and status is NOT CONSUMED or CANCELLED
        const pool = await this.poolRepository.findPoolById(pool_id)
        if (!pool) {
          return Result.fail('POOL_NOT_FOUND')
        }
        if (pool.status === employmentConfig.poolStatuses.CONSUMED || pool.status === employmentConfig.poolStatuses.CANCELLED) {
          return Result.fail(`Cannot attach Form-A to pool in ${pool.status} status`)
        }

        // 2. When attaching: verify file_record exists and is not GENERATED_FORM_A_DRAFT
        if (!isRemove && signed_form_a_doc_id) {
          const fileRecord = await client.file_attachment.findFirst({
            where: { file_id: signed_form_a_doc_id },
            select: { file_id: true, entity_type: true, entity_id: true },
          })
          if (!fileRecord) {
            return Result.fail('FORM_A_FILE_NOT_FOUND: Signed Form-A file record does not exist')
          }
          // Reject GENERATED_FORM_A_DRAFT files (blank generated PDFs)
          const fileIdLower = String(signed_form_a_doc_id).toLowerCase()
          if (fileIdLower.includes('draft') || fileIdLower.includes('generated_form_a')) {
            return Result.fail('FORM_A_DRAFT_REJECTED: GENERATED_FORM_A_DRAFT files cannot be used as signed Form-A')
          }
        }

        // 3. If contribution_id is targeted, verify it belongs to pool_id and is ACTIVE
        if (contribution_id) {
          const contribution = await client.employment_nominee_pool_contribution.findFirst({
            where: { id: contribution_id, pool_id },
            select: { id: true, status: true, pool_id: true },
          })
          if (!contribution) {
            return Result.fail('CONTRIBUTION_NOT_FOUND_OR_WRONG_POOL')
          }
          if (contribution.status === employmentConfig.contributionStatuses.REVOKED) {
            return Result.fail('CONTRIBUTION_REVOKED: Cannot attach Form-A to revoked contribution')
          }
          if (contribution.status === employmentConfig.contributionStatuses.CONSUMED) {
            return Result.fail('CONTRIBUTION_CONSUMED: Cannot attach Form-A to consumed contribution')
          }
        }

        // 4. Attach: Upsert file_attachment for NOMINEE_POOL_CONTRIBUTION
        if (!isRemove && signed_form_a_doc_id && contribution_id) {
          const existing = await client.file_attachment.findFirst({
            where: {
              entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION, 'nominee_pool_contribution', 'NOMINEE_POOL_CONTRIBUTION'] },
              entity_id: contribution_id,
            },
            select: { file_attachment_id: true, file_id: true },
          })

          if (existing) {
            await client.file_attachment.update({
              where: { file_attachment_id: existing.file_attachment_id },
              data: {
                file_id: signed_form_a_doc_id,
                updt_ts: new Date(),
              },
            })
          } else {
            await client.file_attachment.create({
              data: {
                file_attachment_id: randomUUID(),
                file_id: signed_form_a_doc_id,
                entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION,
                entity_id: contribution_id,
                module: MODULE_CODES.EMPLOYMENT_APP,
                attached_by: actor_id,
                updt_ts: new Date(),
              },
            })
          }
        }

        // 5. Remove: delete/unlink contribution's file_attachment (NEVER write file_id: null)
        if (isRemove && contribution_id) {
          await client.file_attachment.deleteMany({
            where: {
              entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION, 'nominee_pool_contribution', 'NOMINEE_POOL_CONTRIBUTION'] },
              entity_id: contribution_id,
            },
          })
        }

        // 6. Mirror NOMINEE_POOL file_attachment ONLY when:
        //    activeContribs.length <= 1 OR 100% of ACTIVE contributions have signed Form-A
        const activeContribs = await client.employment_nominee_pool_contribution.findMany({
          where: {
            pool_id,
            status: employmentConfig.contributionStatuses.ACTIVE,
          },
          select: { id: true },
        })

        const contribAttachments = await client.file_attachment.findMany({
          where: {
            entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION, 'nominee_pool_contribution', 'NOMINEE_POOL_CONTRIBUTION'] },
            entity_id: { in: activeContribs.map((c: any) => c.id) },
          },
          select: { entity_id: true, file_id: true },
        })
        const signedContribIds = new Set(contribAttachments.map((a: any) => a.entity_id))
        const allActiveHaveFormA = activeContribs.length > 0 && activeContribs.every((c: any) => signedContribIds.has(c.id))

        const shouldMirrorPool = activeContribs.length <= 1 || allActiveHaveFormA

        if (shouldMirrorPool && !isRemove && signed_form_a_doc_id) {
          // Upsert NOMINEE_POOL mirror
          const existingPoolMirror = await client.file_attachment.findFirst({
            where: {
              entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'nominee_pool', 'NOMINEE_POOL'] },
              entity_id: pool_id,
            },
            select: { file_attachment_id: true, file_id: true },
          })
          if (existingPoolMirror) {
            await client.file_attachment.update({
              where: { file_attachment_id: existingPoolMirror.file_attachment_id },
              data: { file_id: signed_form_a_doc_id, updt_ts: new Date() },
            })
          } else {
            await client.file_attachment.create({
              data: {
                file_attachment_id: randomUUID(),
                file_id: signed_form_a_doc_id,
                entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
                entity_id: pool_id,
                module: MODULE_CODES.EMPLOYMENT_APP,
                attached_by: actor_id,
                updt_ts: new Date(),
              },
            })
          }
        } else if (!allActiveHaveFormA && activeContribs.length > 1) {
          // Clear NOMINEE_POOL mirror if completeness drops below 100%
          await client.file_attachment.deleteMany({
            where: {
              entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'nominee_pool', 'NOMINEE_POOL'] },
              entity_id: pool_id,
            },
          })
        }

        // 7. Audit via Container.auditService
        try {
          const { Container } = await import('@/infrastructure/di/Container')
          await Container.auditService.logCustomAction({
            activity: isRemove
              ? `Form-A removed from contribution ${contribution_id ?? '(pool-level)'} on pool ${pool_id}`
              : `Form-A attached to contribution ${contribution_id ?? '(pool-level)'} on pool ${pool_id}`,
            userId: actor_id,
          })
        } catch {
          // Non-blocking audit
        }

        // 8. Publish EventBus inside tx
        await EventBus.publish({
          event_name: 'FORM_A_ATTACHED',
          module: 'employment',
          user_id: actor_id,
          entity_id: pool_id,
          data: {
            pool_id,
            contribution_id,
            action: isRemove ? 'remove' : 'attach',
            signed_form_a_doc_id,
            timestamp: nowEpoch(),
          },
        }, tx)

        return Result.ok({ success: true })
      })
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
