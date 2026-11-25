import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AddPlotsToProposalUseCase } from '@/application/use-cases/proposal/AddPlotsToProposalUseCase'
import { UpdatePlotUseCase } from '@/application/use-cases/proposal/UpdatePlotUseCase'
import { DeletePlotUseCase } from '@/application/use-cases/proposal/DeletePlotUseCase'
import { UpdateProposalCostSheetUseCase } from '@/application/use-cases/proposal/UpdateProposalCostSheetUseCase'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'

vi.mock('@/core/context/RequestContext', async () => {
  const actual = await vi.importActual<typeof import('@/core/context/RequestContext')>('@/core/context/RequestContext')
  return {
    ...actual,
    getTenantTransactionContext: vi.fn().mockReturnValue({
      tenant_id: 'tenant-test',
      user_id: 'test-user-id',
      access_mode: 'user',
    }),
  }
})

// Mock dependencies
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

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: 'test-user-id', email: 'test@coalrr.com', name: 'Test User', tenant_id: 'tenant-test' },
  }),
}))

vi.mock('@/app/api/_server', () => ({
  withRequestContext: vi.fn((_req: any, fn: any) => fn()),
}))

const { mockLandAcqWorkflowService } = vi.hoisted(() => {
  const mockInstance = {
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

describe('M2 Lock Points: 3-Layer Enforcement (Domain & Use-Cases)', () => {
  let mockRepo: Partial<IProposalRepository>

  beforeEach(() => {
    vi.clearAllMocks()
    mockRepo = {
      getProposalById: vi.fn(),
      checkDuplicatePlots: vi.fn().mockResolvedValue(false),
      addPlots: vi.fn().mockResolvedValue(undefined),
      updatePlot: vi.fn().mockResolvedValue(undefined),
      deletePlot: vi.fn().mockResolvedValue(undefined),
      updateProposalCostSheet: vi.fn().mockResolvedValue({
        proposal_no: 'PROP-001',
        proposal_dt: new Date(),
        mine_cd: 'MINE-1',
        area_cd: 'AREA-1',
        proj_cd: 'PROJ-1',
        acq_mode_id: 1,
        purpose_justification: 'Test',
        is_within_pr_limit: true,
        requires_board_approval: false,
        overall_status: 'Drafting',
        entry_by: 'test-user-id',
      }),
      findById: vi.fn().mockResolvedValue(null),
    }
  })

  describe('AddPlotsToProposalUseCase', () => {
    it('returns failure when proposal is locked (plots_locked = true)', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: true,
      })

      const useCase = new AddPlotsToProposalUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plots: [{ plot_no: '101', mouza_lgd: 12345, total_ror_area: 1, to_be_acquired_area: 1, acq_status: 'PROPOSED', entry_by: 'user-1' } as any],
        landTypes: [],
        mouzaLgd: 12345,
        userId: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
      expect(mockRepo.addPlots).not.toHaveBeenCalled()
    })

    it('returns failure when proposal is not in Drafting state', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'UnitSubmitted',
        plots_locked: false,
      })

      const useCase = new AddPlotsToProposalUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plots: [{ plot_no: '101', mouza_lgd: 12345, total_ror_area: 1, to_be_acquired_area: 1, acq_status: 'PROPOSED', entry_by: 'user-1' } as any],
        landTypes: [],
        mouzaLgd: 12345,
        userId: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
      expect(mockRepo.addPlots).not.toHaveBeenCalled()
    })

    it('succeeds when proposal is in Drafting state and not locked', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: false,
      })

      const useCase = new AddPlotsToProposalUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plots: [{ plot_no: '101', mouza_lgd: 12345, total_ror_area: 1, to_be_acquired_area: 1, acq_status: 'PROPOSED', entry_by: 'user-1' } as any],
        landTypes: [],
        mouzaLgd: 12345,
        userId: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.addPlots).toHaveBeenCalled()
    })
  })

  describe('UpdatePlotUseCase', () => {
    it('returns failure when proposal is locked (plots_locked = true)', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: true,
      })

      const useCase = new UpdatePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        plotData: { plot_no: '101', mouza_lgd: 12345 } as any,
        landTypesData: [],
        userId: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
      expect(mockRepo.updatePlot).not.toHaveBeenCalled()
    })

    it('returns failure when proposal is not in Drafting state', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'CrossCollieryVerification',
        plots_locked: false,
      })

      const useCase = new UpdatePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        plotData: { plot_no: '101', mouza_lgd: 12345 } as any,
        landTypesData: [],
        userId: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
      expect(mockRepo.updatePlot).not.toHaveBeenCalled()
    })

    it('succeeds when proposal is in Drafting state and not locked', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: false,
      })

      const useCase = new UpdatePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        plotData: { plot_no: '101', mouza_lgd: 12345 } as any,
        landTypesData: [],
        userId: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.updatePlot).toHaveBeenCalled()
    })
  })

  describe('DeletePlotUseCase', () => {
    it('returns failure when proposal is locked (plots_locked = true)', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: true,
      })

      const useCase = new DeletePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        userId: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
      expect(mockRepo.deletePlot).not.toHaveBeenCalled()
    })

    it('returns failure when proposal is not in Drafting state', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Reconciled',
        plots_locked: false,
      })

      const useCase = new DeletePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        userId: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
      expect(mockRepo.deletePlot).not.toHaveBeenCalled()
    })

    it('succeeds when proposal is in Drafting state and not locked', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
        plots_locked: false,
      })

      const useCase = new DeletePlotUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: 'prop-123',
        plotNo: '101',
        userId: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.deletePlot).toHaveBeenCalledWith('prop-123', '101')
    })
  })

  describe('UpdateProposalCostSheetUseCase', () => {
    it('returns failure when proposal is not in Drafting state', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'UnitSubmitted',
      })

      const useCase = new UpdateProposalCostSheetUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute('prop-123', {
        total_land_cost_est: 1000000,
        registration_cost_est: 60000,
        mutation_cost_est: 10000,
        total_rehab_cost_est: 200000,
        total_employment_cost_est: 500000,
        other_costs_est: 100000,
        grand_total_cost_est: 1870000,
      })

      expect(result.isFailure).toBe(true)
      const errMsg = typeof result.error === 'string' ? result.error : result.error?.message
      expect(errMsg).toBe('Calculation sheet is locked. Cost calculations can only be edited during the Drafting or LimitBreached state.')
      expect(mockRepo.updateProposalCostSheet).not.toHaveBeenCalled()
    })

    it('succeeds when proposal is in Drafting state', async () => {
      ;(mockRepo.getProposalById as any).mockResolvedValue({
        proposal_no: 'PROP-001',
        overall_status: 'Drafting',
      })

      const useCase = new UpdateProposalCostSheetUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute('prop-123', {
        total_land_cost_est: 1000000,
        registration_cost_est: 60000,
        mutation_cost_est: 10000,
        total_rehab_cost_est: 200000,
        total_employment_cost_est: 500000,
        other_costs_est: 100000,
        grand_total_cost_est: 1870000,
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.updateProposalCostSheet).toHaveBeenCalled()
    })
  })
})

