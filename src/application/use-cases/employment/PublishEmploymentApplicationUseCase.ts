/**
 * src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts
 *
 * Clean Architecture Use Case: 21-Day Statutory Website Publication & Workflow Freeze Trigger (M10 Phase 3).
 *
 * Invariants:
 *  - Application must exist and be currently in HQ_SCREENING state (or idempotent if already WEBSITE_PUBLICATION with active freeze).
 *  - Calculates statutory 21-day publication notice window (default: 21 days via employmentConfig).
 *  - Delegates to WorkflowSpineEngine.route(..., tx) so `handleEmploymentTransition` creates/reuses
 *    the active `disbursement.workflow_freeze`, updates `publication_expires_ts` + `publication_data`,
 *    and emits `EMPLOYMENT_NOTICE_PUBLISHED` inside ONE transaction (zero nested tx locks).
 *  - Ensures `FORM_XIV` PDF is generated via `docx-engine` (`ensureFormXivGeneratedForApplication`)
 *    after commit so `FormXIVResolver` reads committed publication metadata and returns `form_xiv_pdf_file_id`.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { AdvanceEmploymentWorkflowUseCase } from './AdvanceEmploymentWorkflowUseCase'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { nowEpoch } from '@/shared/utils/epoch'
import type { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import {
  WorkflowFreezeService,
  workflowFreezeService,
} from '@/core/workflow/services/WorkflowFreezeService'
import { ensureFormXivGeneratedForApplication } from '@/modules/employment/workflow'

export interface PublishEmploymentApplicationRequest {
  applicationId: string
  actorId: string
  user: AuthUserSubject
  windowDays?: number
  justification?: string
}

export interface PublishEmploymentApplicationResponse {
  success: boolean
  applicationId: string
  freeze_id: string
  window_ends_at: number
  start_ts?: number
  window_days?: number
  form_xiv_pdf_file_id?: string | null
  form_xiv_instance_id?: string | null
}

export type EnsureFormXivGeneratedFn = (
  applicationId: string,
  pubContext?: Record<string, unknown>
) => Promise<string | { pdfFileId?: string | null; instanceId?: string | null } | null>

export interface PublishEmploymentApplicationDependencies {
  advanceWorkflowUseCase?: AdvanceEmploymentWorkflowUseCase
  spine?: WorkflowSpineEngine
  freezeService?: WorkflowFreezeService
  ensureFormXivGenerated?: EnsureFormXivGeneratedFn
  txManager?: ITransactionManager
}

interface TxPublishPayload {
  response: PublishEmploymentApplicationResponse
  pubContext: Record<string, unknown>
}

export class PublishEmploymentApplicationUseCase
  implements IUseCase<PublishEmploymentApplicationRequest, PublishEmploymentApplicationResponse, string>
{
  private advanceWorkflowUseCase?: AdvanceEmploymentWorkflowUseCase
  private spine?: WorkflowSpineEngine
  private freezeService: WorkflowFreezeService
  private ensureFormXivGenerated?: EnsureFormXivGeneratedFn
  private txManager: ITransactionManager

  constructor(options?: PublishEmploymentApplicationDependencies) {
    this.advanceWorkflowUseCase = options?.advanceWorkflowUseCase
    this.spine = options?.spine
    this.freezeService = options?.freezeService ?? workflowFreezeService
    this.ensureFormXivGenerated = options?.ensureFormXivGenerated
    this.txManager = options?.txManager ?? new PrismaTransactionManager()
  }

  async execute(
    request: PublishEmploymentApplicationRequest
  ): Promise<Result<PublishEmploymentApplicationResponse, string>> {
    try {
      const { applicationId, actorId, user, windowDays: requestedDays, justification } = request

      if (!applicationId) {
        return Result.fail('APPLICATION_ID_REQUIRED: applicationId must be provided')
      }

      const txResult = await this.txManager.runInTransaction<Result<TxPublishPayload, string>>(
        async (tx) => {
          const client = tx as any

          // 1. Validate application exists
          let app = await client.application.findUnique({
            where: { application_id: applicationId },
          })
          if (!app) {
            app = await client.application.findUnique({
              where: { application_code: applicationId },
            })
          }
          if (!app) {
            return Result.fail(
              `EMPLOYMENT_APPLICATION_NOT_FOUND: Application '${applicationId}' does not exist`
            )
          }

          const currentPubData =
            app.publication_data && typeof app.publication_data === 'object'
              ? (app.publication_data as Record<string, unknown>)
              : {}

          // 2a. Idempotency: if already WEBSITE_PUBLICATION with an active freeze, return existing state
          if (app.state === EMPLOYMENT_STATES.WEBSITE_PUBLICATION) {
            const existingFreeze = await this.freezeService.getFreezeStatus(
              CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
              app.application_id,
              {
                windowDays: requestedDays ?? employmentConfig.publicationWindowDays,
                expiresAtTsOverride: app.publication_expires_ts
                  ? Number(app.publication_expires_ts)
                  : null,
                tx,
              }
            )
            if (existingFreeze.isFrozen && existingFreeze.freezeId) {
              const startTsNum = Number(
                currentPubData.start_ts ?? existingFreeze.createdAtTs ?? nowEpoch()
              )
              const windowDaysVal = Number(
                currentPubData.window_days ??
                  requestedDays ??
                  employmentConfig.publicationWindowDays
              )
              const endTsNum = Number(
                app.publication_expires_ts ??
                  existingFreeze.expiresAtTs ??
                  startTsNum + windowDaysVal * 86400
              )
              return Result.ok({
                response: {
                  success: true,
                  applicationId: app.application_id,
                  freeze_id: existingFreeze.freezeId,
                  window_ends_at: endTsNum,
                  start_ts: startTsNum,
                  window_days: windowDaysVal,
                  form_xiv_pdf_file_id:
                    typeof currentPubData.form_xiv_pdf_file_id === 'string'
                      ? currentPubData.form_xiv_pdf_file_id
                      : null,
                  form_xiv_instance_id:
                    typeof currentPubData.form_xiv_instance_id === 'string'
                      ? currentPubData.form_xiv_instance_id
                      : null,
                },
                pubContext: {
                  publication_data: currentPubData,
                  publication_expires_ts: endTsNum,
                  actorId,
                },
              })
            }
          }

          // 2b. Validate application is currently in HQ_SCREENING state
          if (app.state !== EMPLOYMENT_STATES.HQ_SCREENING && app.state !== 'HQ_SCREENING') {
            return Result.fail(
              `INVALID_STATE: Application must be in HQ_SCREENING state to publish website notice (current state: ${app.state})`
            )
          }

          // 3. Calculate 21-day statutory window
          const windowDays = requestedDays ?? employmentConfig.publicationWindowDays ?? 21
          const startTs = nowEpoch()
          const endTs = startTs + BigInt(windowDays * 86400)

          const justificationText =
            justification && justification.trim().length >= 20
              ? justification.trim()
              : 'Statutory 21-day public notice window for employment nomination (HQ Screening cleared)'

          // 4a. Unified Spine path (single transaction — handleEmploymentTransition owns freeze + application update + event)
          if (this.spine) {
            let processId: string | undefined
            if (typeof client.process?.findFirst === 'function') {
              const procRow = await client.process.findFirst({
                where: {
                  entity_id: app.application_id,
                  flow_code: 'EMPLOYMENT_APP',
                },
                select: { id: true },
              })
              processId = procRow?.id
            }
            if (!processId) {
              const existingProc = await this.spine.getProcessByEntity(
                MODULE_CODES.EMPLOYMENT_APP,
                app.application_id,
                'EMPLOYMENT_APP'
              )
              if (existingProc.isSuccess) {
                processId = existingProc.value.id
              } else {
                const createdProc = await this.spine.createProcess(
                  {
                    entityType: MODULE_CODES.EMPLOYMENT_APP,
                    entityId: app.application_id,
                    flowCode: 'EMPLOYMENT_APP',
                    initialState: app.state,
                  },
                  tx
                )
                if (createdProc.isFailure) {
                  return Result.fail(createdProc.error)
                }
                processId = createdProc.value.id
              }
            }

            const routeResult = await this.spine.route(
              {
                processId,
                action: 'PUBLISH_NOTICE',
                toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
                actorId: Number(user?.id ?? actorId),
                actorRoles: user?.roles ?? [],
                actorPermissions: user?.permissions ?? [],
                justification: justificationText,
                meta: {
                  window_days: windowDays,
                  start_ts: Number(startTs),
                  end_ts: Number(endTs),
                  checklistComplete: true,
                  skipFormXivInTransition: true,
                },
              },
              tx
            )

            if (routeResult.isFailure) {
              return Result.fail(routeResult.error)
            }

            let freezeId = String(routeResult.value.meta?.freeze_id || '')
            if (!freezeId) {
              const status = await this.freezeService.getFreezeStatus(
                CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
                app.application_id,
                { windowDays, expiresAtTsOverride: Number(endTs), tx }
              )
              freezeId = status.freezeId || ''
            }

            const pubData = {
              ...currentPubData,
              freeze_id: freezeId,
              freeze_type: employmentConfig.freezeType,
              window_days: windowDays,
              start_ts: Number(startTs),
              end_ts: Number(endTs),
              published_by: actorId,
              notice_type: '21_DAY_STATUTORY_WEBSITE_NOTICE',
              published_at: new Date(Number(startTs) * 1000).toISOString(),
            }

            return Result.ok({
              response: {
                success: true,
                applicationId: app.application_id,
                freeze_id: freezeId,
                window_ends_at: Number(endTs),
                start_ts: Number(startTs),
                window_days: windowDays,
                form_xiv_pdf_file_id:
                  typeof routeResult.value.meta?.form_xiv_pdf_file_id === 'string'
                    ? routeResult.value.meta.form_xiv_pdf_file_id
                    : null,
                form_xiv_instance_id:
                  typeof routeResult.value.meta?.form_xiv_instance_id === 'string'
                    ? routeResult.value.meta.form_xiv_instance_id
                    : null,
              },
              pubContext: {
                publication_data: pubData,
                publication_expires_ts: Number(endTs),
                actorId,
              },
            })
          }

          // 4b. Legacy AdvanceEmploymentWorkflowUseCase path (preserved for isolated unit tests)
          const freeze = await this.freezeService.createOrGetActiveFreeze({
            entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entityId: app.application_id,
            freezeType: employmentConfig.freezeType,
            reason: '21-Day Statutory Website Publication Notice',
            createdTs: startTs,
            tx,
          })

          await client.application.update({
            where: { application_id: app.application_id },
            data: {
              publication_expires_ts: endTs,
              publication_data: {
                ...currentPubData,
                freeze_id: freeze.freeze_id,
                freeze_type: employmentConfig.freezeType,
                window_days: windowDays,
                start_ts: startTs,
                end_ts: endTs,
                published_by: actorId,
                notice_type: '21_DAY_STATUTORY_WEBSITE_NOTICE',
                published_at: new Date(Number(startTs) * 1000).toISOString(),
              },
            },
          })

          const advUseCase =
            this.advanceWorkflowUseCase ?? new AdvanceEmploymentWorkflowUseCase({})
          const advanceResult = await advUseCase.execute({
            applicationId: app.application_id,
            action: 'PUBLISH_NOTICE',
            toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
            user,
            justification: justificationText,
            meta: {
              freeze_id: freeze.freeze_id,
              window_days: windowDays,
              start_ts: startTs,
              end_ts: endTs,
              checklistComplete: true,
              skipPublishEvent: true,
              skipFormXivInTransition: true,
            },
          })

          if (advanceResult.isFailure) {
            return Result.fail(advanceResult.error)
          }

          await EventBus.publish(
            {
              event_name: employmentConfig.eventTypes.PUBLISHED,
              module: MODULE_CODES.EMPLOYMENT_APP,
              entity_id: app.application_id,
              user_id: actorId,
              data: {
                application_id: app.application_id,
                freeze_id: freeze.freeze_id,
                window_days: windowDays,
                start_ts: startTs,
                end_ts: endTs,
                published_by: actorId,
                notice_type: '21_DAY_STATUTORY_WEBSITE_NOTICE',
              },
            },
            tx
          )

          return Result.ok({
            response: {
              success: true,
              applicationId: app.application_id,
              freeze_id: freeze.freeze_id,
              window_ends_at: Number(endTs),
              start_ts: Number(startTs),
              window_days: windowDays,
            },
            pubContext: {
              publication_data: {
                ...currentPubData,
                freeze_id: freeze.freeze_id,
                freeze_type: employmentConfig.freezeType,
                window_days: windowDays,
                start_ts: Number(startTs),
                end_ts: Number(endTs),
                published_by: actorId,
                notice_type: '21_DAY_STATUTORY_WEBSITE_NOTICE',
                published_at: new Date(Number(startTs) * 1000).toISOString(),
              },
              publication_expires_ts: Number(endTs),
              actorId,
            },
          })
        }
      )

      if (txResult.isFailure) {
        return Result.fail(txResult.error)
      }

      const { response, pubContext } = txResult.value

      // 5. Post-commit Form-XIV generation via docx-engine (sees committed publication_data)
      if (!response.form_xiv_pdf_file_id) {
        if (this.ensureFormXivGenerated) {
          const genOutcome = await this.ensureFormXivGenerated(
            response.applicationId,
            pubContext
          )
          if (typeof genOutcome === 'string') {
            response.form_xiv_pdf_file_id = genOutcome
          } else if (genOutcome && typeof genOutcome === 'object') {
            response.form_xiv_pdf_file_id = genOutcome.pdfFileId ?? null
            response.form_xiv_instance_id = genOutcome.instanceId ?? null
          }
        } else {
          const genOutcome = await ensureFormXivGeneratedForApplication(
            response.applicationId,
            pubContext as any
          )
          if (genOutcome) {
            response.form_xiv_pdf_file_id = genOutcome.pdfFileId
            response.form_xiv_instance_id = genOutcome.instanceId
          }
        }
      }

      return Result.ok(response)
    } catch (err: any) {
      return Result.fail(`PUBLISH_EMPLOYMENT_FAILED: ${err.message}`)
    }
  }
}
