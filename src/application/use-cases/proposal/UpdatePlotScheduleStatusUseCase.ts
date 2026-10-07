import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'

export interface UpdatePlotScheduleStatusInput {
  proposalId: string
  plotIdentifier: string
  acq_status: string
  total_poss_area?: number | string
  to_be_acquired_area?: number | string
  remarks?: string
  landTypeAdjustments?: Array<{ land_type_name: string; area_to_acquire: number }>
}

export interface UpdatePlotScheduleStatusError {
  code: 'PROPOSAL_NOT_FOUND' | 'PLOT_SCHEDULE_LOCKED' | 'INVALID_ACQ_STATUS' | 'PLOT_NOT_FOUND' | 'SERVER_ERROR'
  message: string
}

const VALID_ACQ_STATUSES = ['PROPOSED', 'PURCHASED', 'PARTIALLY_PURCHASED', 'DROPPED']

export class UpdatePlotScheduleStatusUseCase
  implements IUseCase<UpdatePlotScheduleStatusInput, { updated: any }, UpdatePlotScheduleStatusError>
{
  constructor(
    private readonly proposalRepo: IProposalRepository,
    private readonly plotRepo: IPlotRepository
  ) {}

  async execute(
    input: UpdatePlotScheduleStatusInput
  ): Promise<Result<{ updated: any }, UpdatePlotScheduleStatusError>> {
    const {
      proposalId,
      plotIdentifier,
      acq_status,
      total_poss_area,
      to_be_acquired_area,
      remarks,
      landTypeAdjustments,
    } = input

    if (!acq_status || !VALID_ACQ_STATUSES.includes(acq_status)) {
      return Result.fail({
        code: 'INVALID_ACQ_STATUS',
        message: 'Invalid acq_status',
      })
    }

    const check = await this.proposalRepo.checkPlotModificationAllowed(proposalId)
    if (!check.allowed) {
      if (check.reason === 'NOT_FOUND') {
        return Result.fail({
          code: 'PROPOSAL_NOT_FOUND',
          message: `Proposal '${proposalId}' not found`,
        })
      }
      return Result.fail({
        code: 'PLOT_SCHEDULE_LOCKED',
        message: 'Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.',
      })
    }

    const plot = await this.plotRepo.findPlotForProposal(proposalId, plotIdentifier)
    if (!plot) {
      const rawPlotNo = decodeURIComponent(plotIdentifier).trim()
      return Result.fail({
        code: 'PLOT_NOT_FOUND',
        message: `Plot '${rawPlotNo}' not found`,
      })
    }

    const dataToUpdate: any = { acq_status }
    if (total_poss_area !== undefined) dataToUpdate.total_poss_area = Number(total_poss_area)
    if (remarks !== undefined) dataToUpdate.remarks = remarks

    const updated = await this.plotRepo.updatePlotScheduleStatus({
      scheduleId: plot.schedule_id,
      dataToUpdate,
      landTypeAdjustments,
      to_be_acquired_area: to_be_acquired_area !== undefined ? Number(to_be_acquired_area) : undefined,
      total_ror_area: plot.total_ror_area ? Number(plot.total_ror_area) : undefined,
    })

    return Result.ok({
      updated: {
        ...updated,
        schedule_id: updated.schedule_id ? updated.schedule_id.toString() : null,
      },
    })
  }
}
