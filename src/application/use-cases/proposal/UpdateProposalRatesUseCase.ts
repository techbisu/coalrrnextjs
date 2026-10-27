import { IProposalRepository, ProposalDTO } from '@/domain/entities/proposal'
import { Result, Fail, Ok } from '@/core'
import { UpdateProposalRatesSchema, UpdateProposalRatesInput } from '@/shared/schemas/proposal.schema'
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di'
import { MODULE_CODES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { workflowStateService } from '@/core/workflow/services/WorkflowStateService'
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'

export interface UpdateProposalRatesRequest {
  proposalId: string
  rates: UpdateProposalRatesInput
  userId: string
}

export class UpdateProposalRatesUseCase {
  constructor(private readonly proposalRepo: IProposalRepository) {}

  async execute(request: UpdateProposalRatesRequest): Promise<Result<ProposalDTO>> {
    try {
      const parsed = UpdateProposalRatesSchema.safeParse(request.rates)
      if (!parsed.success) {
        return Fail(parsed.error.issues?.[0]?.message || 'validation.invalid_input')
      }

      const existing = await this.proposalRepo.getProposalById(request.proposalId)
      if (!existing) {
        return Fail('Proposal not found')
      }

      const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, existing.acq_mode_id)
      const state = await resolveCurrentState(request.proposalId)
      const isEditable = await workflowStateService.allowsEdit(wfCode, state)

      if (!isEditable) {
        return Fail('Per-acre valuation rates can only be edited during the Drafting or LimitBreached state.')
      }

      const updated = await this.proposalRepo.updateProposalRates(request.proposalId, parsed.data)

      AuditQueue.push({
        event_type: 'UPDATE_PROPOSAL_RATES',
        entity_name: MODULE_CODES.LAND_SCHEDULE,
        entity_id: request.proposalId,
        user_id: request.userId,
        remarks: 'Updated proposal per-acre valuation rates',
      })

      // Dispatch SECTION_COMPLETED for live workspace badges
      const { EventBus } = await import('@/core/notifications/EventBus')
      const { CHECKABLE_ENTITY_TYPES } = await import('@/core/config/module-codes.config')
      const { nowEpoch } = await import('@/shared/utils/epoch')

      await EventBus.publish({
        event_name: 'SECTION_COMPLETED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: request.proposalId,
        user_id: request.userId,
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: request.proposalId,
          section_key: 'RATES',
          is_complete: true,
          completed_at: Number(nowEpoch()),
        },
      }).catch((e) => console.warn('[UpdateProposalRatesUseCase] EventBus.publish warning:', e))

      return Ok(updated)
    } catch (err: any) {
      return Fail(err.message || 'Failed to update proposal rates')
    }
  }
}
