import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CreateProposalUseCase, CreateProposalRequest } from '@/application/use-cases/proposal/CreateProposalUseCase'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'
import { IProjectRepository } from '@/domain/entities/project'

// Mock external services to maintain unit test isolation
const { mockLandAcqWorkflowService } = vi.hoisted(() => {
  const mockInstance = {
    initProposalWorkflow: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false }),
    onPlotAdded: vi.fn().mockResolvedValue(undefined),
    onCostCalcSubmitted: vi.fn().mockResolvedValue(undefined),
    onAdjacentMinesSelected: vi.fn().mockResolvedValue(undefined),
    onMilestoneRecorded: vi.fn().mockResolvedValue(undefined),
    onChecklistSatisfied: vi.fn().mockResolvedValue(undefined),
  }
  return { mockLandAcqWorkflowService: mockInstance }
})

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  LandAcqWorkflowService: vi.fn().mockImplementation(() => mockLandAcqWorkflowService),
  landAcqWorkflowService: mockLandAcqWorkflowService,
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/infrastructure/di/modules/core.di', () => ({
  auditQueue: {
    push: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    mine: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}))

describe('Contract C1: Project Baseline Lock Gate (CreateProposalUseCase)', () => {
  let useCase: CreateProposalUseCase
  let mockProposalRepo: Partial<IProposalRepository>
  let mockProjectRepo: Partial<IProjectRepository>

  const validRequest: CreateProposalRequest = {
    project_id: 'PRJ-BANKOLA-01',
    acq_mode_id: 1, // CBA Act
    proposal_title: 'Bankola Phase 1 Land Acquisition',
    area_office: 'AREA-01',
    colliery_code: 'COL-01',
    user_id: '1001',
    user_name: 'Surveyor Officer',
    user_role: 'surveyor',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockProposalRepo = {
      save: vi.fn().mockResolvedValue(undefined),
    }
    mockProjectRepo = {
      findById: vi.fn(),
    }
    useCase = new CreateProposalUseCase(
      mockProposalRepo as IProposalRepository,
      mockProjectRepo as IProjectRepository
    )
  })

  it('NEGATIVE: rejects proposal creation with "Project" if project does not exist', async () => {
    vi.mocked(mockProjectRepo.findById!).mockResolvedValue(null)

    const result = await useCase.execute(validRequest)

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Project')
    expect(mockProposalRepo.save).not.toHaveBeenCalled()
  })

  it('NEGATIVE: rejects proposal creation fail-closed if project is UNLOCKED (status = 0)', async () => {
    const unlockedProjectMock = {
      id: 'PRJ-BANKOLA-01',
      projNm: 'Bankola Project',
      status: 0,
      isLocked: vi.fn().mockReturnValue(false),
      mineCds: ['COL-01'],
    }
    vi.mocked(mockProjectRepo.findById!).mockResolvedValue(unlockedProjectMock as any)

    const result = await useCase.execute(validRequest)

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Project must be locked')
    expect(unlockedProjectMock.isLocked).toHaveBeenCalled()
    expect(mockProposalRepo.save).not.toHaveBeenCalled()
  })

  it('POSITIVE: creates proposal successfully when project is LOCKED (status = 1)', async () => {
    const lockedProjectMock = {
      id: 'PRJ-BANKOLA-01',
      projNm: 'Bankola Project',
      status: 1,
      isLocked: vi.fn().mockReturnValue(true),
      mineCds: ['COL-01'],
    }
    vi.mocked(mockProjectRepo.findById!).mockResolvedValue(lockedProjectMock as any)

    const result = await useCase.execute(validRequest)

    expect(result.isSuccess).toBe(true)
    expect(lockedProjectMock.isLocked).toHaveBeenCalled()
    expect(mockProposalRepo.save).toHaveBeenCalled()
    expect(result.value?.proposal_title).toBe('Bankola Phase 1 Land Acquisition')
  })
})
