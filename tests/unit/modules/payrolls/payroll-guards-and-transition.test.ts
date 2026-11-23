import { describe, it, expect, vi, beforeEach } from 'vitest'
import { payrollGuards } from '@/modules/payrolls/workflow/payroll.guards'
import {
  handlePayrollTransition,
  payrollPlugin,
  payrollDpPlugin,
} from '@/modules/payrolls/workflow'
import { PAYROLL_STATES } from '@/core/workflow/flows/payroll.flow'
import { PAYROLL_DP_STATES } from '@/core/workflow/flows/payrollDp.flow'
import type { GuardContext, WorkflowActionDTO } from '@/core/workflow/spine/types'

describe('Module 4: Compensation Payroll Workflow Guards & State Projection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('valuationReconciled Guard (BR-4 financial scrutiny)', () => {
    it('passes when skipValuationReconciliation or bypassGuards is provided in meta', async () => {
      const ctx1: GuardContext = {
        entityType: 'compensation_payroll',
        entityId: 'pay-1',
        flowCode: 'COMPENSATION_PAYROLL',
        fromState: 'AreaVetting',
        toState: 'HqVetting',
        actorId: 101,
        actorRoles: ['GeneralManager'],
        meta: { skipValuationReconciliation: true },
      }
      const res1 = await payrollGuards.valuationReconciled(ctx1)
      expect(res1.passed).toBe(true)

      const ctx2: GuardContext = {
        ...ctx1,
        meta: { bypassGuards: true },
      }
      const res2 = await payrollGuards.valuationReconciled(ctx2)
      expect(res2.passed).toBe(true)
    })

    it('passes when meta.valuationReconciled is explicitly true', async () => {
      const ctx: GuardContext = {
        entityType: 'compensation_payroll',
        entityId: 'pay-1',
        flowCode: 'COMPENSATION_PAYROLL',
        fromState: 'AreaVetting',
        toState: 'HqVetting',
        actorId: 101,
        actorRoles: ['GeneralManager'],
        meta: { valuationReconciled: true },
      }
      const res = await payrollGuards.valuationReconciled(ctx)
      expect(res.passed).toBe(true)
    })

    it('fails when meta.valuationReconciled is explicitly false', async () => {
      const ctx: GuardContext = {
        entityType: 'compensation_payroll',
        entityId: 'pay-1',
        flowCode: 'COMPENSATION_PAYROLL',
        fromState: 'AreaVetting',
        toState: 'HqVetting',
        actorId: 101,
        actorRoles: ['GeneralManager'],
        meta: { valuationReconciled: false },
      }
      const res = await payrollGuards.valuationReconciled(ctx)
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Valuation reconciliation mismatch')
    })

    it('reconciles using total_award on compensation_payroll_line from DB', async () => {
      const mockFindUnique = vi.fn().mockResolvedValue({
        id: 'pay-1',
        total_award: '1500000.00',
        compensation_payroll_line: [
          { total_award: '500000.00' },
          { total_award: '1000000.00' },
        ],
      })

      const mockTx = {
        compensation_payroll: {
          findUnique: mockFindUnique,
        },
      }

      const ctx: GuardContext = {
        entityType: 'compensation_payroll',
        entityId: 'pay-1',
        flowCode: 'COMPENSATION_PAYROLL',
        fromState: 'AreaVetting',
        toState: 'HqVetting',
        actorId: 101,
        actorRoles: ['GeneralManager'],
        tx: mockTx,
      }

      const res = await payrollGuards.valuationReconciled(ctx)
      expect(res.passed).toBe(true)
      expect(mockFindUnique).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        include: {
          compensation_payroll_line: {
            select: { total_award: true },
          },
        },
      })
    })

    it('fails with mismatch details when line items total_award sum does not match header total_award', async () => {
      const mockTx = {
        compensation_payroll: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-1',
            total_award: '2000000.00',
            compensation_payroll_line: [
              { total_award: '500000.00' },
              { total_award: '1000000.00' }, // Total sum = 1,500,000, mismatch by 500,000
            ],
          }),
        },
      }

      const ctx: GuardContext = {
        entityType: 'compensation_payroll',
        entityId: 'pay-1',
        flowCode: 'COMPENSATION_PAYROLL',
        fromState: 'AreaVetting',
        toState: 'HqVetting',
        actorId: 101,
        actorRoles: ['GeneralManager'],
        tx: mockTx,
      }

      const res = await payrollGuards.valuationReconciled(ctx)
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Valuation reconciliation mismatch: total line items sum (1500000.00) does not match payroll total_award (2000000.00)')
      expect(res.metadata).toEqual({
        linesSum: '1500000.00',
        totalAward: '2000000.00',
        difference: '500000.00',
      })
    })

    it('passes within the 0.01 tolerance for minor fractional rounding differences', async () => {
      const mockTx = {
        compensation_payroll: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-1',
            total_award: '1000.00',
            compensation_payroll_line: [
              { total_award: '1000.008' }, // Difference is 0.008 <= 0.01
            ],
          }),
        },
      }

      const ctx: GuardContext = {
        entityType: 'compensation_payroll',
        entityId: 'pay-1',
        flowCode: 'COMPENSATION_PAYROLL',
        fromState: 'AreaVetting',
        toState: 'HqVetting',
        actorId: 101,
        actorRoles: ['GeneralManager'],
        tx: mockTx,
      }

      const res = await payrollGuards.valuationReconciled(ctx)
      expect(res.passed).toBe(true)
    })
  })

  describe('handlePayrollTransition State Projection Hook', () => {
    it('synchronizes intermediate state (e.g. UnitSubmitted) to compensation_payroll table', async () => {
      const mockUpdate = vi.fn().mockResolvedValue({ id: 'pay-1' })
      const mockTx = {
        compensation_payroll: {
          update: mockUpdate,
        },
      }

      const actionDTO: WorkflowActionDTO = {
        id: 'act-1',
        processId: 'proc-1',
        action: 'submit_unit',
        fromState: PAYROLL_STATES.DRAFTING,
        toState: PAYROLL_STATES.UNIT_SUBMITTED,
        actorId: 42,
        justification: 'Completed unit review',
        recommendation: null,
        inReplyTo: null,
        meta: { payroll_id: 'pay-1' },
        createdAt: new Date(),
      }

      await handlePayrollTransition(actionDTO, mockTx)

      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: {
          state: PAYROLL_STATES.UNIT_SUBMITTED,
          updt_ts: expect.any(Date),
          updt_by: '42',
        },
      })
    })

    it('resolves entityId from process if meta does not contain payroll_id', async () => {
      const mockUpdate = vi.fn().mockResolvedValue({ id: 'pay-resolved' })
      const mockFindUniqueProcess = vi.fn().mockResolvedValue({ entity_id: 'pay-resolved' })

      const mockTx = {
        process: { findUnique: mockFindUniqueProcess },
        compensation_payroll: { update: mockUpdate },
      }

      const actionDTO: WorkflowActionDTO = {
        id: 'act-2',
        processId: 'proc-99',
        action: 'forward_area',
        fromState: PAYROLL_STATES.UNIT_SUBMITTED,
        toState: PAYROLL_STATES.AREA_VETTING,
        actorId: 77,
        justification: 'Vetted by Unit',
        recommendation: null,
        inReplyTo: null,
        meta: null,
        createdAt: new Date(),
      }

      await handlePayrollTransition(actionDTO, mockTx)

      expect(mockFindUniqueProcess).toHaveBeenCalledWith({
        where: { id: 'proc-99' },
        select: { entity_id: true },
      })
      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: 'pay-resolved' },
        data: {
          state: PAYROLL_STATES.AREA_VETTING,
          updt_ts: expect.any(Date),
          updt_by: '77',
        },
      })
    })

    it('handles AwardPublished terminal milestone, allocating award_no and updating publication metadata', async () => {
      const mockUpdate = vi.fn().mockResolvedValue({ id: 'pay-1' })
      const mockCreateMilestone = vi.fn().mockResolvedValue({ id: 'ms-1' })

      const mockTx = {
        compensation_payroll: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-1',
            proj_cd: 'PROJ-01',
            award_no: null,
            meta: null,
          }),
          update: mockUpdate,
        },
        manual_milestone: {
          create: mockCreateMilestone,
        },
      }

      const actionDTO: WorkflowActionDTO = {
        id: 'act-pub',
        processId: 'proc-1',
        action: 'publish_award',
        fromState: PAYROLL_STATES.CMD_SANCTION,
        toState: PAYROLL_STATES.AWARD_PUBLISHED,
        actorId: 10,
        justification: 'Award formally approved by CMD',
        recommendation: null,
        inReplyTo: null,
        meta: { payroll_id: 'pay-1' },
        createdAt: new Date(),
      }

      await handlePayrollTransition(actionDTO, mockTx)

      expect(mockUpdate).toHaveBeenCalled()
      const updateCall = mockUpdate.mock.calls[0][0]
      expect(updateCall.where).toEqual({ id: 'pay-1' })
      expect(updateCall.data.state).toBe(PAYROLL_STATES.AWARD_PUBLISHED)
      expect(updateCall.data.award_no).toMatch(/^AWD-PROJ-01-\d+$/)
      const parsedMeta = JSON.parse(updateCall.data.meta)
      expect(parsedMeta.award_publication.published_by).toBe('10')
      expect(parsedMeta.award_publication.award_no).toBe(updateCall.data.award_no)

      expect(mockCreateMilestone).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: 'compensation_payroll',
          entity_id: 'pay-1',
          milestone_type: 'AWARD_PUBLISHED',
          outcome: 'ACHIEVED',
          entry_by: '10',
        }),
      })
    })

    it('handles Direct Purchase PaymentReady terminal state', async () => {
      const mockUpdate = vi.fn().mockResolvedValue({ id: 'pay-dp-1' })
      const mockCreateMilestone = vi.fn().mockResolvedValue({ id: 'ms-dp-1' })

      const mockTx = {
        compensation_payroll: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-dp-1',
            proj_cd: 'PROJ-DP',
            meta: JSON.stringify({ previous: 'data' }),
          }),
          update: mockUpdate,
        },
        manual_milestone: {
          create: mockCreateMilestone,
        },
      }

      const actionDTO: WorkflowActionDTO = {
        id: 'act-dp-ready',
        processId: 'proc-dp',
        action: 'mark_payment_ready',
        fromState: PAYROLL_DP_STATES.SANCTION_APPROVED,
        toState: PAYROLL_DP_STATES.PAYMENT_READY,
        actorId: 25,
        justification: 'Registered Sale Deed executed',
        recommendation: null,
        inReplyTo: null,
        meta: { payroll_id: 'pay-dp-1' },
        createdAt: new Date(),
      }

      await handlePayrollTransition(actionDTO, mockTx)

      expect(mockUpdate).toHaveBeenCalled()
      const updateCall = mockUpdate.mock.calls[0][0]
      expect(updateCall.where).toEqual({ id: 'pay-dp-1' })
      expect(updateCall.data.state).toBe(PAYROLL_DP_STATES.PAYMENT_READY)
      const parsedMeta = JSON.parse(updateCall.data.meta)
      expect(parsedMeta.payment_ready.authorized_by).toBe('25')
      expect(parsedMeta.previous).toBe('data')

      expect(mockCreateMilestone).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: 'compensation_payroll',
          entity_id: 'pay-dp-1',
          milestone_type: 'PAYMENT_READY',
          outcome: 'ACHIEVED',
          entry_by: '25',
        }),
      })
    })

    it('handles Rejected state with rejection reason stamped in metadata and milestone', async () => {
      const mockUpdate = vi.fn().mockResolvedValue({ id: 'pay-rej-1' })
      const mockCreateMilestone = vi.fn().mockResolvedValue({ id: 'ms-rej' })

      const mockTx = {
        compensation_payroll: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-rej-1',
            meta: null,
          }),
          update: mockUpdate,
        },
        manual_milestone: {
          create: mockCreateMilestone,
        },
      }

      const actionDTO: WorkflowActionDTO = {
        id: 'act-rej',
        processId: 'proc-rej',
        action: 'REJECT',
        fromState: PAYROLL_STATES.AREA_VETTING,
        toState: PAYROLL_STATES.REJECTED,
        actorId: 99,
        justification: 'Title dispute pending in civil court',
        recommendation: null,
        inReplyTo: null,
        meta: { payroll_id: 'pay-rej-1' },
        createdAt: new Date(),
      }

      await handlePayrollTransition(actionDTO, mockTx)

      expect(mockUpdate).toHaveBeenCalled()
      const updateCall = mockUpdate.mock.calls[0][0]
      expect(updateCall.where).toEqual({ id: 'pay-rej-1' })
      expect(updateCall.data.state).toBe(PAYROLL_STATES.REJECTED)
      const parsedMeta = JSON.parse(updateCall.data.meta)
      expect(parsedMeta.rejection.rejected_by).toBe('99')
      expect(parsedMeta.rejection.justification).toBe('Title dispute pending in civil court')

      expect(mockCreateMilestone).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: 'compensation_payroll',
          entity_id: 'pay-rej-1',
          milestone_type: 'REJECTED',
          outcome: 'ACHIEVED',
          entry_by: '99',
        }),
      })
    })
  })

  describe('Plugin Export Contracts', () => {
    it('exports payrollPlugin configured with onTransition and COMPENSATION_PAYROLL flow', () => {
      expect(payrollPlugin.moduleCode).toBe('COMPENSATION_PAYROLL')
      expect(payrollPlugin.flowCode).toBe('COMPENSATION_PAYROLL')
      expect(typeof payrollPlugin.onTransition).toBe('function')
      expect(payrollPlugin.guards).toBe(payrollGuards)
    })

    it('exports payrollDpPlugin configured with onTransition and COMPENSATION_PAYROLL_DP flow', () => {
      expect(payrollDpPlugin.moduleCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(payrollDpPlugin.flowCode).toBe('COMPENSATION_PAYROLL_DP')
      expect(typeof payrollDpPlugin.onTransition).toBe('function')
      expect(payrollDpPlugin.guards).toBe(payrollGuards)
    })
  })
})
