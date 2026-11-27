import { Result } from '@/core/result/Result'
import {
  IGrievanceRepository,
  GrievanceEntity,
} from '@/modules/citizen/interfaces/IGrievanceRepository'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'

export class WithdrawGrievanceUseCase {
  constructor(private grievanceRepo: IGrievanceRepository) {}

  async execute(
    grievanceId: string,
    citizenId: string,
    reason?: string
  ): Promise<Result<GrievanceEntity, string>> {
    try {
      const grievance = await this.grievanceRepo.findById(grievanceId)
      if (!grievance) {
        return Result.fail('Grievance not found')
      }

      if (
        grievance.complainant_citizen_id !== citizenId &&
        grievance.entry_by !== citizenId
      ) {
        return Result.fail('Unauthorized to withdraw this grievance')
      }

      if (grievance.capa_status !== 'OPEN' && grievance.capa_status !== 'UNDER_REVIEW') {
        return Result.fail(`Cannot withdraw grievance in '${grievance.capa_status}' status`)
      }

      const updated = await this.grievanceRepo.updateStatus(grievanceId, 'WITHDRAWN', {
        resolution_type: 'REJECTION',
        resolution_note: reason ? `Withdrawn by citizen: ${reason}` : 'Withdrawn by citizen',
        resolved_at: new Date(),
        resolved_by: citizenId,
        updt_by: citizenId,
      })

      await EventBus.publish({
        event_name: 'GRIEVANCE_WITHDRAWN',
        module: 'FORM_I_CLAIM',
        entity_id: grievance.id,
        user_id: citizenId,
        data: {
          grievance_code: grievance.grievance_code,
          reason,
        },
      })

      await Audit.logCustomAction({
        activity: `GRIEVANCE_WITHDRAWN: Citizen withdrew grievance ${grievance.grievance_code}`,
        userId: citizenId,
      })

      return Result.ok(updated)
    } catch (err: any) {
      return Result.fail(err.message || 'Failed to withdraw grievance')
    }
  }
}
