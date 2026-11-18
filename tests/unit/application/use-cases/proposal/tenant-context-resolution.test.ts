import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AddPlotsToProposalUseCase } from '@/application/use-cases/proposal/AddPlotsToProposalUseCase'
import { UpdatePlotUseCase } from '@/application/use-cases/proposal/UpdatePlotUseCase'
import { DeletePlotUseCase } from '@/application/use-cases/proposal/DeletePlotUseCase'
import { UpdateProposalUseCase } from '@/application/use-cases/proposal/UpdateProposalUseCase'
import { TriggerM3ClaimsUseCase } from '@/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'
import { Proposal } from '@/domain/entities/proposal/Proposal'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

vi.mock('@/infrastructure/di/modules/core.di', () => ({
  auditQueue: {
    push: vi.fn(),
  },
}))

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue(undefined),
    dispatchTenant: vi.fn().mockResolvedValue(undefined),
    dispatchSystem: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/workflow/services/resolveCurrentState', () => ({
  resolveCurrentState: vi.fn().mockResolvedValue('Drafting'),
}))

describe('Tenant Context Resolution in Proposal and Land Acquisition Use Cases', () => {
  let mockRepo: Partial<IProposalRepository>

  beforeEach(() => {
    vi.clearAllMocks()
    mockRepo = {
      getProposalById: vi.fn().mockResolvedValue({
        proposal_id: 'prop-123',
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: false,
        acq_mode_id: 1,
      }),
      findById: vi.fn().mockResolvedValue(null),
      checkDuplicatePlots: vi.fn().mockResolvedValue(false),
      addPlots: vi.fn().mockResolvedValue(undefined),
      updatePlot: vi.fn().mockResolvedValue(undefined),
      deletePlot: vi.fn().mockResolvedValue(undefined),
      getPlotsByProposalId: vi.fn().mockResolvedValue([]),
    }
  })

  describe('AddPlotsToProposalUseCase', () => {
    it('successfully falls back to DEFAULT_TENANT and dispatches checklist sync when tenant context is absent', async () => {
      const useCase = new AddPlotsToProposalUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plots: [{
          plot_no: '101',
          mouza_lgd: 12345,
          total_ror_area: 1,
          to_be_acquired_area: 1,
          acq_status: 'PROPOSED',
          entry_by: 'user-1',
        } as any],
        landTypes: [],
        mouzaLgd: 12345,
        userId: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'syncChecklistContext',
        { entityId: 'prop-123' },
        expect.objectContaining({
          tenant_id: 'DEFAULT_TENANT',
          user_id: 'user-1',
          access_mode: 'worker',
        })
      )
    })

    it('respects explicitly provided tenantId in DTO', async () => {
      const useCase = new AddPlotsToProposalUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plots: [{
          plot_no: '102',
          mouza_lgd: 12345,
          total_ror_area: 1,
          to_be_acquired_area: 1,
          acq_status: 'PROPOSED',
          entry_by: 'user-custom',
        } as any],
        landTypes: [],
        mouzaLgd: 12345,
        userId: 'user-custom',
        tenantId: 'TENANT_SECL_01',
      })

      expect(result.isSuccess).toBe(true)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'syncChecklistContext',
        { entityId: 'prop-123' },
        expect.objectContaining({
          tenant_id: 'TENANT_SECL_01',
          user_id: 'user-custom',
          access_mode: 'worker',
        })
      )
    })
  })

  describe('UpdatePlotUseCase', () => {
    it('successfully resolves default tenant context and dispatches checklist sync', async () => {
      const useCase = new UpdatePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        plotData: {
          proposal_id: 'prop-123',
          plot_no: '101',
          mouza_lgd: 12345,
          total_ror_area: 2,
          to_be_acquired_area: 2,
          acq_status: 'PROPOSED',
          entry_by: 'user-1',
        } as any,
        landTypesData: [],
        userId: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'syncChecklistContext',
        { entityId: 'prop-123' },
        expect.objectContaining({
          tenant_id: 'DEFAULT_TENANT',
          user_id: 'user-1',
          access_mode: 'worker',
        })
      )
    })
  })

  describe('DeletePlotUseCase', () => {
    it('successfully resolves default tenant context and dispatches checklist sync', async () => {
      const useCase = new DeletePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        userId: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'syncChecklistContext',
        { entityId: 'prop-123' },
        expect.objectContaining({
          tenant_id: 'DEFAULT_TENANT',
          user_id: 'user-1',
          access_mode: 'worker',
        })
      )
    })
  })

  describe('UpdateProposalUseCase', () => {
    it('successfully resolves default tenant context and dispatches checklist sync', async () => {
      const fakeProposal = {
        id: 'prop-123',
        proposalTitle: 'Original Title',
        acq_mode_id: 1,
        projectId: 'PROJ-1',
        collieryCode: 'COL-1',
        proposedBy: 'user-1',
        proposedByRole: 'user',
        update: vi.fn().mockReturnValue({ isSuccess: true, isFailure: false }),
        getDomainEvents: vi.fn().mockReturnValue([]),
        clearDomainEvents: vi.fn().mockReturnValue([]),
      } as any

      mockRepo.findById = vi.fn().mockResolvedValue(fakeProposal)
      mockRepo.save = vi.fn().mockResolvedValue(undefined)

      const useCase = new UpdateProposalUseCase(mockRepo as IProposalRepository, {
        onAdjacentMinesSelected: vi.fn().mockResolvedValue(undefined),
      } as any)

      const result = await useCase.execute({
        proposalId: 'prop-123',
        proposalTitle: 'New Title',
        user_id: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'syncChecklistContext',
        { entityId: 'prop-123' },
        expect.objectContaining({
          tenant_id: 'DEFAULT_TENANT',
          user_id: 'user-1',
          access_mode: 'worker',
        })
      )
    })
  })

  describe('TriggerM3ClaimsUseCase', () => {
    it('dispatches syncChecklistContext with resolved tenant context without throwing', async () => {
      const mockTx = {
        $queryRaw: vi.fn().mockResolvedValue([{ max_seq: 1 }]),
        $executeRaw: vi.fn().mockResolvedValue(1),
        acq_proposal: {
          findUnique: vi.fn().mockResolvedValue({
            proposal_id: 'prop-123',
            acq_mode_id: 1, // CBA
            overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
            proposal_no: 'PROP-001',
            proposal_title: 'Test CBA Proposal',
            project_id: 'proj-1',
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        plot_schedule: {
          findMany: vi.fn().mockResolvedValue([
            {
              schedule_id: BigInt(101),
              plot_no: 'P-1',
              total_ror_area: 10,
              to_be_acquired_area: 10,
              previously_purchased_area: 0,
              acq_status: 'APPROVED',
            },
          ]),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        satellite_freeze: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ freeze_id: 'fr-1' }),
          upsert: vi.fn().mockResolvedValue({ freeze_id: 'fr-1' }),
        },
        notification_publication: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ publication_id: 'pub-1' }),
        },
      }

      mockTx.acq_proposal.update = vi.fn().mockResolvedValue({})

      const mockTxManager = {
        runInTransaction: vi.fn(async (callback) => callback(mockTx)),
      }

      const useCase = new TriggerM3ClaimsUseCase({
        transactionManager: mockTxManager as any,
        dbClient: mockTx as any,
      })

      const result = await useCase.execute({
        proposal_id: 'prop-123',
        actor: 'user-1',
        declaration_certified: true,
      })

      expect(result.isSuccess).toBe(true)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'syncChecklistContext',
        { entityId: 'prop-123' },
        expect.objectContaining({
          tenant_id: 'DEFAULT_TENANT',
          user_id: 'user-1',
          access_mode: 'worker',
        })
      )
    })
  })
})
