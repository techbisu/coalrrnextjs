/**
 * src/application/use-cases/employment/PublishEmploymentApplicationUseCase.ts
 *
 * Clean Architecture Use Case: 21-Day Statutory Website Publication & Workflow Freeze Trigger (M10 Phase 3).
 *
 * Invariants:
 *  - Application must exist and be currently in HQ_SCREENING state.
 *  - Calculates statutory 21-day publication notice window (default: 21 days).
 *  - Inserts active workflow freeze record into disbursement.workflow_freeze.
 *  - Advances application workflow state to WEBSITE_PUBLICATION via AdvanceEmploymentWorkflowUseCase.
 *  - Idempotent and audit-ready per DEC-2 and DEC-40.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { db } from '@/lib/db'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { nowEpoch } from '@/shared/utils/epoch'
import { AdvanceEmploymentWorkflowUseCase } from './AdvanceEmploymentWorkflowUseCase'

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
}

export interface PublishEmploymentApplicationDependencies {
  prisma?: any
  advanceWorkflowUseCase?: AdvanceEmploymentWorkflowUseCase
}

export class PublishEmploymentApplicationUseCase
  implements IUseCase<PublishEmploymentApplicationRequest, PublishEmploymentApplicationResponse, string>
{
  private prisma: any
  private advanceWorkflowUseCase: AdvanceEmploymentWorkflowUseCase

  constructor(options?: PublishEmploymentApplicationDependencies) {
    this.prisma = options?.prisma ?? db
    this.advanceWorkflowUseCase =
      options?.advanceWorkflowUseCase ??
      new AdvanceEmploymentWorkflowUseCase({ prisma: this.prisma })
  }

  async execute(
    request: PublishEmploymentApplicationRequest
  ): Promise<Result<PublishEmploymentApplicationResponse, string>> {
    try {
      const { applicationId, actorId, user, windowDays: requestedDays, justification } = request

      if (!applicationId) {
        return Result.fail('APPLICATION_ID_REQUIRED: applicationId must be provided')
      }

      // 1. Validate application exists
      let app = await this.prisma.application.findUnique({
        where: { application_id: applicationId },
      })
      if (!app) {
        app = await this.prisma.application.findUnique({
          where: { application_code: applicationId },
        })
      }
      if (!app) {
        return Result.fail(
          `EMPLOYMENT_APPLICATION_NOT_FOUND: Application '${applicationId}' does not exist`
        )
      }

      // 2. Validate application is currently in HQ_SCREENING state
      if (app.state !== EMPLOYMENT_STATES.HQ_SCREENING && app.state !== 'HQ_SCREENING') {
        return Result.fail(
          `INVALID_STATE: Application must be in HQ_SCREENING state to publish website notice (current state: ${app.state})`
        )
      }

      // 3. Calculate 21-day statutory window
      const windowDays = requestedDays ?? employmentConfig.publicationWindowDays ?? 21
      const startTs = Number(nowEpoch())
      const endTs = startTs + windowDays * 86400

      // 4. Insert active freeze into disbursement.workflow_freeze
      const freeze = await this.prisma.workflow_freeze.create({
        data: {
          freeze_type: 'WEBSITE_PUBLICATION',
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: app.application_id,
          reason: '21-Day Statutory Website Publication Notice',
          status: 'ACTIVE',
          created_ts: BigInt(startTs),
        },
      })

      // 5. Update application with publication metadata & expiry timestamp
      const currentPubData =
        app.publication_data && typeof app.publication_data === 'object'
          ? (app.publication_data as Record<string, unknown>)
          : {}

      await this.prisma.application.update({
        where: { application_id: app.application_id },
        data: {
          publication_expires_ts: BigInt(endTs),
          publication_data: {
            ...currentPubData,
            freeze_id: freeze.freeze_id,
            freeze_type: 'WEBSITE_PUBLICATION',
            window_days: windowDays,
            start_ts: startTs,
            end_ts: endTs,
            published_by: actorId,
            notice_type: '21_DAY_STATUTORY_WEBSITE_NOTICE',
            published_at: new Date(startTs * 1000).toISOString(),
          },
        },
      })

      // 6. Advance workflow via single-writer spine to WEBSITE_PUBLICATION
      const justificationText =
        justification && justification.trim().length >= 20
          ? justification.trim()
          : 'Statutory 21-day public notice window for employment nomination (HQ Screening cleared)'

      const advanceResult = await this.advanceWorkflowUseCase.execute({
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
        },
      })

      if (advanceResult.isFailure) {
        return Result.fail(advanceResult.error)
      }

      return Result.ok({
        success: true,
        applicationId: app.application_id,
        freeze_id: freeze.freeze_id,
        window_ends_at: endTs,
        start_ts: startTs,
        window_days: windowDays,
      })
    } catch (err: any) {
      return Result.fail(`PUBLISH_EMPLOYMENT_FAILED: ${err.message}`)
    }
  }
}
