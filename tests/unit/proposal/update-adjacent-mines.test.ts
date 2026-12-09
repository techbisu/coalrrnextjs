import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Proposal } from '@/domain/entities/proposal/Proposal'
import { ProposalState } from '@/domain/entities/proposal/ProposalState'
import { UpdateProposalUseCase } from '@/application/use-cases/proposal/UpdateProposalUseCase'
import {
  UpdateAdjacentMinesSchema,
  UpdateProposalSchema,
} from '@/shared/schemas/proposal.schema'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { IProposalRepository } from '@/domain/entities/proposal'

// Hoisted mocks for route + repository integration unit tests
const {
  mockAuthorizeApi,
  mockResolveCurrentState,
  mockGetTerminalStates,
  mockJobDispatchTenant,
  mockOnAdjacentMinesSelected,
  mockDb,
} = vi.hoisted(() => {
  return {
    mockAuthorizeApi: vi.fn(),
    mockResolveCurrentState: vi.fn(),
    mockGetTerminalStates: vi.fn(),
    mockJobDispatchTenant: vi.fn().mockResolvedValue(undefined),
    mockOnAdjacentMinesSelected: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false }),
    mockDb: {
      acq_proposal: {
        findUnique: vi.fn(),
        upsert: vi.fn().mockResolvedValue({}),
      },
      entity_flag: {
        findMany: vi.fn().mockResolvedValue([]),
        upsert: vi.fn().mockResolvedValue({}),
      },
      area: {
        findUnique: vi.fn().mockResolvedValue({ area_cd: 'AREA-01' }),
        findFirst: vi.fn().mockResolvedValue({ area_cd: 'AREA-01' }),
      },
      project_mine: {
        findFirst: vi.fn().mockResolvedValue({ mine_cd: 'MINE-01' }),
      },
      mine: {
        findUnique: vi.fn().mockResolvedValue({ mine_cd: 'MINE-01' }),
        findFirst: vi.fn().mockResolvedValue({ mine_cd: 'MINE-01' }),
      },
    },
  }
})

vi.mock('@/lib/db', () => ({
  db: mockDb,
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: mockAuthorizeApi,
}))

vi.mock('@/core/workflow/services/resolveCurrentState', () => ({
  resolveCurrentState: mockResolveCurrentState,
}))

vi.mock('@/core/config/cache/ConfigCacheService', () => ({
  ConfigCacheService: {
    getTerminalStates: mockGetTerminalStates,
  },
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

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatchTenant: mockJobDispatchTenant,
  },
}))

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  LandAcqWorkflowService: vi.fn().mockImplementation(() => ({
    onAdjacentMinesSelected: mockOnAdjacentMinesSelected,
  })),
  landAcqWorkflowService: {
    onAdjacentMinesSelected: mockOnAdjacentMinesSelected,
  },
}))

import { PrismaAcqProposalRepository } from '@/infrastructure/persistence/repositories/PrismaAcqProposalRepository'
import { PATCH } from '@/app/api/proposals/[id]/route'
import { updateProposalUseCase as containerUpdateProposalUseCase } from '@/infrastructure/di/Container'

const VALID_PROPOSAL_ID = '680c349d-96c7-40ef-947e-69c8a7103228'

function buildProposal(state: string): Proposal {
  return Proposal.reconstitute({
    id: VALID_PROPOSAL_ID,
    scheduleCode: 'PROP-2026-001',
    projectId: 'PROJ-001',
    acq_mode_id: 1,
    state,
    proposalTitle: 'Test Acquisition Proposal',
    description: 'Test Acquisition Proposal',
    proposedBy: '42',
    proposedByRole: 'UNIT_SURVEYOR',
    areaOffice: 'AREA-01',
    collieryCode: 'MINE-01',
    adjacentCollieries: [],
    totalAreaAcres: '10.0000',
    notificationDate: new Date('2026-01-01T00:00:00Z'),
    modeSpecificChecklist: '{}',
    plotIds: ['101'],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  })
}

