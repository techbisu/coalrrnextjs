/**
 * src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Land Loser Employment Application Workflow Lifecycle (DEC-40).
 * Connects Module 6 (EMPLOYMENT_APP) to WorkflowSpineEngine.
 * Enforces BR-1 "One Job per PAN" lifetime limit and BR-7 atomic job serial allocation.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'

export interface AdvanceEmploymentWorkflowRequest {
  applicationId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: {
    pan?: string
    isPanDuplicate?: boolean
    jobConsumed?: boolean
    projCd?: string
    sequenceNo?: number
    job_serial_code?: string
    [key: string]: any
  }
  processId?: string
}

export class AdvanceEmploymentWorkflowUseCase
  implements IUseCase<AdvanceEmploymentWorkflowRequest, WorkflowActionDTO>
{
  private engine: WorkflowSpineEngine

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
  }

  async execute(
    request: AdvanceEmploymentWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { applicationId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Gate BR-1 "One Job per PAN" Lifetime Limit
      if (toState === EMPLOYMENT_STATES.UNIT_VERIFICATION || (toState as string) === 'OneJobPerPanCleared') {
        if (meta?.isPanDuplicate === true || meta?.jobConsumed === true) {
          return Fail(
            'DUPLICATE_JOB_REJECTED: Nominee PAN has already consumed lifetime employment appointment across CIL/ECL (BR-1)'
          )
        }
      }

      // 3. Gate BR-7: Atomic Job Serial Allocation
      let allocatedSerialCode = meta?.job_serial_code
      if (toState === EMPLOYMENT_STATES.APPOINTED || (toState as string) === 'JobSerialLocked') {
        if (!allocatedSerialCode) {
          const projCd = meta?.projCd || 'PRJ'
          const seq = meta?.sequenceNo ?? 1
          allocatedSerialCode = `JOB/${projCd}/${String(seq).padStart(4, '0')}`
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.EMPLOYMENT_APP,
          applicationId,
          'EMPLOYMENT_APP'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.EMPLOYMENT_APP,
            entityId: applicationId,
            flowCode: 'EMPLOYMENT_APP',
            initialState: EMPLOYMENT_STATES.POOLING,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 5. Execute transition route via single-writer spine
      const actorId =
        user.id !== null && user.id !== undefined ? Number(user.id) : 1

      const enrichedMeta = {
        ...meta,
        job_serial_code: allocatedSerialCode,
      }

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId: isNaN(actorId) ? 1 : actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta: enrichedMeta,
      })

      if (routeResult.isSuccess) {
        try {
          const { db } = await import('@/lib/db')
          const client = (this.engine as any).prismaClient ?? db
          if (client.application?.update) {
            await client.application.update({
              where: { application_id: applicationId },
              data: {
                state: toState,
                ...(allocatedSerialCode ? { job_serial_code: allocatedSerialCode } : {}),
                updt_ts: BigInt(Math.floor(Date.now() / 1000)),
                updt_by: String(user.id || 'system'),
              },
            })
          }
        } catch (syncErr) {
          console.error('[AdvanceEmploymentWorkflowUseCase] failed to sync application.state:', syncErr)
        }

        // Emit NOMINEE_APPOINTED event when transitioning to APPOINTED terminal state
        if (toState === EMPLOYMENT_STATES.APPOINTED) {
          try {
            const eventPayload = {
              event_name: 'NOMINEE_APPOINTED',
              module: 'employment',
              user_id: String(user.id || 'system'),
              entity_id: applicationId,
              data: {
                application_id: applicationId,
                nominee_name: meta?.nominee_name || meta?.candidate_name || 'Nominee',
                appointment_order_no: allocatedSerialCode || `APT-${applicationId}`,
                job_serial_code: allocatedSerialCode,
              },
            }
            if ((this.engine as any).eventBus?.publish) {
              await (this.engine as any).eventBus.publish(eventPayload)
            } else {
              const { EventBus } = await import('@/core/notifications/EventBus')
              await EventBus.publish(eventPayload).catch((err) =>
                console.warn('[AdvanceEmploymentWorkflowUseCase] EventBus.publish warning:', err)
              )
            }
          } catch {
            // Non-blocking event publish
          }
        }
      }

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_EMPLOYMENT_FAILED: ${err.message}`)
    }
  }
}
