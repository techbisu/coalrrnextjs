import { describe, it, expect, vi, beforeEach } from 'vitest'
import { domainEventRegistry } from '@/core/jobs/handlers/processDomainEvent.job'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    acq_proposal: {
      findMany: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

const mockProject = {
  id: 'proj-1',
  isLocked: vi.fn().mockReturnValue(true),
}

const mockProposal = {
  id: 'prop-1',
  scheduleCode: { value: 'CBA/2026/01' },
  approveBoardDeviation: vi.fn().mockReturnValue({ isSuccess: true, isFailure: false }),
}

const mockProjectRepository = {
  findById: vi.fn().mockResolvedValue(mockProject),
}

const mockAcqProposalRepository = {
  findById: vi.fn().mockResolvedValue(mockProposal),
  save: vi.fn().mockResolvedValue(undefined),
}

const mockProjectLimitService = {
  checkProposalLimits: vi.fn(),
}

const mockRoutingActionService = {
  executeAction: vi.fn().mockResolvedValue({ isSuccess: true }),
}

vi.mock('@/infrastructure/di/modules/project.di', () => ({
  projectRepository: mockProjectRepository,
}))

vi.mock('@/infrastructure/di/modules/proposal.di', () => ({
  acqProposalRepository: mockAcqProposalRepository,
  projectLimitService: mockProjectLimitService,
}))

vi.mock('@/core/workflow/services/RoutingActionService', () => ({
  routingActionService: mockRoutingActionService,
}))

describe('B3: Automated Re-Evaluation on Limit Revision (PROJECT_LIMIT_REVISED)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('automatically transitions compliant LimitBreached proposal back to AreaVetting with actor SYSTEM', async () => {
    ;(db.acq_proposal.findMany as any).mockResolvedValue([{ proposal_id: 'prop-1' }])
    mockProjectLimitService.checkProposalLimits.mockResolvedValue({
      isSuccess: true,
      value: { isLimitBreached: false },
    })

    const handler = domainEventRegistry['PROJECT_LIMIT_REVISED']
    expect(handler).toBeDefined()

    const result = await handler({
      event_name: 'PROJECT_LIMIT_REVISED',
      entity_id: 'proj-1',
      user_id: 'system',
    })

    expect(result.handled).toBe(true)
    expect(result.action).toBe('PROJECT_LIMIT_REVISED_REEVALUATED')
    expect(mockProposal.approveBoardDeviation).toHaveBeenCalledWith('SYSTEM')
    expect(mockAcqProposalRepository.save).toHaveBeenCalledWith(mockProposal)
    expect(db.acq_proposal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { proposal_id: 'prop-1' },
        data: expect.objectContaining({
          overall_status: 'AreaVetting',
          updt_by: 'SYSTEM',
        }),
      })
    )
    expect(mockRoutingActionService.executeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'acq_proposal',
        entityId: 'prop-1',
        action: 'FORWARD',
        toState: 'AreaVetting',
        targetPhase: 'AreaVetting',
        mode: 'AUTO',
        user: expect.objectContaining({ id: 'SYSTEM' }),
      })
    )
  })

  it('keeps proposal in LimitBreached if still breaching updated limits', async () => {
    ;(db.acq_proposal.findMany as any).mockResolvedValue([{ proposal_id: 'prop-1' }])
    mockProjectLimitService.checkProposalLimits.mockResolvedValue({
      isSuccess: true,
      value: { isLimitBreached: true },
    })

    const handler = domainEventRegistry['PROJECT_LIMIT_REVISED']
    const result = await handler({
      event_name: 'PROJECT_LIMIT_REVISED',
      entity_id: 'proj-1',
      user_id: 'system',
    })

    expect(result.handled).toBe(true)
    expect(mockProposal.approveBoardDeviation).not.toHaveBeenCalled()
    expect(db.acq_proposal.update).not.toHaveBeenCalled()
    expect(mockRoutingActionService.executeAction).not.toHaveBeenCalled()
  })
})
