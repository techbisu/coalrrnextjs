/**
 * tests/unit/workflow/payroll-dp-spine.test.ts
 *
 * Unit tests for Expedited Direct Purchase (DP - Mode 6) Compensation Payroll Workflow:
 * - Flow resolution: Mode 6 (DP) vs Mode 1 (CBA) / default
 * - State machine invariants: 5 states, initial & terminal definitions
 * - End-to-end forward progression: Drafting -> ApcVetting -> SanctionApproved -> PaymentReady
 * - Fail-closed guards: titleSearchCleared, apcMinutesAttached, deedExecuted
 * - Return transitions: ApcVetting -> Drafting, SanctionApproved -> ApcVetting
 * - Rejection transitions: ApcVetting -> Rejected, SanctionApproved -> Rejected
 * - AdvanceCompensationPayrollUseCase integration with DP mode
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ROLE_NAMES } from '@/core/config/rbac.config';
import { MODULE_CODES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { payrollFlow } from '@/core/workflow/flows/payroll.flow'
import { payrollDpFlow, PAYROLL_DP_STATES } from '@/core/workflow/flows/payrollDp.flow'
import { FLOWS, resolveFlow } from '@/core/workflow/spine/registry'
import { GUARDS, validateGuardsRegistered } from '@/core/workflow/spine/guards'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { AdvanceCompensationPayrollUseCase } from '@/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase'
import type { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository'

vi.mock('@/infrastructure/di/Container', async () => {
  const { Result } = await import('@/core')
  return {
    getChecklistStatusUseCase: {
      execute: vi.fn().mockResolvedValue(
        Result.ok({
          isCurrentStageComplete: true,
          currentStage: { code: 'INIT', label: 'Initiation', stepOrder: 1 },
          items: [],
        })
      ),
    },
  }
})

vi.mock('@/lib/db', () => ({
  db: {
    compensation_payroll: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => ({
        id: where?.id || where?.payroll_id || 'pay-dp-001',
        payroll_id: where?.payroll_id || where?.id || 'pay-dp-001',
        acq_mode_id: 6,
        acq_proposal: { acq_mode_id: 6 },
        status: 'DRAFT',
      })),
      findMany: vi.fn().mockResolvedValue([]),
    },
    entity_flag: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    manual_milestone: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue({
        entity_id: 'pay-dp-001',
        milestone_type: 'TITLE_SEARCH',
        outcome: 'COMPLETED',
      }),
    },
    payroll: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    rnr_payroll: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    checklist_submission: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    checklist_requirement_rule: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    checklist_entity_context: {
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
  },
}))

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []

  const client: any = {
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of processes.values()) {
          let match = true
          if (where.entity_type && p.entity_type !== where.entity_type) match = false
          if (where.entity_id && p.entity_id !== where.entity_id) match = false
          if (where.flow_code && p.flow_code !== where.flow_code) match = false
          if (match) return { ...p }
        }
        return null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const p = processes.get(where.id)
        return p ? { ...p } : null
      }),
      create: vi.fn(async ({ data }: any) => {
        const id = data.id ?? `proc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id,
          entity_type: data.entity_type,
          entity_id: data.entity_id,
          flow_code: data.flow_code,
          state: data.state,
          claimed_by: data.claimed_by ?? null,
          pending_review: data.pending_review ?? null,
          state_entered_at: new Date(),
          created_at: new Date(),
        }
        processes.set(id, record)
        return { ...record }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = processes.get(where.id)
        if (!p) throw new Error('Not found')
        const updated = {
          ...p,
          ...data,
        }
        processes.set(where.id, updated)
        return { ...updated }
      }),
    },
    workflow_action: {
      create: vi.fn(async ({ data }: any) => {
        const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id,
          process_id: data.process_id,
          action: data.action,
          from_state: data.from_state,
          to_state: data.to_state,
          actor_id: data.actor_id,
          justification: data.justification,
          recommendation: data.recommendation ?? null,
          in_reply_to: data.in_reply_to ?? null,
          meta: data.meta ?? {},
          created_at: new Date(),
        }
        actions.push(record)
        return { ...record }
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return actions.filter((a) => a.process_id === where.process_id)
      }),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async (strings: any, ...values: any[]) => {
      const id = values[0]
      if (id && processes.has(id)) {
        return [processes.get(id)]
      }
      for (const p of processes.values()) {
        if (p.id === id) return [p]
      }
      return []
    }),
    checklist_submission: {
      findMany: vi.fn(async () => []),
    },
    manual_milestone: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn().mockResolvedValue({
        entity_id: 'pay-dp-001',
        milestone_type: 'TITLE_SEARCH',
        outcome: 'COMPLETED',
      }),
    },
  }

  return { client, processes, actions }
}

describe('Direct Purchase Compensation Payroll (M4 DP) Workflow Specification', () => {
  it('resolves payrollDpFlow when acqModeId is DIRECT_PURCHASE (6)', () => {
    const resolved = resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL, {
      acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
    })
    expect(resolved).toBe(payrollDpFlow)
    expect(resolved.flowCode).toBe('COMPENSATION_PAYROLL_DP')
  })

  it('resolves payrollDpFlow when explicitly querying COMPENSATION_PAYROLL_DP', () => {
    const resolved = resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL_DP)
    expect(resolved).toBe(payrollDpFlow)
    expect(resolved.flowCode).toBe('COMPENSATION_PAYROLL_DP')
  })

  it('resolves standard statutory payrollFlow when acqModeId is CBA or omitted', () => {
    const cbaResolved = resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL, {
      acqModeId: ACQ_MODE_ID.CBA,
    })
    expect(cbaResolved).toBe(payrollFlow)
    expect(cbaResolved.flowCode).toBe('COMPENSATION_PAYROLL')

    const defaultResolved = resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL)
    expect(defaultResolved).toBe(payrollFlow)
  })

  it('verifies exact 5 states and terminal states in payrollDpFlow', () => {
    const stateKeys = Object.keys(payrollDpFlow.states)
    expect(stateKeys).toHaveLength(5)
    expect(stateKeys).toEqual(
      expect.arrayContaining([
        WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.DRAFTING,
        WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.APC_VETTING,
        WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.SANCTION_APPROVED,
        WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.PAYMENT_READY,
        WORKFLOW_STATES.COMPENSATION_PAYROLL_DP.REJECTED,
      ])
    )

    expect(payrollDpFlow.states[PAYROLL_DP_STATES.DRAFTING].isInitial).toBe(true)
    expect(payrollDpFlow.states[PAYROLL_DP_STATES.PAYMENT_READY].isTerminal).toBe(true)
    expect(payrollDpFlow.states[PAYROLL_DP_STATES.REJECTED].isTerminal).toBe(true)
  })

  it('passes boot-time guard registration validation', () => {
    expect(() => validateGuardsRegistered([payrollDpFlow])).not.toThrow()
    for (const transition of payrollDpFlow.transitions) {
      if (transition.guards) {
        for (const guard of transition.guards) {
          expect(GUARDS[guard], `Guard "${guard}" must exist in GUARDS map`).toBeDefined()
        }
      }
    }
  })
})

describe('WorkflowSpineEngine Forward, Return, and Rejection Execution for DP Payroll', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: { ...GUARDS, checklistComplete: vi.fn().mockResolvedValue({ passed: true }) },
      eventBus: { publish: vi.fn(async () => { }) },
    })
  })

  it('enforces fail-closed guard checks on forward progression', async () => {
    const processResult = await engine.createProcess({
      entityType: MODULE_CODES.COMPENSATION_PAYROLL,
      entityId: 'pay-dp-001',
      flowCode: 'COMPENSATION_PAYROLL_DP',
      initialState: PAYROLL_DP_STATES.DRAFTING,
    })
    expect(processResult.isSuccess).toBe(true)
    const processId = processResult.value!.id

    // 1. Drafting -> ApcVetting fails without titleSearchCleared
    const failStep1 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      actorId: 101,
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      justification: 'Attempting forward transition without title search clearance verification',
      meta: { titleSearchCleared: false, checklistComplete: true },
    })
    expect(failStep1.isFailure).toBe(true)
    expect(failStep1.error).toContain('titleSearchCleared')

    // 1b. Passes with titleSearchCleared and checklistComplete
    const passStep1 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      actorId: 101,
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      justification: 'Legal title clearance report verified by panel advocate and surveyor',
      meta: { titleSearchCleared: true, checklistComplete: true },
    })
    expect(passStep1.isSuccess).toBe(true)
    expect(passStep1.value!.toState).toBe(PAYROLL_DP_STATES.APC_VETTING)

    // 2. ApcVetting -> SanctionApproved fails without apcMinutesAttached
    const failStep2 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.SANCTION_APPROVED,
      actorId: 102,
      actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'Attempting GM sanction without attached APC minutes resolution',
      meta: { apcMinutesAttached: false, checklistComplete: true },
    })
    expect(failStep2.isFailure).toBe(true)
    expect(failStep2.error).toContain('apcMinutesAttached')

    // 2b. Passes with apcMinutesAttached
    const passStep2 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.SANCTION_APPROVED,
      actorId: 102,
      actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'Area Purchase Committee meeting conducted and minutes resolution approved',
      meta: { apcMinutesAttached: true, checklistComplete: true },
    })
    expect(passStep2.isSuccess).toBe(true)
    expect(passStep2.value!.toState).toBe(PAYROLL_DP_STATES.SANCTION_APPROVED)

    // 3. SanctionApproved -> PaymentReady fails without deedExecuted
    const failStep3 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.PAYMENT_READY,
      actorId: 103,
      actorRoles: [ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'Attempting payment ready disbursal prior to deed registration execution',
      meta: { deedExecuted: false, checklistComplete: true },
    })
    expect(failStep3.isFailure).toBe(true)
    expect(failStep3.error).toContain('deedExecuted')

    // 3b. Passes with deedExecuted to terminal PaymentReady
    const passStep3 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.PAYMENT_READY,
      actorId: 103,
      actorRoles: [ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'Sale deed executed and registered at Sub-Registrar office, ready for disbursal',
      meta: { deedExecuted: true, checklistComplete: true },
    })
    expect(passStep3.isSuccess).toBe(true)
    expect(passStep3.value!.toState).toBe(PAYROLL_DP_STATES.PAYMENT_READY)
  }, 25000)

  it('supports return transitions from ApcVetting and SanctionApproved', async () => {
    const processResult = await engine.createProcess({
      entityType: MODULE_CODES.COMPENSATION_PAYROLL,
      entityId: 'pay-dp-002',
      flowCode: 'COMPENSATION_PAYROLL_DP',
      initialState: PAYROLL_DP_STATES.DRAFTING,
    })
    const processId = processResult.value!.id

    // Forward to ApcVetting
    await engine.route({
      processId,
      action: 'submit_apc',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      actorId: 101,
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      justification: 'Forwarding to APC vetting with title search report verified and certified',
      meta: { titleSearchCleared: true, checklistComplete: true },
    })

    // Return to Drafting
    const returnToDraft = await engine.route({
      processId,
      action: 'RETURN',
      toState: PAYROLL_DP_STATES.DRAFTING,
      actorId: 102,
      actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER],
      justification: 'Discrepancy identified in khatiyan share breakdown, returning for drafting recalculation',
    })
    expect(returnToDraft.isSuccess).toBe(true)
    expect(returnToDraft.value!.toState).toBe(PAYROLL_DP_STATES.DRAFTING)

    // Forward again to ApcVetting and then to SanctionApproved
    await engine.route({
      processId,
      action: 'submit_apc',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      actorId: 101,
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      justification: 'Re-submitting to APC vetting after rectifying khatiyan share calculations',
      meta: { titleSearchCleared: true, checklistComplete: true },
    })

    await engine.route({
      processId,
      action: 'approve_apc',
      toState: PAYROLL_DP_STATES.SANCTION_APPROVED,
      actorId: 102,
      actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'APC rates and minutes approved, forwarding for GM sanction confirmation',
      meta: { apcMinutesAttached: true, checklistComplete: true },
    })

    // Return from SanctionApproved to ApcVetting
    const returnToApc = await engine.route({
      processId,
      action: 'RETURN',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      actorId: 103,
      actorRoles: [ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'GM review requires committee clarification regarding tree valuation component',
    })
    expect(returnToApc.isSuccess).toBe(true)
    expect(returnToApc.value!.toState).toBe(PAYROLL_DP_STATES.APC_VETTING)
  }, 25000)

  it('supports rejection transitions to terminal Rejected state', async () => {
    const processResult = await engine.createProcess({
      entityType: MODULE_CODES.COMPENSATION_PAYROLL,
      entityId: 'pay-dp-003',
      flowCode: 'COMPENSATION_PAYROLL_DP',
      initialState: PAYROLL_DP_STATES.DRAFTING,
    })
    const processId = processResult.value!.id

    // Forward to ApcVetting
    await engine.route({
      processId,
      action: 'submit_apc',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      actorId: 101,
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      justification: 'Submitting proposal to APC with completed title search and encumbrance check',
      meta: { titleSearchCleared: true, checklistComplete: true },
    })

    // Reject from ApcVetting
    const rejectResult = await engine.route({
      processId,
      action: 'REJECT',
      toState: PAYROLL_DP_STATES.REJECTED,
      actorId: 102,
      actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER],
      justification: 'Direct purchase proposal rejected due to irreconcilable ownership dispute',
    })
    expect(rejectResult.isSuccess).toBe(true)
    expect(rejectResult.value!.toState).toBe(PAYROLL_DP_STATES.REJECTED)
  }, 25000)
})

describe('AdvanceCompensationPayrollUseCase with Direct Purchase Lifecycle', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockPayrollRepo: IPayrollsRepository
  let updatedPayrollState: { id: string; state: string; meta?: any; award_no?: string } | null = null

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    updatedPayrollState = null

    mockPayrollRepo = {
      findAllPayrollsWithDetails: vi.fn(),
      findProjectById: vi.fn(),
      createPayroll: vi.fn(),
      findPayrollByIdWithDetails: vi.fn(),
      findPayrollById: vi.fn(async (id: string): Promise<PayrollHeader | null> => {
        return {
          id,
          payroll_code: 'PAY-DP-2026-001',
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          multiplication_factor: '1.0',
          is_s14_agreed: true,
          state: PAYROLL_DP_STATES.DRAFTING,
          landowner_count: 3,
          total_award: '1500000.00',
          meta: JSON.stringify({ acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE }),
        }
      }),
      updatePayrollFactor: vi.fn(),
      createPayrollLine: vi.fn(),
      findPayrollLines: vi.fn(),
      updatePayrollTotals: vi.fn(),
      updatePayrollState: vi.fn(async (id: string, state: string, meta?: any, award_no?: string) => {
        updatedPayrollState = { id, state, meta, award_no }
        return {} as any
      }),
      deletePayrollLine: vi.fn(),
      findEligibleShares: vi.fn(),
      checkDoubleAward: vi.fn(),
      allocateAwardNo: vi.fn(async () => 'AWD-NOT-USED-IN-DP'),
      findRateConfig: vi.fn(),
      createClaimWindowDeadline: vi.fn(),
      findPlotSchedule: vi.fn(),
    }
  })

  it('skips 4-signature statutory anti-dup check and creates process under COMPENSATION_PAYROLL_DP', async () => {
    const useCase = new AdvanceCompensationPayrollUseCase({
      engine: new WorkflowSpineEngine({
        prisma: mockPrisma.client,
        flows: FLOWS as any,
        guards: GUARDS,
        eventBus: { publish: vi.fn(async () => { }) },
      }),
      payrollRepo: mockPayrollRepo,
    })

    const result = await useCase.execute({
      payrollId: 'payroll-dp-100',
      action: 'FORWARD',
      toState: PAYROLL_DP_STATES.APC_VETTING,
      user: {
        id: 1,
        roles: [ROLE_NAMES.UNIT_SURVEYOR],
        permissions: ['payroll.advance'],
      },
      justification: 'Advancing direct purchase payroll to Area Purchase Committee vetting stage',
      meta: {
        titleSearchCleared: true,
        checklistComplete: true,
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(PAYROLL_DP_STATES.APC_VETTING)

    // Process was created under COMPENSATION_PAYROLL_DP flow code
    const createdProc = Array.from(mockPrisma.processes.values())[0]
    expect(createdProc.flow_code).toBe('COMPENSATION_PAYROLL_DP')
    expect(createdProc.state).toBe(PAYROLL_DP_STATES.APC_VETTING)
  })

  it('completes terminal transition to PaymentReady without allocating statutory award_no', async () => {
    const spineEngine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: { publish: vi.fn(async () => { }) },
    })

    // Pre-create process at SanctionApproved
    await spineEngine.createProcess({
      entityType: MODULE_CODES.COMPENSATION_PAYROLL,
      entityId: 'payroll-dp-200',
      flowCode: 'COMPENSATION_PAYROLL_DP',
      initialState: PAYROLL_DP_STATES.SANCTION_APPROVED,
    })

    const useCase = new AdvanceCompensationPayrollUseCase({
      engine: spineEngine,
      payrollRepo: mockPayrollRepo,
    })

    const result = await useCase.execute({
      payrollId: 'payroll-dp-200',
      action: 'mark_payment_ready',
      toState: PAYROLL_DP_STATES.PAYMENT_READY,
      user: {
        id: 2,
        roles: [ROLE_NAMES.AREA_FINANCE_MANAGER, ROLE_NAMES.AREA_GENERAL_MANAGER],
        permissions: ['payroll.advance'],
      },
      justification: 'Sale deed successfully registered, marking direct purchase payment ready for disbursal',
      meta: {
        deedExecuted: true,
        checklistComplete: true,
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(PAYROLL_DP_STATES.PAYMENT_READY)

    // Verify statutory allocateAwardNo was NOT called
    expect(mockPayrollRepo.allocateAwardNo).not.toHaveBeenCalled()

    // Verify projection state was updated to PaymentReady
    expect(updatedPayrollState).not.toBeNull()
    expect(updatedPayrollState?.state).toBe(PAYROLL_DP_STATES.PAYMENT_READY)
    expect(updatedPayrollState?.meta?.payment_ready).toBeDefined()
  })
})