describe('M2 Lock Points: Layer 1 API Route Guards (409 Conflict)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('POST /api/proposals/[id]/plots returns 409 Conflict when proposal is locked', async () => {
    const { POST } = await import('@/app/api/proposals/[id]/plots/route')
    const { db } = await import('@/lib/db')

    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      proposal_id: 'prop-123',
      overall_status: 'UnitSubmitted',
      area: { state_lgd: BigInt(19) },
    } as any)

    vi.spyOn(db.entity_flag, 'findUnique').mockResolvedValue(null)

    const req = new Request('http://localhost:3000/api/proposals/prop-123/plots', {
      method: 'POST',
      body: JSON.stringify({
        plots: [{
          mouza_lgd: 12345,
          plot_ty: '1',
          plot_number: '500',
          total_ror_area: 1.5,
          to_be_acquired_area: 1.5,
          acq_status: 'PROPOSED',
          land_types: [],
        }],
      }),
      headers: { 'Content-Type': 'application/json' },
    })

    const response = await POST(req as any, { params: Promise.resolve({ id: 'prop-123' }) })
    expect(response.status).toBe(409)
    const json = await response.json()
    expect(json.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
  }, 30000)

  it('PUT /api/proposals/[id]/plots/[plot_no] returns 409 Conflict when plots_locked is true', async () => {
    const { PUT } = await import('@/app/api/proposals/[id]/plots/[plot_no]/route')
    const { db } = await import('@/lib/db')

    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      proposal_id: 'prop-123',
      overall_status: 'Drafting',
    } as any)

    vi.spyOn(db.entity_flag, 'findUnique').mockResolvedValue({
      flag_value: true,
    } as any)

    const req = new Request('http://localhost:3000/api/proposals/prop-123/plots/101', {
      method: 'PUT',
      body: JSON.stringify({
        mouza_lgd: 12345,
        plot_ty: '1',
        plot_number: '500',
        total_ror_area: 1.5,
        to_be_acquired_area: 1.5,
        acq_status: 'PROPOSED',
        land_types: [],
      }),
      headers: { 'Content-Type': 'application/json' },
    })

    const response = await PUT(req as any, { params: Promise.resolve({ id: 'prop-123', plot_no: '101' }) })
    expect(response.status).toBe(409)
    const json = await response.json()
    expect(json.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
  }, 30000)

  it('DELETE /api/proposals/[id]/plots/[plot_no] returns 409 Conflict when not in Drafting', async () => {
    const { DELETE } = await import('@/app/api/proposals/[id]/plots/[plot_no]/route')
    const { db } = await import('@/lib/db')

    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      proposal_id: 'prop-123',
      overall_status: 'CrossCollieryVerification',
    } as any)

    vi.spyOn(db.entity_flag, 'findUnique').mockResolvedValue(null)

    const req = new Request('http://localhost:3000/api/proposals/prop-123/plots/101', {
      method: 'DELETE',
    })

    const response = await DELETE(req as any, { params: Promise.resolve({ id: 'prop-123', plot_no: '101' }) })
    expect(response.status).toBe(409)
    const json = await response.json()
    expect(json.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
  })

  it('PATCH /api/proposals/[id]/plots/[plot_no]/status returns 409 Conflict when locked', async () => {
    const { PATCH } = await import('@/app/api/proposals/[id]/plots/[plot_no]/status/route')
    const { db } = await import('@/lib/db')

    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      proposal_id: 'prop-123',
      overall_status: 'Reconciled',
    } as any)

    vi.spyOn(db.entity_flag, 'findUnique').mockResolvedValue(null)

    const req = new Request('http://localhost:3000/api/proposals/prop-123/plots/101/status', {
      method: 'PATCH',
      body: JSON.stringify({ acq_status: 'DROPPED' }),
      headers: { 'Content-Type': 'application/json' },
    })

    const response = await PATCH(req as any, { params: Promise.resolve({ id: 'prop-123', plot_no: '101' }) })
    expect(response.status).toBe(409)
    const json = await response.json()
    expect(json.error).toBe('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.')
  })

  it('PUT /api/proposals/[id]/cost-sheet returns 409 Conflict when not in Drafting', async () => {
    const { PUT } = await import('@/app/api/proposals/[id]/cost-sheet/route')
    const { acqProposalRepository } = await import('@/infrastructure/di/Container')

    vi.spyOn(acqProposalRepository, 'getProposalById').mockResolvedValue({
      proposal_no: 'PROP-001',
      proposal_dt: new Date(),
      mine_cd: 'MINE-1',
      area_cd: 'AREA-1',
      proj_cd: 'PROJ-1',
      acq_mode_id: 1,
      purpose_justification: 'Test',
      is_within_pr_limit: true,
      requires_board_approval: false,
      overall_status: 'UnitSubmitted',
      entry_by: 'test-user-id',
    })

    const req = new Request('http://localhost:3000/api/proposals/prop-123/cost-sheet', {
      method: 'PUT',
      body: JSON.stringify({
        total_land_cost_est: 5000000,
        registration_cost_est: 300000,
        mutation_cost_est: 50000,
        total_rehab_cost_est: 1000000,
        total_employment_cost_est: 2500000,
        other_costs_est: 500000,
        grand_total_cost_est: 9350000,
      }),
      headers: { 'Content-Type': 'application/json' },
    })

    const response = await PUT(req as any, { params: Promise.resolve({ id: 'prop-123' }) })
    expect(response.status).toBe(409)
    const json = await response.json()
    expect(json.error).toBe('Calculation sheet is locked. Cost calculations can only be edited during the Drafting or LimitBreached state.')
  })

  it('C4: GetProposalDetailsUseCase derives plots_locked from workflow state instead of dropped DB column', async () => {
    const { GetProposalDetailsUseCase } = await import(
      '@/application/use-cases/proposal/GetProposalDetailsUseCase'
    )

    const baseProposalRow = {
      proposal_id: 'prop-c4-1',
      proposal_no: 'PROP/C4/001',
      proposal_dt: new Date('2026-01-01T00:00:00Z'),
      proj_cd: 'PROJ-1',
      area_cd: 'AREA-1',
      mine_cd: 'MINE-1',
      acq_mode_id: 1,
      purpose_justification: 'Expansion plot schedule',
      overall_status: 'AreaVetting',
      entry_by: 'surveyor-1',
      cross_colliery_cds: [],
      plot_schedule: [],
    }

    const mockRepo: any = {
      getProposalDetailsWithPlots: vi
        .fn()
        .mockResolvedValueOnce(baseProposalRow)
        .mockResolvedValueOnce({ ...baseProposalRow, overall_status: 'Drafting' }),
      findMineAndAreaNameByCode: vi.fn().mockResolvedValue(null),
    }

    const useCase = new GetProposalDetailsUseCase(mockRepo)
    const lockedRes = await useCase.execute({ proposalId: 'prop-c4-1' })
    expect(lockedRes.isSuccess).toBe(true)
    expect(lockedRes.value!.plots_locked).toBe(true)

    const draftingRes = await useCase.execute({ proposalId: 'prop-c4-1' })
    expect(draftingRes.isSuccess).toBe(true)
    expect(draftingRes.value!.plots_locked).toBe(false)
  })
})
