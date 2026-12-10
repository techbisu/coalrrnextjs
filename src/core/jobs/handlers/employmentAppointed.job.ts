/**
 * src/core/jobs/handlers/employmentAppointed.job.ts
 *
 * Post-appointment background job handler (DEC-63 / background-jobs.md).
 * Dispatched after `AppointNomineeUseCase` commits an APPOINTED transition
 * inside `WorkflowSpineEngine.route(...)`. Runs idempotently — safe to
 * re-execute on retry since all downstream side effects are idempotent
 * (audit log write, outbox event emission).
 *
 * Returns `Result<T, E>` per background-jobs.md contract.
 */

import { Result, Ok, Fail } from '@/core/result/Result'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'

export interface EmploymentAppointedJobPayload {
  application_id: string
  job_serial_code: string
  actor: string
  post_title: string
  unit_cd: string
}

export const employmentAppointedJob = async (
  payload: EmploymentAppointedJobPayload
): Promise<Result<void, string>> => {
  const { application_id, job_serial_code, actor, post_title, unit_cd } = payload

  if (!application_id || !job_serial_code) {
    return Fail('EMPLOYMENT_APPOINTED_JOB: Missing application_id or job_serial_code')
  }

  try {
    // 1. Write post-appointment audit event to outbox (idempotent — outbox dedups by event identity)
    await EventBus.publish({
      event_name: employmentConfig.eventTypes.APPOINTED,
      module: MODULE_CODES.EMPLOYMENT_APP,
      entity_id: application_id,
      user_id: actor,
      data: {
        application_id,
        job_serial_code,
        actor,
        post_title,
        unit_cd,
        source: 'employmentAppointedJob',
      },
    })

    // 2. Log appointment completion for observability
    console.log(
      `[employmentAppointedJob] Appointment committed for application ${application_id} ` +
        `(serial: ${job_serial_code}, actor: ${actor}, post: ${post_title}, unit: ${unit_cd})`
    )

    return Ok(undefined)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[employmentAppointedJob] Failed for application ${application_id}:`, message)
    return Fail(`EMPLOYMENT_APPOINTED_JOB_FAILED: ${message}`)
  }
}
