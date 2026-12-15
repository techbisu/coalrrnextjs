/**
 * src/application/use-cases/employment/AttachSignedFormAUseCase.ts
 *
 * Clean Architecture Use Case: Attach / Remove signed Form-A document on a
 * NOMINEE_POOL_CONTRIBUTION (BR-56). Runs inside ITransactionManager with
 * EventBus outbox write in the same transaction.
 *
 * Rules:
 *  - Pool must exist and status is NOT CONSUMED or CANCELLED
 *  - Non-REJECTED application must be in POOLING (locked once submitted: SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED, etc.)
 *  - file_record must exist and NOT be tagged GENERATED_FORM_A_DRAFT
 *  - Contribution must belong to pool_id and have status ACTIVE (reject REVOKED/CONSUMED)
 *  - Upsert file_attachment for NOMINEE_POOL_CONTRIBUTION (contribution_id)
 *  - Stop auto-mirroring NOMINEE_POOL on partial multi-owner upload
 *    -> Mirror NOMINEE_POOL file_attachment ONLY when activeContribs.length === 1
 *       OR 100% of ACTIVE contributions have signed Form-A attached
 *  - On remove: delete/unlink contribution's file_attachment (NEVER write file_id: null)
 *    and clear NOMINEE_POOL mirror whenever !allActiveHaveFormA (including <= 1 on remove)
 *  - Touch employment_nominee_pool audit timestamps inside tx and return form_a_uploaded / all_form_a_uploaded in DTO & EventBus
 *  - Audit via Container.auditService and publish EventBus.publish(..., tx)
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { employmentConfig } from '@/core/config/employment.config'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { safeParseTags } from '@/shared/utils/file-tags'
import { randomUUID } from 'crypto'

const NOMINEE_POOL_ENTITY_TYPES = [
  CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
  'nominee_pool',
  'NOMINEE_POOL',
]

const NOMINEE_CONTRIB_ENTITY_TYPES = [
  CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION,
  'nominee_pool_contribution',
  'NOMINEE_POOL_CONTRIBUTION',
]

const UNLOCKED_APP_STATES = new Set<string>([
  employmentConfig.appStates.POOLING,
])

function isGeneratedFormADraft(fileId?: string | null, tags?: unknown): boolean {
  const idUpper = String(fileId ?? '').toUpperCase()
  if (idUpper.includes('GENERATED_FORM_A_DRAFT')) return true
  const parsedTags = safeParseTags(tags)
  if (parsedTags?.some((t) => t.toUpperCase().includes('GENERATED_FORM_A_DRAFT'))) {
    return true
  }
  return String(tags ?? '').toUpperCase().includes('GENERATED_FORM_A_DRAFT')
}

export interface AttachSignedFormADTO {
  pool_id: string
  contribution_id?: string
  signed_form_a_doc_id: string | null
  actor_id: string
  action?: 'attach' | 'remove'
}

export interface AttachSignedFormAResult {
  success: boolean
  pool_id: string
  contribution_id: string | null
  signed_form_a_doc_id: string | null
  form_a_uploaded: boolean
  all_form_a_uploaded: boolean
}

export type AttachSignedFormARequest = AttachSignedFormADTO

export class AttachSignedFormAUseCase implements IUseCase<AttachSignedFormADTO, AttachSignedFormAResult, string> {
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
    this.txManager = txManager ?? new PrismaTransactionManager()
  }

  async execute(request: AttachSignedFormADTO): Promise<Result<AttachSignedFormAResult, string>> {
    const { pool_id, contribution_id, signed_form_a_doc_id, actor_id, action } = request
    const isRemove = action === 'remove' || signed_form_a_doc_id === null

    if (!pool_id) {
      return Result.fail('pool_id is required')
    }

    if (!isRemove && (!signed_form_a_doc_id || !String(signed_form_a_doc_id).trim())) {
      return Result.fail('FORM_A_FILE_REQUIRED: signed_form_a_doc_id is required when attaching Form-A')
    }

    try {
      return await this.txManager.runInTransaction(async (tx) => {
        const client = tx as any

        // 1. Verify pool exists inside tx and status is NOT CONSUMED or CANCELLED
        const pool =
          typeof client.employment_nominee_pool?.findUnique === 'function'
            ? await client.employment_nominee_pool.findUnique({
                where: { pool_id },
                select: { pool_id: true, status: true, proj_cd: true, nominee_pan_hash: true },
              })
            : typeof this.poolRepository?.findPoolById === 'function'
              ? await this.poolRepository.findPoolById(pool_id)
              : null

        if (!pool) {
          return Result.fail('POOL_NOT_FOUND')
        }
        if (
          pool.status === employmentConfig.poolStatuses.CONSUMED ||
          pool.status === employmentConfig.poolStatuses.CANCELLED
        ) {
          return Result.fail(`Cannot attach Form-A to pool in ${pool.status} status`)
        }

        // 2. Check application state lock: Form-A is a pre-submit statutory prerequisite (BR-56);
        //    reject replacement/removal once application is submitted (anything non-REJECTED and non-POOLING)
        if (typeof client.application?.findFirst === 'function') {
          const activeApp = await client.application.findFirst({
            where: {
              pool_id,
              state: { not: employmentConfig.appStates.REJECTED },
            },
            select: { application_id: true, state: true },
          })
          if (
            activeApp &&
            activeApp.state !== employmentConfig.appStates.REJECTED &&
            !UNLOCKED_APP_STATES.has(activeApp.state)
          ) {
            return Result.fail(
              'FORM_A_LOCKED: Signed Form-A cannot be replaced or removed after application submission'
            )
          }
        }

        // 3. When attaching: validate signed_form_a_doc_id against file_record first
        //    (fallback to file_attachment only if file_record delegate is absent)
        if (!isRemove && signed_form_a_doc_id) {
          if (isGeneratedFormADraft(signed_form_a_doc_id, null)) {
            return Result.fail(
              'FORM_A_DRAFT_REJECTED: GENERATED_FORM_A_DRAFT files cannot be used as signed Form-A'
            )
          }

          if (typeof client.file_record?.findUnique === 'function') {
            const fileRecord = await client.file_record.findUnique({
              where: { file_id: signed_form_a_doc_id },
              select: { file_id: true, tags: true, is_active: true },
            })
            if (!fileRecord || fileRecord.is_active === false) {
              return Result.fail('FORM_A_FILE_NOT_FOUND: Signed Form-A file record does not exist')
            }
            if (isGeneratedFormADraft(fileRecord.file_id, fileRecord.tags)) {
              return Result.fail(
                'FORM_A_DRAFT_REJECTED: GENERATED_FORM_A_DRAFT files cannot be used as signed Form-A'
              )
            }
          } else if (typeof client.file_attachment?.findFirst === 'function') {
            const fileAttachment = await client.file_attachment.findFirst({
              where: { file_id: signed_form_a_doc_id },
              select: { file_id: true, file_record: { select: { tags: true } } },
            })
            if (!fileAttachment) {
              return Result.fail('FORM_A_FILE_NOT_FOUND: Signed Form-A file record does not exist')
            }
            if (isGeneratedFormADraft(fileAttachment.file_id, fileAttachment.file_record?.tags)) {
              return Result.fail(
                'FORM_A_DRAFT_REJECTED: GENERATED_FORM_A_DRAFT files cannot be used as signed Form-A'
              )
            }
          } else {
            return Result.fail('FORM_A_FILE_NOT_FOUND: File repository unavailable')
          }
        }

        // 4. If contribution_id is targeted, verify it belongs to pool_id and is ACTIVE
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

        // 5. Resolve ACTIVE contributions inside tx
        const rawActiveContribs =
          typeof client.employment_nominee_pool_contribution?.findMany === 'function'
            ? await client.employment_nominee_pool_contribution.findMany({
                where: {
                  pool_id,
                  status: employmentConfig.contributionStatuses.ACTIVE,
                },
                select: { id: true, status: true },
              })
            : []
        const activeContribs = (Array.isArray(rawActiveContribs) ? rawActiveContribs : []).filter(
          (c: any) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
        )

        const targetContributionId =
          contribution_id || (activeContribs.length === 1 ? activeContribs[0].id : undefined)

        if (!isRemove && !targetContributionId) {
          if (activeContribs.length === 0) {
            return Result.fail('NO_ACTIVE_CONTRIBUTIONS: Nominee pool has no active contributions')
          }
          if (activeContribs.length > 1) {
            return Result.fail(
              'CONTRIBUTION_ID_REQUIRED: contribution_id is required for multi-landowner pools'
            )
          }
        }

        // 6. Attach: Upsert file_attachment for NOMINEE_POOL_CONTRIBUTION
        if (!isRemove && signed_form_a_doc_id && targetContributionId) {
          const existing = await client.file_attachment.findFirst({
            where: {
              entity_type: { in: NOMINEE_CONTRIB_ENTITY_TYPES },
              entity_id: targetContributionId,
            },
            select: { file_attachment_id: true, file_id: true },
          })

          if (existing) {
            await client.file_attachment.update({
              where: { file_attachment_id: existing.file_attachment_id },
              data: {
                file_id: signed_form_a_doc_id,
                updt_by: actor_id,
                updt_ts: new Date(),
              },
            })
          } else {
            await client.file_attachment.create({
              data: {
                file_attachment_id: randomUUID(),
                file_id: signed_form_a_doc_id,
                entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION,
                entity_id: targetContributionId,
                module: MODULE_CODES.EMPLOYMENT_APP,
                attached_by: actor_id,
                entry_by: actor_id,
                updt_by: actor_id,
                entry_ts: new Date(),
                updt_ts: new Date(),
              },
            })
          }
        }

        // 7. Remove: delete/unlink contribution's file_attachment (NEVER write file_id: null)
        if (isRemove && typeof client.file_attachment?.deleteMany === 'function') {
          if (targetContributionId) {
            await client.file_attachment.deleteMany({
              where: {
                entity_type: { in: NOMINEE_CONTRIB_ENTITY_TYPES },
                entity_id: targetContributionId,
              },
            })
          } else if (activeContribs.length > 0) {
            await client.file_attachment.deleteMany({
              where: {
                entity_type: { in: NOMINEE_CONTRIB_ENTITY_TYPES },
                entity_id: { in: activeContribs.map((c: any) => c.id) },
              },
            })
          }
        }

        // 8. Recompute active contribution completeness inside tx
        const activeContribIds = activeContribs.map((c: any) => c.id).filter(Boolean)
        const contribAttachments =
          activeContribIds.length > 0 && typeof client.file_attachment?.findMany === 'function'
            ? await client.file_attachment.findMany({
                where: {
                  entity_type: { in: NOMINEE_CONTRIB_ENTITY_TYPES },
                  entity_id: { in: activeContribIds },
                },
                select: { entity_id: true, file_id: true, file_record: { select: { tags: true } } },
              })
            : []

        const validContribAttachments = (Array.isArray(contribAttachments) ? contribAttachments : []).filter(
          (a: any) => a?.file_id && !isGeneratedFormADraft(a.file_id, a.file_record?.tags)
        )
        const signedContribIds = new Set(validContribAttachments.map((a: any) => a.entity_id))
        const allActiveHaveFormA =
          activeContribIds.length > 0 && activeContribIds.every((id: string) => signedContribIds.has(id))

        // 9. Mirror NOMINEE_POOL file_attachment ONLY when:
        //    activeContribs.length === 1 || allActiveHaveFormA (on attach);
        //    otherwise (including <= 1 on remove!) delete any stale NOMINEE_POOL mirror attachment.
        const shouldMirrorPool =
          !isRemove &&
          Boolean(signed_form_a_doc_id) &&
          (activeContribs.length === 1 || allActiveHaveFormA)

        if (shouldMirrorPool) {
          const existingPoolMirror = await client.file_attachment.findFirst({
            where: {
              entity_type: { in: NOMINEE_POOL_ENTITY_TYPES },
              entity_id: pool_id,
            },
            select: { file_attachment_id: true, file_id: true },
          })
          if (existingPoolMirror) {
            await client.file_attachment.update({
              where: { file_attachment_id: existingPoolMirror.file_attachment_id },
              data: { file_id: signed_form_a_doc_id, updt_by: actor_id, updt_ts: new Date() },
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
                entry_by: actor_id,
                updt_by: actor_id,
                entry_ts: new Date(),
                updt_ts: new Date(),
              },
            })
          }
        } else if (!allActiveHaveFormA && typeof client.file_attachment?.deleteMany === 'function') {
          await client.file_attachment.deleteMany({
            where: {
              entity_type: { in: NOMINEE_POOL_ENTITY_TYPES },
              entity_id: pool_id,
            },
          })
        }

        // 10. Touch employment_nominee_pool audit fields inside the same tx
        //     (Note: schema.prisma does not define form_a_uploaded on employment_nominee_pool)
        if (typeof client.employment_nominee_pool?.update === 'function') {
          await client.employment_nominee_pool.update({
            where: { pool_id },
            data: {
              updt_by: actor_id,
              updt_ts: nowEpoch(),
            },
          })
        }

        // 11. Audit via Container.auditService
        try {
          const { Container } = await import('@/infrastructure/di/Container')
          await Container.auditService.logCustomAction({
            activity: isRemove
              ? `Form-A removed from contribution ${targetContributionId ?? '(pool-level)'} on pool ${pool_id}`
              : `Form-A attached to contribution ${targetContributionId ?? '(pool-level)'} on pool ${pool_id}`,
            userId: actor_id,
          })
        } catch {
          // Non-blocking audit
        }

        // 12. Publish EventBus inside tx
        await EventBus.publish({
          event_name: 'FORM_A_ATTACHED',
          module: 'employment',
          user_id: actor_id,
          entity_id: pool_id,
          data: {
            pool_id,
            contribution_id: targetContributionId ?? null,
            action: isRemove ? 'remove' : 'attach',
            signed_form_a_doc_id: isRemove ? null : signed_form_a_doc_id,
            form_a_uploaded: allActiveHaveFormA,
            all_form_a_uploaded: allActiveHaveFormA,
            timestamp: nowEpoch(),
          },
        }, tx)

        return Result.ok({
          success: true,
          pool_id,
          contribution_id: targetContributionId ?? null,
          signed_form_a_doc_id: isRemove ? null : signed_form_a_doc_id,
          form_a_uploaded: allActiveHaveFormA,
          all_form_a_uploaded: allActiveHaveFormA,
        })
      })
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
