import { IProposalRepository, ProposalDTO, ProposalCostSheetData } from '@/domain/entities/proposal'
import { Result, Fail } from '@/core/result/Result'
import { proposalCostSheetSchema, ProposalCostSheetInput } from '@/shared/schemas/proposal-cost-sheet.schema'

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

      const isLimitBreached = existing.overall_status === 'LimitBreached' || existing.current_stage_cd === 'LimitBreached' || (existing as any).is_limit_breached === true
      const isDrafting = ['Drafting', 'DRAFT', 'DRAFTING'].includes(existing.overall_status) || ['Drafting', 'DRAFT', 'DRAFTING'].includes(existing.current_stage_cd) || isLimitBreached
      if (!isDrafting) {
        return Fail('Calculation sheet is locked. Cost calculations can only be edited during the Drafting or LimitBreached state.')
      }

      const updated = await this.proposalRepository.updateProposalCostSheet(proposalId, parsed.data)
      return Result.ok(updated)
    } catch (err: any) {
      return Result.fail(new Error(err.message || 'Failed to update proposal cost sheet'))
    }
  }
}
