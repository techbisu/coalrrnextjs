import { IProposalRepository, ProposalDTO } from '@/domain/entities/proposal'
import { Result, Fail, Ok } from '@/core'
import { UpdateProposalRatesSchema, UpdateProposalRatesInput } from '@/shared/schemas/proposal.schema'
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di'
import { MODULE_CODES, isDraftingState } from '@/core/config/module-codes.config'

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

      const isLimitBreached = existing.overall_status === 'LimitBreached' || existing.current_stage_cd === 'LimitBreached' || (existing as any).is_limit_breached === true
      const isDrafting = isDraftingState(existing.overall_status) || isDraftingState(existing.current_stage_cd) || isLimitBreached

      if (!isDrafting) {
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

      return Ok(updated)
    } catch (err: any) {
      return Fail(err.message || 'Failed to update proposal rates')
    }
  }
}