describe('Adjacent Mines Update Flow (M2 PATCH /api/proposals/[id])', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetTerminalStates.mockResolvedValue(
      new Set([WORKFLOW_STAGE.PUBLISHED, WORKFLOW_STAGE.REJECTED, WORKFLOW_STAGE.ADMINISTRATIVE_APPROVAL])
    )
  })

  describe('Shared Zod Schemas (proposal.schema.ts)', () => {
    it('accepts valid snake_case adjacent_collieries arrays (including empty array)', () => {
      expect(UpdateAdjacentMinesSchema.safeParse({ adjacent_collieries: ['M01', 'M02'] }).success).toBe(true)
      expect(UpdateAdjacentMinesSchema.safeParse({ adjacent_collieries: [] }).success).toBe(true)
      expect(UpdateProposalSchema.safeParse({ adjacent_collieries: ['M01'] }).success).toBe(true)
    })

    it('rejects camelCase adjacentCollieries, blank mine codes, and empty payloads', () => {
      expect(UpdateAdjacentMinesSchema.safeParse({ adjacentCollieries: ['M01'] }).success).toBe(false)
      expect(UpdateAdjacentMinesSchema.safeParse({ adjacent_collieries: ['   '] }).success).toBe(false)
      expect(UpdateProposalSchema.safeParse({}).success).toBe(false)
      expect(UpdateProposalSchema.safeParse({ adjacent_collieries: ['M01'], extra: true }).success).toBe(false)
    })
  })

  describe('ProposalState & Proposal.updateAdjacentCollieries', () => {
    it.each([
      WORKFLOW_STAGE.DRAFTING,
      WORKFLOW_STAGE.LIMIT_BREACHED,
      WORKFLOW_STAGE.UNIT_SUBMITTED,
      WORKFLOW_STAGE.AREA_VETTING,
    ])('allows adjacent colliery updates in %s state and deduplicates trimmed codes', (state) => {
      const proposal = buildProposal(state)
      expect(ProposalState.fromString(state).canUpdateAdjacentMines()).toBe(true)

      const res = proposal.updateAdjacentCollieries([' M01 ', 'M02', 'M01'])
      expect(res.isSuccess).toBe(true)
      expect(proposal.adjacentCollieries).toEqual(['M01', 'M02'])
    })

    it.each([
      WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION,
      WORKFLOW_STAGE.HQ_VETTING,
      WORKFLOW_STAGE.ADMINISTRATIVE_APPROVAL,
      WORKFLOW_STAGE.PUBLISHED,
      WORKFLOW_STAGE.REJECTED,
      WORKFLOW_STAGE.CANCELLED,
    ])('rejects adjacent colliery updates in %s state', (state) => {
      const proposal = buildProposal(state)
      expect(ProposalState.fromString(state).canUpdateAdjacentMines()).toBe(false)

      const res = proposal.updateAdjacentCollieries(['M01'])
      expect(res.isFailure).toBe(true)
      expect(String(res.error)).toContain(state)
    })
  })

  describe('PrismaAcqProposalRepository.findById state mapping (M107 UPPER_SNAKE_CASE)', () => {
    it.each([
      [WORKFLOW_STAGE.DRAFTING, WORKFLOW_STAGE.DRAFTING, true],
      [WORKFLOW_STAGE.LIMIT_BREACHED, WORKFLOW_STAGE.LIMIT_BREACHED, true],
      [WORKFLOW_STAGE.UNIT_SUBMITTED, WORKFLOW_STAGE.UNIT_SUBMITTED, false],
      [WORKFLOW_STAGE.AREA_VETTING, WORKFLOW_STAGE.AREA_VETTING, false],
      [WORKFLOW_STAGE.ADMINISTRATIVE_APPROVAL, WORKFLOW_STAGE.ADMINISTRATIVE_APPROVAL, false],
      [WORKFLOW_STAGE.PUBLISHED, WORKFLOW_STAGE.APPROVED, false],
      [WORKFLOW_STAGE.REJECTED, WORKFLOW_STAGE.REJECTED, false],
    ])('maps spine state %s to canonical %s (canBeEdited=%s)', async (spineState, expectedDomainState, expectedEditable) => {
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: VALID_PROPOSAL_ID,
        proposal_no: 'PROP-2026-001',
        proj_cd: 'PROJ-001',
        acq_mode_id: BigInt(1),
        overall_status: spineState,
        purpose_justification: 'Test Proposal',
        entry_by: '42',
        area_cd: 'AREA-01',
        mine_cd: 'MINE-01',
        cross_colliery_cds: '["M01","M02"]',
        tot_acq_area: 10,
        proposal_dt: new Date('2026-01-01T00:00:00Z'),
        plot_schedule: [],
      })
      mockResolveCurrentState.mockResolvedValueOnce(spineState)

      const repo = new PrismaAcqProposalRepository()
      const proposal = await repo.findById(VALID_PROPOSAL_ID)

      expect(proposal).not.toBeNull()
      expect(proposal!.state.value).toBe(expectedDomainState)
      expect(proposal!.canBeEdited()).toBe(expectedEditable)
      expect(proposal!.adjacentCollieries).toEqual(['M01', 'M02'])
    })
  })

  describe('UpdateProposalUseCase', () => {
    let mockRepo: Partial<IProposalRepository>

    beforeEach(() => {
      mockRepo = {
        findById: vi.fn(),
        save: vi.fn().mockResolvedValue(undefined),
      }
    })

    it('updates adjacent collieries in DRAFTING and AREA_VETTING and invokes onAdjacentMinesSelected for valid numeric actor', async () => {
      for (const state of [WORKFLOW_STAGE.DRAFTING, WORKFLOW_STAGE.AREA_VETTING]) {
        vi.clearAllMocks()
        const proposal = buildProposal(state)
        vi.mocked(mockRepo.findById!).mockResolvedValueOnce(proposal)

        const useCase = new UpdateProposalUseCase(mockRepo as IProposalRepository, {
          onAdjacentMinesSelected: mockOnAdjacentMinesSelected,
        } as any)

        const result = await useCase.execute({
          proposalId: VALID_PROPOSAL_ID,
          adjacent_collieries: ['M01', 'M03'],
          user_id: '42',
        })

        expect(result.isSuccess).toBe(true)
        expect(mockRepo.save).toHaveBeenCalledWith(proposal)
        expect(proposal.adjacentCollieries).toEqual(['M01', 'M03'])
        expect(mockOnAdjacentMinesSelected).toHaveBeenCalledWith(VALID_PROPOSAL_ID, 42)
      }
    })

    it('does NOT fall back to actor ID 1 when user_id is non-numeric', async () => {
      const proposal = buildProposal(WORKFLOW_STAGE.DRAFTING)
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce(proposal)

      const useCase = new UpdateProposalUseCase(mockRepo as IProposalRepository, {
        onAdjacentMinesSelected: mockOnAdjacentMinesSelected,
      } as any)

      const result = await useCase.execute({
        proposalId: VALID_PROPOSAL_ID,
        adjacent_collieries: ['M01'],
        user_id: 'system',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockOnAdjacentMinesSelected).not.toHaveBeenCalled()
    })

    it('rejects non-adjacent field edits when proposal is in AREA_VETTING', async () => {
      const proposal = buildProposal(WORKFLOW_STAGE.AREA_VETTING)
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce(proposal)

      const useCase = new UpdateProposalUseCase(mockRepo as IProposalRepository, {
        onAdjacentMinesSelected: mockOnAdjacentMinesSelected,
      } as any)

      const result = await useCase.execute({
        proposalId: VALID_PROPOSAL_ID,
        proposalTitle: 'Mutated Title',
        adjacent_collieries: ['M01'],
        user_id: '42',
      })

      expect(result.isFailure).toBe(true)
      expect(mockRepo.save).not.toHaveBeenCalled()
    })

    it('returns Proposal not found when repository returns null', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce(null)

      const useCase = new UpdateProposalUseCase(mockRepo as IProposalRepository)
      const result = await useCase.execute({
        proposalId: VALID_PROPOSAL_ID,
        adjacent_collieries: ['M01'],
        user_id: '42',
      })

      expect(result.isFailure).toBe(true)
      expect(String(result.error)).toContain('not found')
    })
  })

  describe('PATCH /api/proposals/[id] route handler', () => {
    it('returns 400 on invalid UUID proposal id', async () => {
      mockAuthorizeApi.mockResolvedValueOnce({
        success: true,
        user: { id: '42', tenant_id: 'DEFAULT_TENANT' },
      })

      const req = new NextRequest('http://localhost:3000/api/proposals/not-a-uuid', {
        method: 'PATCH',
        body: JSON.stringify({ adjacent_collieries: ['M01'] }),
      })
      const res = await PATCH(req, { params: Promise.resolve({ id: 'not-a-uuid' }) })
      expect(res.status).toBe(400)
    })

    it('returns 400 on invalid payload via UpdateProposalSchema.safeParse', async () => {
      mockAuthorizeApi.mockResolvedValueOnce({
        success: true,
        user: { id: '42', tenant_id: 'DEFAULT_TENANT' },
      })

      const req = new NextRequest(`http://localhost:3000/api/proposals/${VALID_PROPOSAL_ID}`, {
        method: 'PATCH',
        body: JSON.stringify({ adjacentCollieries: ['M01'] }),
      })
      const res = await PATCH(req, { params: Promise.resolve({ id: VALID_PROPOSAL_ID }) })
      expect(res.status).toBe(400)
    })

    it('returns 200 when updating adjacent_collieries on DRAFTING or AREA_VETTING proposal and does not double-invoke workflow service', async () => {
      mockAuthorizeApi.mockResolvedValueOnce({
        success: true,
        user: { id: '42', tenant_id: 'DEFAULT_TENANT' },
      })
      const execSpy = vi.spyOn(containerUpdateProposalUseCase, 'execute').mockResolvedValueOnce({
        isSuccess: true,
        isFailure: false,
        value: { id: VALID_PROPOSAL_ID, savedAt: new Date().toISOString(), message: 'Proposal updated successfully.' },
        error: null,
      } as any)

      const req = new NextRequest(`http://localhost:3000/api/proposals/${VALID_PROPOSAL_ID}`, {
        method: 'PATCH',
        body: JSON.stringify({ adjacent_collieries: ['MINE_A', 'MINE_B'] }),
      })

      const res = await PATCH(req, { params: Promise.resolve({ id: VALID_PROPOSAL_ID }) })
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.success).toBe(true)
      expect(execSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          proposalId: VALID_PROPOSAL_ID,
          adjacent_collieries: ['MINE_A', 'MINE_B'],
          user_id: '42',
        })
      )
      expect(mockOnAdjacentMinesSelected).not.toHaveBeenCalled()
    })

    it('returns 404 when proposal is not found', async () => {
      mockAuthorizeApi.mockResolvedValueOnce({
        success: true,
        user: { id: '42', tenant_id: 'DEFAULT_TENANT' },
      })
      vi.spyOn(containerUpdateProposalUseCase, 'execute').mockResolvedValueOnce({
        isSuccess: false,
        isFailure: true,
        value: null,
        error: 'Proposal not found',
      } as any)

      const req = new NextRequest(`http://localhost:3000/api/proposals/${VALID_PROPOSAL_ID}`, {
        method: 'PATCH',
        body: JSON.stringify({ adjacent_collieries: ['MINE_A'] }),
      })

      const res = await PATCH(req, { params: Promise.resolve({ id: VALID_PROPOSAL_ID }) })
      expect(res.status).toBe(404)
    })
  })
})
