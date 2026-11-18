import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'
import { isDraftingState } from '@/core/config/module-codes.config'

export interface LockPlotScheduleRequest {
  proposalId: string
}

export interface LockPlotScheduleError {
  code: 'NOT_FOUND' | 'NOT_DRAFTING' | 'ALREADY_LOCKED' | 'NO_PLOTS' | 'ANNEXURE_B_NOT_EXHAUSTED'
  message: string
}

/**
 * Phase 2 Mutability Purge (M73/DEC-4): Plot locking is governed strictly by workflow state transitions.
 * Advancing the proposal past Drafting locks the plot schedule canonically.
 */
export class LockPlotScheduleUseCase implements IUseCase<LockPlotScheduleRequest, { plots_locked: boolean }, LockPlotScheduleError> {
  constructor(private readonly proposalRepo: IProposalRepository) {}

  async execute(request: LockPlotScheduleRequest): Promise<Result<{ plots_locked: boolean }, LockPlotScheduleError>> {
    const { proposalId } = request
    const proposal = await this.proposalRepo.getProposalLockInfo(proposalId)
    if (!proposal) {
      return Result.fail({ code: 'NOT_FOUND', message: 'Proposal not found' })
    }

    const isDrafting = isDraftingState(proposal.overall_status)

    if (!isDrafting) {
      return Result.fail({
        code: 'NOT_DRAFTING',
        message: 'Plot schedule can only be locked during the Drafting stage',
      })
    }

    if (proposal.plots_locked) {
      return Result.fail({
        code: 'ALREADY_LOCKED',
        message: 'Plot schedule is already locked',
      })
    }

    if (proposal.plot_count === 0) {
      return Result.fail({
        code: 'NO_PLOTS',
        message: 'At least one plot must be added before locking the schedule',
      })
    }

    // Check Annexure B exhaustion - all Annexure B plots must be resolved before locking
    const annexureB = await this.proposalRepo.checkAnnexureBExhausted(proposalId)
    if (!annexureB.exhausted) {
      return Result.fail({
        code: 'ANNEXURE_B_NOT_EXHAUSTED',
        message: `Cannot lock plot schedule: ${annexureB.remainingBPlots} Annexure B plot(s) remaining. All Annexure B plots must be resolved (moved to A or C) before locking.`,
      })
    }

    await this.proposalRepo.lockPlotSchedule(proposalId)
    return Result.ok({ plots_locked: true })
  }
}
