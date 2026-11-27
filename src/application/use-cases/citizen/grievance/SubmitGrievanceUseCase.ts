import { randomUUID } from 'crypto'
import { Result } from '@/core/result/Result'
import {
  IGrievanceRepository,
  GrievanceEntity,
} from '@/modules/citizen/interfaces/IGrievanceRepository'
import { SubmitGrievanceInput } from '@/shared/schemas/citizen-grievance.schema'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'

export interface SubmitGrievanceContext {
  citizenId: string
  citizenName: string
}

export class SubmitGrievanceUseCase {
  constructor(private grievanceRepo: IGrievanceRepository) {}

  async execute(
    input: SubmitGrievanceInput,
    context: SubmitGrievanceContext
  ): Promise<Result<GrievanceEntity, string>> {
    try {
      if (!context.citizenId) {
        return Result.fail('Citizen identity required to submit grievance')
      }

      const grievanceCode = await this.grievanceRepo.allocateCode()
      const slaDueAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

      const relatedType = input.grounds
      const relatedId = input.form_i_claim_plot_id || input.claim_id || null

      const grievance = await this.grievanceRepo.create({
        id: randomUUID(),
        grievance_code: grievanceCode,
        publication_id: input.publication_id,
        claim_id: input.claim_id,
        form_i_claim_plot_id: input.form_i_claim_plot_id,
        complainant_citizen_id: context.citizenId,
        complainant_name: context.citizenName || 'Citizen Claimant',
        description: input.description,
        sla_due_at: slaDueAt,
        capa_status: 'OPEN',
        entry_by: context.citizenId,
        related_type: relatedType,
        related_id: relatedId,
      })

      await EventBus.publish({
        event_name: 'GRIEVANCE_SUBMITTED',
        module: 'FORM_I_CLAIM',
        entity_id: grievance.id,
        user_id: context.citizenId,
        data: {
          grievance_code: grievance.grievance_code,
          claim_id: input.claim_id,
          grounds: input.grounds,
          tier: input.tier,
        },
      })

      await Audit.logCustomAction({
        activity: `GRIEVANCE_FILED: Citizen ${context.citizenName} filed grievance ${grievance.grievance_code} under ${input.grounds}`,
        userId: context.citizenId,
      })

      return Result.ok(grievance)
    } catch (err: any) {
      return Result.fail(err.message || 'Failed to submit grievance')
    }
  }
}
