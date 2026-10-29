import { IProposalRepository, ProposalDTO } from '@/domain/entities/proposal'
import { Result, Fail } from '@/core/result/Result'
import { proposalCostSheetSchema, ProposalCostSheetInput } from '@/shared/schemas/proposal-cost-sheet.schema'
import { MODULE_CODES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { workflowStateService } from '@/core/workflow/services/WorkflowStateService'
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'

export class UpdateProposalCostSheetUseCase {
  constructor(private proposalRepository: IProposalRepository) {}

  async execute(proposalId: string, input: ProposalCostSheetInput): Promise<Result<ProposalDTO, Error | string>> {
    try {
      const parsed = proposalCostSheetSchema.safeParse(input)
      if (!parsed.success) {
        return Result.fail(new Error(parsed.error.issues?.[0]?.message || 'Invalid cost sheet input'))
      }

      const existing = await this.proposalRepository.getProposalById(proposalId)
      if (!existing) {
        return Result.fail(new Error(`Proposal '${proposalId}' not found`))
      }

      const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, existing.acq_mode_id)
      const state = await resolveCurrentState(proposalId).catch(() => existing.overall_status)
      const isEditable = await workflowStateService.allowsEdit(wfCode, state)
      if (!isEditable) {
        return Fail('Calculation sheet is locked. Cost calculations can only be edited during the Drafting or LimitBreached state.')
      }

      const updated = await this.proposalRepository.updateProposalCostSheet(proposalId, parsed.data)

      // Dispatch SECTION_COMPLETED for live workspace badges
      const { EventBus } = await import('@/core/notifications/EventBus')
      const { CHECKABLE_ENTITY_TYPES } = await import('@/core/config/module-codes.config')
      const { nowEpoch } = await import('@/shared/utils/epoch')

      await EventBus.publish({
        event_name: 'SECTION_COMPLETED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: proposalId,
        user_id: String((existing as any)?.entry_by || 'system'),
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          section_key: 'CALCULATION_SHEET',
          is_complete: true,
          completed_at: Number(nowEpoch()),
        },
      }).catch((e) => console.warn('[UpdateProposalCostSheetUseCase] EventBus.publish warning:', e))

      return Result.ok(updated)
    } catch (err: any) {
      return Result.fail(new Error(err.message || 'Failed to update proposal cost sheet'))
    }
  }
}
