import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { AppointNomineeSchema, AppointNomineeInput } from '@/shared/schemas/nominee-pool.schema'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export interface AppointNomineeResult {
  success: boolean
  job_serial_code: string
}

export class AppointNomineeUseCase implements IUseCase<AppointNomineeInput, AppointNomineeResult> {
  constructor(
    private readonly employmentRepository: IEmploymentRepository = new PrismaEmploymentRepository()
  ) {}

  async execute(request: AppointNomineeInput): Promise<Result<AppointNomineeResult>> {
    const parsed = AppointNomineeSchema.safeParse(request)
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const { application_id, actor, post_title, unit_cd, joining_date } = parsed.data

    try {
      // Execute the atomic 8-gate stored procedure via repository
      const result = await this.employmentRepository.appointNominee({
        applicationId: application_id,
        actor,
        postTitle: post_title,
        unitCd: unit_cd,
        joiningDate: joining_date,
      })

      if (!result.success) {
        return Result.fail(result.error_message || result.error_code || 'employment.appointment_rejected')
      }

      // Publish canonical EMPLOYMENT_APPOINTED domain event to outbox
      await EventBus.publish({
        event_name: 'EMPLOYMENT_APPOINTED',
        module: MODULE_CODES.EMPLOYMENT_APP,
        entity_id: application_id,
        user_id: actor,
        data: {
          application_id,
          job_serial_code: result.out_serial_code,
          actor,
          post_title,
          unit_cd,
          joining_date,
          appointed_at: new Date().toISOString(),
        },
      })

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
