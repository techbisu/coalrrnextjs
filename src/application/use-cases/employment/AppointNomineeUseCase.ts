import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { db } from '@/lib/db'
import { AppointNomineeSchema, AppointNomineeInput } from '@/shared/schemas/nominee-pool.schema'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'

export interface AppointNomineeResult {
  success: boolean
  job_serial_code: string
}

export class AppointNomineeUseCase implements IUseCase<AppointNomineeInput, AppointNomineeResult> {
  async execute(request: AppointNomineeInput): Promise<Result<AppointNomineeResult>> {
    const parsed = AppointNomineeSchema.safeParse(request)
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const { application_id, actor, post_title, unit_cd, joining_date } = parsed.data

    try {
      // Execute the atomic 8-gate stored procedure
      const rows = await db.$queryRawUnsafe<
        {
          success: boolean
          out_serial_code: string | null
          error_code: string | null
          error_message: string | null
        }[]
      >(
        `SELECT success, out_serial_code, error_code, error_message
         FROM employment.appoint_nominee($1::uuid, $2, $3, $4, $5::date)`,
        application_id,
        actor,
        post_title,
        unit_cd,
        joining_date
      )

      if (!rows || rows.length === 0) {
        return Result.fail('employment.appointment_failed_no_response')
      }

      const result = rows[0]
      if (!result.success) {
        return Result.fail(result.error_message || result.error_code || 'employment.appointment_rejected')
      }

      // Dispatch downstream async job via JobDispatcherService
      await jobDispatcher.dispatch('employmentAppointed', {
        application_id,
        job_serial_code: result.out_serial_code,
        actor,
        post_title,
        unit_cd,
      }).catch((err) => {
        console.error('Failed to dispatch employmentAppointed job:', err)
      })

      return Result.ok({
        success: true,
        job_serial_code: result.out_serial_code || '',
      })
    } catch (e) {
      return Result.fail(e instanceof Error ? e.message : String(e))
    }
  }
}
