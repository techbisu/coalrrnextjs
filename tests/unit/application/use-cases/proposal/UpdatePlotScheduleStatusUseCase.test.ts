import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UpdatePlotScheduleStatusUseCase } from '@/application/use-cases/proposal/UpdatePlotScheduleStatusUseCase'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository'

describe('UpdatePlotScheduleStatusUseCase', () => {
  let useCase: UpdatePlotScheduleStatusUseCase
  let mockProposalRepo: Partial<IProposalRepository>
  let mockPlotRepo: Partial<IPlotRepository>

  beforeEach(() => {
    mockProposalRepo = {
      checkPlotModificationAllowed: vi.fn(),
    }
    mockPlotRepo = {
      findPlotForProposal: vi.fn(),
      updatePlotScheduleStatus: vi.fn(),
    }
    useCase = new UpdatePlotScheduleStatusUseCase(
      mockProposalRepo as IProposalRepository,
      mockPlotRepo as IPlotRepository
    )
  })

  it('fails if proposal check reports not found', async () => {
    vi.mocked(mockProposalRepo.checkPlotModificationAllowed!).mockResolvedValue({
      allowed: false,
      reason: 'NOT_FOUND',
    })

    const result = await useCase.execute({
      proposalId: 'prop-1',
      plotIdentifier: 'plot-1',
      acq_status: 'PURCHASED',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error?.code).toBe('PROPOSAL_NOT_FOUND')
  })

  it('fails if proposal check reports locked', async () => {
    vi.mocked(mockProposalRepo.checkPlotModificationAllowed!).mockResolvedValue({
      allowed: false,
      reason: 'LOCKED',
    })

    const result = await useCase.execute({
      proposalId: 'prop-1',
      plotIdentifier: 'plot-1',
      acq_status: 'PURCHASED',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error?.code).toBe('PLOT_SCHEDULE_LOCKED')
  })

  it('fails if acq_status is invalid', async () => {
    vi.mocked(mockProposalRepo.checkPlotModificationAllowed!).mockResolvedValue({
      allowed: true,
    })

    const result = await useCase.execute({
      proposalId: 'prop-1',
      plotIdentifier: 'plot-1',
      acq_status: 'INVALID_STATUS',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error?.code).toBe('INVALID_ACQ_STATUS')
  })

  it('fails if plot is not found', async () => {
    vi.mocked(mockProposalRepo.checkPlotModificationAllowed!).mockResolvedValue({
      allowed: true,
    })
    vi.mocked(mockPlotRepo.findPlotForProposal!).mockResolvedValue(null)

    const result = await useCase.execute({
      proposalId: 'prop-1',
      plotIdentifier: 'plot-1',
      acq_status: 'PURCHASED',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error?.code).toBe('PLOT_NOT_FOUND')
  })

  it('updates plot schedule successfully when valid', async () => {
    vi.mocked(mockProposalRepo.checkPlotModificationAllowed!).mockResolvedValue({
      allowed: true,
    })
    vi.mocked(mockPlotRepo.findPlotForProposal!).mockResolvedValue({
      plot_id: 'plot-1',
      plot_no: '101',
    } as any)
    vi.mocked(mockPlotRepo.updatePlotScheduleStatus!).mockResolvedValue({
      proposal_plot_id: 'pp-1',
      plot_id: 'plot-1',
      acq_status: 'PURCHASED',
    } as any)

    const result = await useCase.execute({
      proposalId: 'prop-1',
      plotIdentifier: '101',
      acq_status: 'PURCHASED',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.updated).toEqual({
      proposal_plot_id: 'pp-1',
      plot_id: 'plot-1',
      schedule_id: null,
      acq_status: 'PURCHASED',
    })
  })
})
