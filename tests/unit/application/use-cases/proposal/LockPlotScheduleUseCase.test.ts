import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LockPlotScheduleUseCase } from '@/application/use-cases/proposal/LockPlotScheduleUseCase'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'

describe('LockPlotScheduleUseCase', () => {
  let useCase: LockPlotScheduleUseCase
  let mockRepo: Partial<IProposalRepository>

  beforeEach(() => {
    mockRepo = {
      getProposalLockInfo: vi.fn(),
      lockPlotSchedule: vi.fn(),
    }
    useCase = new LockPlotScheduleUseCase(mockRepo as IProposalRepository)
  })

  it('fails if proposal is not found', async () => {
    vi.mocked(mockRepo.getProposalLockInfo!).mockResolvedValue(null)

    const result = await useCase.execute({ proposalId: 'prop-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toEqual({ code: 'NOT_FOUND', message: 'Proposal not found' })
  })

  it('fails if proposal is not in drafting status', async () => {
    vi.mocked(mockRepo.getProposalLockInfo!).mockResolvedValue({
      proposal_id: 'prop-1',
      overall_status: 'Submitted',
      plots_locked: false,
      plot_count: 5,
    })

    const result = await useCase.execute({ proposalId: 'prop-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toEqual({
      code: 'NOT_DRAFTING',
      message: 'Plot schedule can only be locked during the Drafting stage',
    })
  })

  it('fails if plots are already locked', async () => {
    vi.mocked(mockRepo.getProposalLockInfo!).mockResolvedValue({
      proposal_id: 'prop-1',
      overall_status: 'Drafting',
      plots_locked: true,
      plot_count: 5,
    })

    const result = await useCase.execute({ proposalId: 'prop-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toEqual({ code: 'ALREADY_LOCKED', message: 'Plot schedule is already locked' })
  })

  it('fails if proposal has zero plots', async () => {
    vi.mocked(mockRepo.getProposalLockInfo!).mockResolvedValue({
      proposal_id: 'prop-1',
      overall_status: 'Drafting',
      plots_locked: false,
      plot_count: 0,
    })

    const result = await useCase.execute({ proposalId: 'prop-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toEqual({
      code: 'NO_PLOTS',
      message: 'At least one plot must be added before locking the schedule',
    })
  })

  it('locks plot schedule successfully when valid', async () => {
    vi.mocked(mockRepo.getProposalLockInfo!).mockResolvedValue({
      proposal_id: 'prop-1',
      overall_status: 'Drafting',
      plots_locked: false,
      plot_count: 3,
    })
    vi.mocked(mockRepo.lockPlotSchedule!).mockResolvedValue(undefined)

    const result = await useCase.execute({ proposalId: 'prop-1' })
    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual({ plots_locked: true })
    expect(mockRepo.lockPlotSchedule).toHaveBeenCalledWith('prop-1')
  })

  it('allows locking during Preparation or mode-specific preparation phases', async () => {
    vi.mocked(mockRepo.getProposalLockInfo!).mockResolvedValue({
      proposal_id: 'prop-2',
      overall_status: 'DP_PREPARATION',
      plots_locked: false,
      plot_count: 4,
    })
    vi.mocked(mockRepo.lockPlotSchedule!).mockResolvedValue(undefined)

    const result = await useCase.execute({ proposalId: 'prop-2' })
    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual({ plots_locked: true })
    expect(mockRepo.lockPlotSchedule).toHaveBeenCalledWith('prop-2')
  })
})
