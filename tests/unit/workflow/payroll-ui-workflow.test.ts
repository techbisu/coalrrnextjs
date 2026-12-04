/**
 * tests/unit/workflow/payroll-ui-workflow.test.ts
 *
 * Unit tests verifying UI/UX workflow integration for Module 4 (Compensation Payroll):
 * 1. WorkflowHeaderService resolves COMPENSATION_PAYROLL_DP flow and state metadata without collision
 * 2. TransitionRouter resolves DP forward, return, and reject transitions with correct desk candidates
 * 3. Timeline progressive step ordering matches COMPENSATION_PAYROLL_DP (4 stages) vs COMPENSATION_PAYROLL (7 stages)
 * 4. StateBadge metadata supports DP states (ApcVetting, SanctionApproved, PaymentReady, Rejected)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ROLE_NAMES } from '@/core/config/rbac.config';
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { PAYROLL_DP_STATES, payrollDpFlow } from '@/core/workflow/flows/payrollDp.flow'
import { PAYROLL_STATES, payrollFlow } from '@/core/workflow/flows/payroll.flow'
import { FLOWS } from '@/core/workflow/spine/registry'
import { WorkflowHeaderService } from '@/core/workflow/services/WorkflowHeaderService'
import { TransitionRouter, roleTier } from '@/core/workflow/services/TransitionRouter'
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService'
import { DEFAULT_STATE_META } from '@/shared/components/coalrr/StateBadge'
import { resolveTierForRole } from '@/core/config/workflow-mapping.config'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(),
    },
    compensation_payroll: {
      findUnique: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    workflow_action: {
      findFirst: vi.fn(),
    },
    role: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    model_has_role: {
      findMany: vi.fn(),
    },
    user_org_scope: {
      findMany: vi.fn(),
    },
    timeline_event: {
      findMany: vi.fn(),
    },
  },
}))

describe('Module 4 Workflow UI/UX Integration (Direct Purchase & Statutory)', { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. WorkflowHeaderService - DP Flow & State Metadata Resolution', () => {
    const service = new WorkflowHeaderService()

    it('resolves COMPENSATION_PAYROLL_DP without state-name collision when proc.flow_code is present', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        id: 'proc-dp-001',
        flow_code: 'COMPENSATION_PAYROLL_DP',
        state: PAYROLL_DP_STATES.DRAFTING,
        state_entered_at: new Date('2026-11-17T10:00:00Z'),
        claimed_by: null,
      } as any)

      vi.mocked(db.workflow_action.findFirst).mockResolvedValue(null)

      const summary = await service.getHeaderSummary(
        CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        'payroll-dp-001'
      )

      expect(summary.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(summary.currentState.stateCode).toBe(PAYROLL_DP_STATES.DRAFTING)
      expect(summary.currentState.label).toBe('Draft Compensation Roll (Direct Purchase)')
      expect(summary.currentState.phaseCategory).toBe('initial')
      expect(summary.currentState.color).toContain('bg-muted-100')
    })

    it('resolves ApcVetting with amber review badge and AreaRevenueOfficer desk', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        id: 'proc-dp-002',
        flow_code: 'COMPENSATION_PAYROLL_DP',
        state: PAYROLL_DP_STATES.APC_VETTING,
        state_entered_at: new Date('2026-11-17T11:00:00Z'),
        claimed_by: 42,
      } as any)

      vi.mocked(db.user.findUnique).mockResolvedValueOnce({
        user_id: 42,
        name: 'Officer Rajesh Kumar',
      } as any)

      vi.mocked(db.workflow_action.findFirst).mockResolvedValue(null)

      const summary = await service.getHeaderSummary(
        CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        'payroll-dp-002'
      )

      expect(summary.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(summary.currentState.stateCode).toBe('APC_VETTING')
      expect(summary.currentState.label).toBe('Area Purchase Committee (APC) Vetting')
      expect(summary.currentState.phaseCategory).toBe('vetting')
      expect(summary.currentState.color).toContain('bg-warning-100')
      expect(summary.holder.desks).toContain(ROLE_NAMES.AREA_LAND_OFFICER)
      expect(summary.claim?.isClaimed).toBe(true)
      expect(summary.claim?.claimedBy).toBe(42)
      expect(summary.claim?.claimantName).toBe('Officer Rajesh Kumar')
    })

    it('resolves SanctionApproved with emerald badge and GeneralManager desk', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        id: 'proc-dp-003',
        flow_code: 'COMPENSATION_PAYROLL_DP',
        state: PAYROLL_DP_STATES.SANCTION_APPROVED,
        state_entered_at: new Date('2026-11-17T12:00:00Z'),
        claimed_by: null,
      } as any)

      vi.mocked(db.workflow_action.findFirst).mockResolvedValue(null)

      const summary = await service.getHeaderSummary(
        CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        'payroll-dp-003'
      )

      expect(summary.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(summary.currentState.stateCode).toBe('SANCTION_APPROVED')
      expect(summary.currentState.label).toBe('General Manager Sanction Approved')
      expect(summary.currentState.phaseCategory).toBe('approved')
      expect(summary.currentState.color).toContain('bg-success-100')
      expect(summary.holder.desks).toContain(ROLE_NAMES.AREA_GENERAL_MANAGER)
    })

    it('resolves PaymentReady terminal disbursal state with emerald badge', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        id: 'proc-dp-004',
        flow_code: 'COMPENSATION_PAYROLL_DP',
        state: PAYROLL_DP_STATES.PAYMENT_READY,
        state_entered_at: new Date('2026-11-17T13:00:00Z'),
        claimed_by: null,
      } as any)

      vi.mocked(db.workflow_action.findFirst).mockResolvedValue(null)

      const summary = await service.getHeaderSummary(
        CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        'payroll-dp-004'
      )

      expect(summary.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(summary.currentState.stateCode).toBe('PAYMENT_READY')
      expect(summary.currentState.label).toBe('Payment Ready (AFM Disbursal Authorization)')
      expect(summary.currentState.phaseCategory).toBe('disbursement')
      expect(summary.currentState.color).toContain('bg-success-100')
      expect(summary.holder.desks).toContain(ROLE_NAMES.AREA_FINANCE_MANAGER)
    })

    it('resolves Rejected state with rose badge', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        id: 'proc-dp-005',
        flow_code: 'COMPENSATION_PAYROLL_DP',
        state: PAYROLL_DP_STATES.REJECTED,
        state_entered_at: new Date('2026-11-17T14:00:00Z'),
        claimed_by: null,
      } as any)

      vi.mocked(db.workflow_action.findFirst).mockResolvedValue(null)

      const summary = await service.getHeaderSummary(
        CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        'payroll-dp-005'
      )

      expect(summary.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(summary.currentState.stateCode).toBe('REJECTED')
      expect(summary.currentState.label).toBe('Direct Purchase Payroll Rejected')
      expect(summary.currentState.phaseCategory).toBe('rejected')
      expect(summary.currentState.color).toContain('bg-destructive-100')
    })

    it('resolves DP flow from DB record if process record is not yet created', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce(null)
      vi.mocked(db.compensation_payroll.findUnique).mockResolvedValueOnce({
        id: 'payroll-dp-new',
        acq_mode_id: BigInt(6),
        acq_proposal: null,
      } as any)

      const summary = await service.getHeaderSummary(
        CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        'payroll-dp-new'
      )

      expect(summary.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(summary.currentState.label).toBe('Draft Compensation Roll (Direct Purchase)')
    })
  })

  describe('2. TransitionRouter - DP Forward, Return & Candidate Resolution', () => {
    const router = new TransitionRouter()

    it('resolves correct tier permissions for all DP operational roles', async () => {
      expect(resolveTierForRole(ROLE_NAMES.UNIT_SURVEYOR)).toBe('unit')
      expect(resolveTierForRole(ROLE_NAMES.AREA_LAND_OFFICER)).toBe('area')
      expect(resolveTierForRole(ROLE_NAMES.AREA_GENERAL_MANAGER)).toBe('area')
      expect(resolveTierForRole(ROLE_NAMES.AREA_FINANCE_MANAGER)).toBe('area')

      await expect(roleTier(ROLE_NAMES.UNIT_SURVEYOR)).resolves.toBe('unit')
      await expect(roleTier(ROLE_NAMES.AREA_LAND_OFFICER)).resolves.toBe('area')
      await expect(roleTier(ROLE_NAMES.AREA_GENERAL_MANAGER)).resolves.toBe('area')
      await expect(roleTier(ROLE_NAMES.AREA_FINANCE_MANAGER)).resolves.toBe('area')
    })

    it('resolves route for forward transition from Drafting to ApcVetting', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        flow_code: 'COMPENSATION_PAYROLL_DP',
      } as any)

      vi.mocked(db.compensation_payroll.findUnique).mockResolvedValueOnce({
        id: 'payroll-1',
        acq_proposal: { area_cd: 'AREA-01', mine_cd: 'MINE-01', cross_colliery_cds: [] },
      } as any)

      vi.mocked(db.role.findMany).mockResolvedValue([])
      vi.mocked(db.model_has_role.findMany).mockResolvedValue([
        {
          model_id: 101,
          role: { name: 'Area Revenue Officer' },
        },
      ] as any)

      vi.mocked(db.user_org_scope.findMany).mockResolvedValue([
        {
          user_id: 101,
          scope_level: 'AREA',
          area_cd: 'AREA-01',
          mine_cd: null,
          user: { user_id: 101, name: 'ARO Officer', email: 'aro@coal.gov.in' },
        },
      ] as any)

      vi.mocked(db.user.findMany).mockResolvedValue([
        { user_id: 101, name: 'ARO Officer', email: 'aro@coal.gov.in' },
      ] as any)

      const route = await router.resolveRoute({
        entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entityId: 'payroll-1',
        targetStateOrPhase: PAYROLL_DP_STATES.APC_VETTING,
        intent: 'forward',
        actorUserId: 101,
      })

      expect(route.machineCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(route.targetState).toBe('APC_VETTING')
      expect(route.desks[0].role).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
      expect(route.desks[0].scope.level).toBe('AREA')
      expect(route.desks[0].assignees.length).toBeGreaterThan(0)
      expect(route.desks[0].assignees[0].name).toBe('ARO Officer')
    })

    it('resolves route for forward transition from ApcVetting to SanctionApproved', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        flow_code: 'COMPENSATION_PAYROLL_DP',
      } as any)

      vi.mocked(db.compensation_payroll.findUnique).mockResolvedValueOnce({
        id: 'payroll-2',
        acq_proposal: { area_cd: 'AREA-01', mine_cd: 'MINE-01', cross_colliery_cds: [] },
      } as any)

      vi.mocked(db.role.findMany).mockResolvedValue([])
      vi.mocked(db.model_has_role.findMany).mockResolvedValue([
        {
          model_id: 201,
          role: { name: 'Area General Manager' },
        },
      ] as any)

      vi.mocked(db.user_org_scope.findMany).mockResolvedValue([
        {
          user_id: 201,
          scope_level: 'AREA',
          area_cd: 'AREA-01',
          mine_cd: null,
          user: { user_id: 201, name: 'GM Coal Field', email: 'gm@coal.gov.in' },
        },
      ] as any)

      vi.mocked(db.user.findMany).mockResolvedValue([
        { user_id: 201, name: 'GM Coal Field', email: 'gm@coal.gov.in' },
      ] as any)

      const route = await router.resolveRoute({
        entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entityId: 'payroll-2',
        targetStateOrPhase: PAYROLL_DP_STATES.SANCTION_APPROVED,
        intent: 'forward',
        actorUserId: 201,
      })

      expect(route.machineCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(route.targetState).toBe('SANCTION_APPROVED')
      expect(route.desks[0].role).toBe(ROLE_NAMES.AREA_GENERAL_MANAGER)
      expect(route.desks[0].scope.level).toBe('AREA')
      expect(route.desks[0].assignees[0].name).toBe('GM Coal Field')
    })

    it('resolves return route from SanctionApproved back to ApcVetting', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValueOnce({
        id: 'proc-ret-1',
        flow_code: 'COMPENSATION_PAYROLL_DP',
      } as any)

      vi.mocked(db.timeline_event.findMany).mockResolvedValue([
        {
          to_phase: PAYROLL_DP_STATES.APC_VETTING,
          actor_user_id: 101,
          actor_role: ROLE_NAMES.AREA_LAND_OFFICER,
        },
      ] as any)

      vi.mocked(db.compensation_payroll.findUnique).mockResolvedValueOnce({
        id: 'payroll-ret-1',
        acq_proposal: { area_cd: 'AREA-01', mine_cd: 'MINE-01', cross_colliery_cds: [] },
      } as any)

      vi.mocked(db.role.findMany).mockResolvedValue([])
      vi.mocked(db.model_has_role.findMany).mockResolvedValue([
        {
          model_id: 101,
          role: { name: 'Area Revenue Officer' },
        },
      ] as any)

      vi.mocked(db.user_org_scope.findMany).mockResolvedValue([
        {
          user_id: 101,
          scope_level: 'AREA',
          area_cd: 'AREA-01',
          mine_cd: null,
          user: { user_id: 101, name: 'ARO Officer', email: 'aro@coal.gov.in' },
        },
      ] as any)

      vi.mocked(db.user.findMany).mockResolvedValue([
        { user_id: 101, name: 'ARO Officer', email: 'aro@coal.gov.in' },
      ] as any)

      const route = await router.resolveReturnRoute({
        entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        entityId: 'payroll-ret-1',
        targetStateOrPhase: PAYROLL_DP_STATES.APC_VETTING,
        actorUserId: 201,
      })

      expect(route.machineCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(route.targetState).toBe('APC_VETTING')
      expect(route.scopeMode).toBe('RETURN')
    })

    it('confirms PaymentReady has isTerminal: true with 0 forward transitions', () => {
      const stateDef = payrollDpFlow.states[PAYROLL_DP_STATES.PAYMENT_READY]
      expect(stateDef.isTerminal).toBe(true)

      const outbound = payrollDpFlow.transitions.filter(
        (t) => t.from === PAYROLL_DP_STATES.PAYMENT_READY
      )
      expect(outbound.length).toBe(0)
    })
  })

  describe('3. Timeline Progressive Step Ordering: DP (4 steps) vs CBA (7 steps)', () => {
    it('returns exactly 4 progressive happy-path steps for COMPENSATION_PAYROLL_DP', async () => {
      const states = await ConfigCacheService.getWorkflowMachineStates('COMPENSATION_PAYROLL_DP')

      // 5 states in machine definition
      expect(states.length).toBe(5)

      // Progressive staircase filters out failure/rejection terminal states
      const progressive = states.filter((s) => !s.state_code.toLowerCase().includes('reject'))
      expect(progressive.length).toBe(4)

      const stateCodes = progressive.map((s) => s.state_code)
      expect(stateCodes).toEqual([
        PAYROLL_DP_STATES.DRAFTING,
        PAYROLL_DP_STATES.APC_VETTING,
        PAYROLL_DP_STATES.SANCTION_APPROVED,
        PAYROLL_DP_STATES.PAYMENT_READY,
      ])
    })

    it('returns exactly 7 progressive happy-path steps for statutory COMPENSATION_PAYROLL', async () => {
      const states = await ConfigCacheService.getWorkflowMachineStates('COMPENSATION_PAYROLL')

      // 8 states in statutory machine definition
      expect(states.length).toBe(8)

      // Progressive staircase filters out failure/rejection terminal states
      const progressive = states.filter((s) => !s.state_code.toLowerCase().includes('reject'))
      expect(progressive.length).toBe(7)

      const stateCodes = progressive.map((s) => s.state_code)
      expect(stateCodes).toEqual([
        PAYROLL_STATES.DRAFTING,
        PAYROLL_STATES.UNIT_SUBMITTED,
        PAYROLL_STATES.AREA_VETTING,
        PAYROLL_STATES.HQ_VETTING,
        PAYROLL_STATES.DIRECTOR_CONSENT,
        PAYROLL_STATES.CMD_SANCTION,
        PAYROLL_STATES.AWARD_PUBLISHED,
      ])
    })
  })

  describe('4. StateBadge Metadata - Clean Presentation for DP States', () => {
    it('contains clean labels, icons and badge styling for DP states', () => {
      expect(DEFAULT_STATE_META.APC_VETTING).toBeDefined()
      expect(DEFAULT_STATE_META.APC_VETTING.label).toBe('APC Vetting')
      expect(DEFAULT_STATE_META.APC_VETTING.color).toContain('bg-warning-100')

      expect(DEFAULT_STATE_META.SANCTION_APPROVED).toBeDefined()
      expect(DEFAULT_STATE_META.SANCTION_APPROVED.label).toBe('Sanction Approved')
      expect(DEFAULT_STATE_META.SANCTION_APPROVED.color).toContain('bg-success-100')

      expect(DEFAULT_STATE_META.PAYMENT_READY).toBeDefined()
      expect(DEFAULT_STATE_META.PAYMENT_READY.label).toBe('Payment Ready')
      expect(DEFAULT_STATE_META.PAYMENT_READY.color).toContain('bg-success-100')

      expect(DEFAULT_STATE_META.REJECTED).toBeDefined()
      expect(DEFAULT_STATE_META.REJECTED.label).toBe('Rejected')
      expect(DEFAULT_STATE_META.REJECTED.color).toContain('bg-destructive-100')
    })
  })
})
