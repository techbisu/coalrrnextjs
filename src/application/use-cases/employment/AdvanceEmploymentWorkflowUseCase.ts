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
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { isPrivileged } from '@/core/authorization/privilege'
import { nowEpoch } from '@/shared/utils/epoch'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'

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
    post_title?: string
    unit_cd?: string
    joining_date?: string
    job_serial_code?: string
    [key: string]: any
  }
  processId?: string
}

export class AdvanceEmploymentWorkflowUseCase
  implements IUseCase<AdvanceEmploymentWorkflowRequest, WorkflowActionDTO>
{
  private engine: WorkflowSpineEngine
  private employmentRepository?: IEmploymentRepository

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
    employmentRepository?: IEmploymentRepository
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
    this.employmentRepository = options?.employmentRepository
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

      // 2. Enforce ACTOR_REQUIRED: valid numeric user ID mandatory
      if (
        !user ||
        user.id === null ||
        user.id === undefined ||
        String(user.id).trim() === '' ||
        isNaN(Number(user.id))
      ) {
        return Fail('ACTOR_REQUIRED: Valid numeric user ID is mandatory to advance workflow')
      }
      const actorId = Number(user.id)

      // 3. Gate BR-1 "One Job per PAN" Lifetime Limit
      if (toState === EMPLOYMENT_STATES.UNIT_VERIFICATION || (toState as string) === 'OneJobPerPanCleared') {
        if (meta?.isPanDuplicate === true || meta?.jobConsumed === true) {
          return Fail(
            'DUPLICATE_JOB_REJECTED: Nominee PAN has already consumed lifetime employment appointment across CIL/ECL (BR-1)'
          )
        }
      }

      // 3b. M9 Fix 8: BR-02 XOR — reject THRESHOLD_MET if share already took monetary-in-lieu-of-employment
      if (toState === EMPLOYMENT_STATES.THRESHOLD_MET || (toState as string) === 'THRESHOLD_MET') {
        try {
          const { db } = await import('@/lib/db')
          const app =
            typeof db?.application?.findUnique === 'function'
              ? await db.application.findUnique({
                  where: { application_id: applicationId },
                  select: { nominee_pan_hash: true, proj_cd: true },
                })
              : null
          if (app?.nominee_pan_hash) {
            const exhaustedClaim = await db.form_i_claim.findFirst({
              where: {
                citizen_id_hash: app.nominee_pan_hash,
                opted_monetary_in_lieu_of_employment: true,
              },
              select: { id: true, claimant_name: true },
            })
            if (exhaustedClaim) {
              return Fail(
                `AREA_EXHAUSTED_MONETARY: Nominee ${exhaustedClaim.claimant_name} has already opted for cash-in-lieu-of-employment (BR-02 XOR). THRESHOLD_MET blocked.`
              )
            }
          }
          // DP mode discrimination: no statutory employment entitlement for Direct Purchase
          if (app?.proj_cd && meta?.acq_mode_id != null) {
            const acqMode = Number(meta.acq_mode_id)
            const ACQ_MODE_ID = (await import('@/core/config/module-codes.config')).ACQ_MODE_ID
            if (acqMode === ACQ_MODE_ID.DIRECT_PURCHASE) {
              return Fail(
                'ERR_DP_NO_STATUTORY_EMPLOYMENT: Direct Purchase (Mode 6) has no statutory employment entitlement under R&R policy — M9 employment track not applicable.'
              )
            }
          }
        } catch (_err) {
          // Non-blocking: allow transition if lookup unavailable
        }
      }

      // 4. Gate BR-7: Atomic Job Serial Allocation (no fabricated seq=1 fallback)
      let allocatedSerialCode: string | undefined
      if (toState === EMPLOYMENT_STATES.APPOINTED || (toState as string) === 'JobSerialLocked') {
        const { db } = await import('@/lib/db')
        const enginePrisma = (this.engine as any).prismaClient
        const appClient =
          typeof enginePrisma?.application?.findUnique === 'function' ? enginePrisma : db
        const ledgerClient =
          typeof enginePrisma?.entitlement_ledger?.findFirst === 'function' ? enginePrisma : db

        const existingApp =
          typeof appClient?.application?.findUnique === 'function'
            ? await appClient.application.findUnique({
                where: { application_id: applicationId },
                select: {
                  application_id: true,
                  job_serial_no: true,
                  job_serial_code: true,
                  state: true,
                },
              })
            : null

        const existingLedger =
          typeof ledgerClient?.entitlement_ledger?.findFirst === 'function'
            ? await ledgerClient.entitlement_ledger.findFirst({
                where: {
                  employment_app_id: applicationId,
                  delta_type: 'JOB_CONSUMED',
                },
                select: {
                  entry_id: true,
                  job_serial_no: true,
                  job_serial_code: true,
                },
              })
            : null

        const hasExistingAtomicAllocation = Boolean(
          existingApp?.job_serial_no &&
            Number(existingApp.job_serial_no) > 0 &&
            existingApp?.job_serial_code &&
            existingLedger
        )

        if (hasExistingAtomicAllocation) {
          allocatedSerialCode = String(existingApp.job_serial_code)
        } else if (meta?.post_title && meta?.unit_cd && meta?.joining_date) {
          const actorRoles = user.roles ?? []
          const actorPerms = user.permissions ?? []
          const canAppointRole =
            isPrivileged({ permissions: actorPerms, roles: actorRoles }) ||
            RoleHierarchyResolver.satisfiesAnyRole(actorRoles, ['GM_LRE', 'Admin'], actorPerms)

          if (!canAppointRole) {
            return Fail(
              `UNAUTHORIZED_ROLE: Actor with roles [${actorRoles.join(', ')}] lacks required role in [GM_LRE, Admin]`
            )
          }

          const repo =
            this.employmentRepository ??
            new (
              await import('@/infrastructure/persistence/repositories/PrismaEmploymentRepository')
            ).PrismaEmploymentRepository()

          const appointResult = await repo.appointNominee({
            applicationId,
            actor: String(actorId),
            postTitle: String(meta.post_title),
            unitCd: String(meta.unit_cd),
            joiningDate: String(meta.joining_date),
          })

          if (!appointResult.success || !appointResult.out_serial_code) {
            return Fail(
              `BR07_APPOINTMENT_PROC_FAILED: ${appointResult.error_message || appointResult.error_code || 'Atomic appointment stored procedure failed'}`
            )
          }
          allocatedSerialCode = appointResult.out_serial_code
        } else {
          return Fail(
            'BR07_APPOINTMENT_PROC_REQUIRED: Transition to APPOINTED requires atomic employment.appoint_nominee execution (valid job_serial_no and JOB_CONSUMED ledger proof); fabricated serial numbers are forbidden'
          )
        }
      }

      // 5. Locate or create Process in WorkflowSpineEngine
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

      // 6. Execute transition route via single-writer spine
      const enrichedMeta = {
        ...meta,
        ...(allocatedSerialCode ? { job_serial_code: allocatedSerialCode } : {}),
      }

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta: enrichedMeta,
      })

      if (routeResult.isSuccess) {
        const hasPlugin = Boolean((this.engine as any).plugins?.has?.('EMPLOYMENT_APP'))
        if (!hasPlugin) {
          const { db } = await import('@/lib/db')
          const client = (this.engine as any).prismaClient ?? db
          if (client.application?.update) {
            await client.application.update({
              where: { application_id: applicationId },
              data: {
                state: toState,
                ...(allocatedSerialCode ? { job_serial_code: allocatedSerialCode } : {}),
                updt_ts: nowEpoch(),
                updt_by: String(actorId),
              },
            })
          }
        }

        // Emit NOMINEE_APPOINTED event when transitioning to APPOINTED terminal state
        if (toState === EMPLOYMENT_STATES.APPOINTED) {
          try {
            const eventPayload = {
              event_name: 'NOMINEE_APPOINTED',
              module: 'employment',
              user_id: String(actorId),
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
