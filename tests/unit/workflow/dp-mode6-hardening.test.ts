/**
 * tests/unit/workflow/dp-mode6-hardening.test.ts
 *
 * Comprehensive Regression Test Suite for Phase 17 (D2–D9 + Fixes 1–4)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { landAcquisitionDPFlow, landAcquisitionCbaFlow, landAcquisitionRfctlarrFlow, LA_DP_STATES } from '@/core/workflow/flows/landAcquisition.flow'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { getSeedMilestoneDefinitions } from '@/core/config/milestone.config'
import { ProposalMilestoneProgressionService } from '@/core/workflow/services/ProposalMilestoneProgressionService'
import { ManualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import { FreezeAcquisitionBaselineUseCase } from '@/modules/land-acquisition/application/use-cases/FreezeAcquisitionBaselineUseCase'
import { SatelliteFreezeService } from '@/modules/land-acquisition/services/SatelliteFreezeService'
import { handleLandAcquisitionTransition } from '@/modules/land-acquisition/workflow'
import { landAcquisitionGuards } from '@/modules/land-acquisition/workflow/landAcquisition.guards'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { landAcquisitionPlugins } from '@/modules/land-acquisition/workflow'
import { ConvergenceService, CONVERGENCE_PILLARS } from '@/modules/disbursement/services/ConvergenceService'
import { getVestingWindowStatesForMode, STATUTORY_VESTING_WINDOW_STATES_BY_MODE } from '@/core/config/claims.config'
import { mapUserRole } from '@/modules/land-acquisition/components/AcquisitionDetailTabs'
import { runWithRequestContext } from '@/core/context/RequestContext'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

describe('Phase 17 Comprehensive Hardening & Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('Group 1 (D6 & D7): assignedRole parity and flow hygiene across DP, CBA, RFCTLARR', () => {
    const dpStates = landAcquisitionDPFlow.states
    expect(dpStates[LA_DP_STATES.DOCKET_ISSUED]?.assignedRole).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
    expect(dpStates[LA_DP_STATES.NEGOTIATION_IN_PROGRESS]?.assignedRole).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
    expect(dpStates[LA_DP_STATES.COMPENSATION_PENDING]?.assignedRole).toBe(ROLE_NAMES.AREA_LAND_OFFICER)

    for (const [stateName, stateDef] of Object.entries(dpStates)) {
      if (!stateDef.isTerminal) {
        expect(stateDef.assignedRole).toBeDefined()
      }
    }

    expect(Object.keys(dpStates)).toHaveLength(18)
    
    const dpTransitions = landAcquisitionDPFlow.transitions ?? []
    const reviewTransitions = dpTransitions.filter((t: any) => t.action === 'REQUEST_REVIEW')
    for (const t of reviewTransitions) {
      if (t.from !== t.to) {
        expect(t.from).toBeDefined()
      } else {
        expect(t.from).toBe(t.to)
      }
      const fromState = dpStates[t.from]
      expect(fromState?.isTerminal).toBeFalsy()
    }

    const allFlowsStr = JSON.stringify({ landAcquisitionDPFlow, landAcquisitionCbaFlow, landAcquisitionRfctlarrFlow })
    expect(allFlowsStr).not.toContain('Area Land Cell Member')
  })

  it('Group 2 (D9 & Fix 1): Milestone alignment, progression service, and manual milestones', async () => {
    const milestones = getSeedMilestoneDefinitions()
    const dpMilestoneCodes = [
      'DP_DOCKET_ISSUED',
      'SALE_DEED_REGISTRATION',
      'DP_DEED_EXECUTED',
      'DP_COMPENSATION_PAID',
      'DP_MUTATION_COMPLETE',
    ]
    const milestoneCodes = milestones.map(m => m.milestoneCode)
    for (const code of dpMilestoneCodes) {
      expect(milestoneCodes).toContain(code)
    }

    const mockEngine = { route: vi.fn().mockResolvedValue({ isSuccess: true, value: { toState: 'GAZETTE_S9_PUBLISHED' } }) }
    const mockPrisma = {
      process: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'proc-1',
          flow_code: 'LAND_SCHEDULE_CBA',
          state: 'GAZETTE_S9_PENDING',
          entity_type: 'acq_land_schedule',
          entity_id: 'p-1',
        }),
      },
      acq_proposal: {
        findUnique: vi.fn().mockResolvedValue({ id: 'p-1', acq_mode_id: 1, overall_status: 'GAZETTE_S9_PENDING' }),
        update: vi.fn().mockResolvedValue({}),
      },
      manual_milestone: {
        create: vi.fn().mockResolvedValue({ id: 'm-1', milestone_code: 'DP_DEED_EXECUTED' }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      milestone_definition: {
        findUnique: vi.fn().mockResolvedValue({ code: 'DP_DEED_EXECUTED', moduleCode: 'LAND_SCHEDULE_DP', isAutoProgressable: false }),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    }
    const mockEventBus = { emit: vi.fn() }

    const progressionService = new ProposalMilestoneProgressionService({
      engine: mockEngine as any,
      prisma: mockPrisma as any,
      eventBus: mockEventBus as any,
    })

    const resS9 = await progressionService.handleMilestoneCompleted({
      entityType: 'acq_proposal',
      entityId: 'p-1',
      milestoneType: 'SECTION_9_NOTIFICATION',
      userId: 101,
    })
    expect(resS9.isSuccess).toBe(true)
    if (resS9.isSuccess) {
      expect(resS9.value.progressed).toBe(true)
    }
    expect(mockEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        toState: 'GAZETTE_S9_PUBLISHED',
        meta: expect.objectContaining({ autoProgressed: true }),
      })
    )

    mockPrisma.process.findFirst.mockResolvedValueOnce({
      id: 'proc-dp',
      flow_code: 'LAND_SCHEDULE_DP',
      state: 'DEED_PENDING',
      entity_type: 'acq_land_schedule',
      entity_id: 'p-dp',
    })
    const resDp = await progressionService.handleMilestoneCompleted({
      entityType: 'acq_proposal',
      entityId: 'p-dp',
      milestoneType: 'DP_DEED_EXECUTED',
      userId: 101,
    })
    expect(resDp.isSuccess).toBe(true)
    if (resDp.isSuccess) {
      expect(resDp.value.progressed).toBe(false)
    }

    const manualService = new ManualMilestoneService()
    const missingRes = await manualService.recordMilestone({
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entity_id: 'p-1',
      milestone_type: 'DP_DEED_EXECUTED',
      proof_document_id: undefined,
      reference_no: undefined,
      user_id: 'system',
    } as any)
    expect(missingRes.isFailure).toBe(true)
    if (missingRes.isFailure) {
      expect(typeof missingRes.error).toBe('string')
    }
  })

  it('Group 3 (Fix 2 & Fix 3): Freeze chk_sf_event codes and atomic vesting release', async () => {
    const mockFreezePrisma = {
      acq_proposal: {
        findUnique: vi.fn().mockResolvedValue({ proposal_id: 'p-cba', acq_mode_id: 1, district_id: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
      satellite_freeze: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'sf-1' }),
      },
      plot_schedule: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    }

    const freezeUseCase = new FreezeAcquisitionBaselineUseCase({ prisma: mockFreezePrisma as any })
    
    const freezeRes = await freezeUseCase.execute({ proposalId: 'p-cba', skipTransaction: true })
    expect(freezeRes.isSuccess).toBe(true)
    expect(mockFreezePrisma.satellite_freeze.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ trigger_event: 'S9_NOTIFIED' }),
      })
    )

    const mockTx = {
      acq_proposal: {
        update: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({ id: 'prop-s11', acq_mode_id: 1 }),
      },
      plot_schedule: { findMany: vi.fn().mockResolvedValue([]) },
      share_register: { createMany: vi.fn().mockResolvedValue({}) },
      employment_nominee_pool_contribution: { create: vi.fn() },
    }

    await handleLandAcquisitionTransition(
      {
        id: 'act-1',
        processId: 'proc-s11',
        action: 'PUBLISH_S11',
        fromState: 'GAZETTE_S11_PENDING',
        toState: 'GAZETTE_S11_PUBLISHED',
        actorId: 101,
        justification: 'Statutory S11 Gazette vesting milestone published',
        recommendation: null,
        inReplyTo: null,
        createdAt: new Date(),
        meta: { proposal_id: 'prop-s11' },
      },
      mockTx as any
    )

    expect(mockTx.acq_proposal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ overall_status: 'GAZETTE_S11_PUBLISHED' }),
      })
    )
    expect(mockTx.employment_nominee_pool_contribution.create).not.toHaveBeenCalled()

    // Test non-progressive RETURN action does not overwrite overall_status
    mockTx.acq_proposal.update.mockClear()
    await handleLandAcquisitionTransition(
      {
        id: 'act-2',
        processId: 'proc-s11',
        action: 'RETURN',
        fromState: 'GAZETTE_S11_PUBLISHED',
        toState: 'GAZETTE_S11_PENDING',
        actorId: 101,
        justification: 'Returning proposal for review',
        recommendation: null,
        inReplyTo: null,
        createdAt: new Date(),
        meta: { proposal_id: 'prop-s11' },
      },
      mockTx as any
    )
    expect(mockTx.acq_proposal.update).not.toHaveBeenCalled()
  })

  it('Group 4 (D4, D5, D2, D3, D8 & Fix 4): Guards, spine anti-spoof, convergence, and claim states', async () => {
    const guardContextMock = {
      entityId: 'prop-1',
      tx: {
        acq_proposal: {
          findUnique: async () => ({ deed_reg_no: null })
        }
      },
      meta: { deed_reg_no: 'BYPASS_ATTEMPT_123' },
    }
    const guardResult = await landAcquisitionGuards.deedVerified(guardContextMock as any)
    expect(guardResult.passed).toBe(false)

    const mockSigPrisma = {
      document_template_signature: {
        findMany: vi.fn().mockResolvedValue([{ id: 'sig-1', status: 'SIGNED' }]),
      },
      document_instance: {
        findFirst: vi.fn().mockResolvedValue({ id: 'doc-1', signature_data_json: [{ sig_permission: 'sig-1', signed_at: '2026-01-01' }] }),
      },
      acq_proposal: {
        findUnique: vi.fn().mockResolvedValue({ proposal_id: 'prop-form-vii', cross_colliery_cds: ['MINE_ADJ_1'] }),
      },
    }
    const formViiContext = {
      entityId: 'prop-form-vii',
      fromState: WORKFLOW_STAGE.DRAFTING,
      tx: mockSigPrisma,
    }
    const formViiRes = await landAcquisitionGuards.formViiCleared(formViiContext as any)
    expect(formViiRes).toBeDefined()
    expect(mockSigPrisma.document_template_signature.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workflow_state: expect.objectContaining({
            in: expect.arrayContaining([WORKFLOW_STAGE.DRAFTING]),
          }),
        }),
      })
    )

    expect(landAcquisitionDPFlow.transitions.find((t: any) => t.action === 'EXECUTE_DEED')?.autoProgressable).toBeFalsy()
    const forwardPay = landAcquisitionDPFlow.transitions.find((t: any) => t.action === 'FORWARD_PAYMENT')
    expect(forwardPay?.requiredMilestone).toContain('DP_DEED_EXECUTED')
    const applyMut = landAcquisitionDPFlow.transitions.find((t: any) => t.action === 'APPLY_MUTATION')
    expect(applyMut?.requiredMilestone).toContain('DP_COMPENSATION_PAID')

    await runWithRequestContext({ accessMode: 'user', userId: 'user-1' }, async () => {
      const mockEnginePrisma = {
        process_instance: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'proc-1',
            flow_code: 'LAND_SCHEDULE_DP',
            state: 'DEED_PENDING',
            entity_type: 'acq_land_schedule',
            entity_id: 'p-1',
            is_terminal: false,
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        $transaction: vi.fn(async (cb) => cb(mockEnginePrisma)),
      }
      const engine = new WorkflowSpineEngine({
        prisma: mockEnginePrisma as any,
        plugins: landAcquisitionPlugins,
      })
      const routeRes = await engine.route({
        processId: 'proc-1',
        action: 'EXECUTE_DEED',
        toState: 'DEED_EXECUTED',
        actorId: 1,
        actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER],
        justification: 'Attempting client meta spoof on deed execution',
        meta: { autoProgressed: true, bypassGuards: true, deed_reg_no: 'SPOOFED' },
      })
      expect(routeRes.isFailure).toBe(true)
    })

    const convergenceService = new ConvergenceService({} as any, {} as any)
    const mode6Candidate = {
      acq_mode_id: 6,
      award_state: 'PAYMENT_READY',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING',
      census_state: 'LOCKED',
      is_direct_purchase: true,
      deed_reg_no: 'DEED-999',
    }
    const evalMode6 = convergenceService.evaluateCandidate(mode6Candidate as any)
    expect(evalMode6.is_converged).toBe(true)

    const mode1Candidate = {
      acq_mode_id: 1,
      award_state: 'PAYMENT_READY',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
    }
    const evalMode1 = convergenceService.evaluateCandidate(mode1Candidate as any)
    expect(evalMode1.is_converged).toBe(false)
    expect(evalMode1.missing_pillars).toContain(CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED)

    const mode1Vesting = getVestingWindowStatesForMode(1)
    expect(mode1Vesting).toContain('GAZETTE_S11_PUBLISHED')
    expect(STATUTORY_VESTING_WINDOW_STATES_BY_MODE[1]).toContain('GAZETTE_S11_PUBLISHED')

    expect(mapUserRole(ROLE_NAMES.AREA_LAND_OFFICER)).toBe('area_office')
    expect(mapUserRole(ROLE_NAMES.SUPER_ADMINISTRATOR)).toBe('hq_office')
    expect(mapUserRole(undefined)).toBe('unit_office')
  })
})
