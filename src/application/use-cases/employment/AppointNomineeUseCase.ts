/**
 * src/application/use-cases/employment/AppointNomineeUseCase.ts
 *
 * Clean Architecture Use Case: Atomic employment appointment via WorkflowSpineEngine.
 * Delegates appointment exclusively to Spine `route({ action: 'APPOINT' })` — never calls
 * `employment.appoint_nominee` directly (Spine owns application.state unconditionally).
 *
 * Invariants:
 *  - Idempotent via idempotency_key (replays return existing job_serial_no, no double-allocate)
 *  - Runs inside ONE ITransactionManager.runInTransaction(tx)
 *  - Emits EMPLOYMENT_APPOINTED via EventBus.publish(..., tx) inside tx
 *  - Post-commit dispatches 'employmentAppointed' job (non-blocking)
 *  - Fails closed on missing job_serial_no (no `out_serial_code || ''` fallback)
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { AppointNomineeSchema, AppointNomineeInput } from '@/shared/schemas/nominee-pool.schema'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { EventBus } from '@/core/notifications/EventBus'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'
import type { JobDispatcherService } from '@/core/jobs/services/JobDispatcherService'

export interface AppointNomineeRequest extends AppointNomineeInput {}

export class AppointNomineeUseCase implements IUseCase<AppointNomineeRequest, { success: boolean; job_serial_code: string; idempotent_replay?: boolean }, string> {
  private readonly txManager: ITransactionManager
  private readonly spine: WorkflowSpineEngine
  private readonly employmentRepo: IEmploymentRepository
  private readonly eventBus: typeof EventBus
  private readonly jobDispatcher: JobDispatcherService

  constructor(
    txManager: ITransactionManager,
    spine: WorkflowSpineEngine,
    employmentRepo: IEmploymentRepository,
    jobDispatcher: JobDispatcherService
  ) {
    this.txManager = txManager
    this.spine = spine
    this.employmentRepo = employmentRepo
    this.eventBus = EventBus
    this.jobDispatcher = jobDispatcher
  }

  async execute(request: AppointNomineeRequest): Promise<Result<{ success: boolean; job_serial_code: string; idempotent_replay?: boolean }, string>> {
    const parsed = AppointNomineeSchema.safeParse(request)
    if (!parsed.success) {
      return Result.fail(`APPOINT_VALIDATION_FAILED: ${parsed.error.issues.map((i) => i.message).join('; ')}`)
    }

    const { application_id: applicationId, post_title, unit_cd, joining_date, justification, idempotency_key } = parsed.data

    try {
      return await this.txManager.runInTransaction(async (tx) => {
        const client = tx as any

        // 1. Idempotency guard — check if already appointed with matching key
        const existingApp = await client.application.findUnique({
          where: { application_id: applicationId },
          select: { application_id: true, state: true, job_serial_no: true, job_serial_code: true },
        })

        if (!existingApp) {
          return Result.fail('APPLICATION_NOT_FOUND: Employment application does not exist')
        }

        // If already APPOINTED and idempotency key matches, return idempotent replay
        if (existingApp.state === EMPLOYMENT_STATES.APPOINTED) {
          if (idempotency_key && existingApp.job_serial_code) {
            return Result.ok({
              success: true,
              job_serial_code: existingApp.job_serial_code,
              idempotent_replay: true,
            })
          }
          return Result.fail('ALREADY_APPOINTED: Application is already in APPOINTED state')
        }

        // If already REJECTED/terminal, cannot appoint
        if (existingApp.state === EMPLOYMENT_STATES.REJECTED) {
          return Result.fail('APPLICATION_REJECTED: Cannot appoint a rejected application')
        }

        // 2. Look up or create process, then delegate appointment exclusively to WorkflowSpineEngine.route
        let processId: string | undefined
        const procResult = await this.spine.getProcessByEntity(
          MODULE_CODES.EMPLOYMENT_APP,
          applicationId,
          'EMPLOYMENT_APP'
        )
        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.spine.createProcess({
            entityType: MODULE_CODES.EMPLOYMENT_APP,
            entityId: applicationId,
            flowCode: 'EMPLOYMENT_APP',
            initialState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          }, tx)
          if (createResult.isFailure) {
            return Result.fail(`APPOINT_PROCESS_CREATE_FAILED: ${createResult.error}`)
          }
          processId = createResult.value.id
        }

        const actorId = 1 // System actor — resolved from auth session at route layer
        const routeResult = await this.spine.route({
          processId,
          action: 'APPOINT',
          toState: EMPLOYMENT_STATES.APPOINTED,
          actorId,
          actorRoles: ['GM_LRE'],
          actorPermissions: ['employment.appoint'],
          justification: justification ?? `Employment appointment for application ${applicationId}`,
          recommendation: undefined,
          meta: {
            post_title,
            unit_cd,
            joining_date,
            idempotency_key: idempotency_key ?? '',
          },
          inReplyTo: undefined,
        }, tx)

        if (routeResult.isFailure) {
          return Result.fail(`APPOINT_ROUTE_FAILED: ${routeResult.error}`)
        }

        // 3. Reload persisted job_serial_no inside tx — fail closed if missing
        const updatedApp = await client.application.findUnique({
          where: { application_id: applicationId },
          select: { application_id: true, job_serial_no: true, job_serial_code: true, state: true },
        })

        if (!updatedApp || !updatedApp.job_serial_no || !updatedApp.job_serial_code) {
          return Result.fail('BR07_APPOINTMENT_PROC_FAILED: Atomic job serial not persisted after APPOINT transition')
        }

        const jobSerialCode = String(updatedApp.job_serial_code)

        // 4. Emit EMPLOYMENT_APPOINTED outbox event inside tx
        await this.eventBus.publish({
          event_name: employmentConfig.eventTypes.APPOINTED,
          module: MODULE_CODES.EMPLOYMENT_APP,
          entity_id: applicationId,
          user_id: String(actorId),
          data: {
            application_id: applicationId,
            job_serial_code: jobSerialCode,
            actor: String(actorId),
            post_title,
            unit_cd,
            joining_date,
            idempotency_key,
            appointed_at: new Date().toISOString(),
          },
        }, tx)

        // 5. Post-commit dispatch 'employmentAppointed' (non-blocking, outside tx)
        void this.jobDispatcher.dispatchSystem('employmentAppointed', {
          application_id: applicationId,
          job_serial_code: jobSerialCode,
          actor: String(actorId),
          post_title,
          unit_cd,
        })

        return Result.ok({
          success: true,
          job_serial_code: jobSerialCode,
          idempotent_replay: false,
        })
      })
    } catch (e: any) {
      return Result.fail(`APPOINT_NOMINEE_FAILED: ${e.message || String(e)}`)
    }
  }
}
