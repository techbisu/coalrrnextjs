import { describe, it, expect, vi, beforeEach } from 'vitest'
import PizZip from 'pizzip'
import { createHash } from 'crypto'
import { ProposalMilestoneProgressionService } from '@/core/workflow/services/ProposalMilestoneProgressionService'
import { SealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { normalizeCheckableEntityType } from '@/core/config/module-codes.config'

describe('Apex Approval, Dossier ZIP Guarantee, and Milestone Progression Suite', () => {
  describe('Task 3: Milestone Progression for Compensation & R&R Payrolls', () => {
    it('progresses COMPENSATION_PAYROLL from CmdSanction to AwardPublished on CMD_SANCTION', async () => {
      const mockEngine = {
        route: vi.fn(async ({ action, toState }) => {
          return { isSuccess: true, value: { action, toState } }
        }),
      }

      const mockDb = {
        process: {
          findFirst: vi.fn(async () => ({
            id: 'proc-pay-1',
            flow_code: 'COMPENSATION_PAYROLL',
            state: WORKFLOW_STATES.COMPENSATION_PAYROLL.CMD_SANCTION,
          })),
        },
      }

      const mockEventBus = {
        publish: vi.fn(async () => {}),
      }

      const service = new ProposalMilestoneProgressionService({
        engine: mockEngine as any,
        prisma: mockDb as any,
        eventBus: mockEventBus as any,
      })

      const res = await service.handleMilestoneCompleted({
        entityType: 'compensation_payroll',
        entityId: 'pay-123',
        milestoneType: 'CMD_SANCTION',
        referenceNo: 'CMD/SANCTION/2026/001',
        userId: 101,
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value?.progressed).toBe(true)
      expect(res.value?.toState).toBe(WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED)
      expect(mockEngine.route).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-pay-1',
          action: 'publish_award',
          toState: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED,
        })
      )
    })

    it('progresses RNR_PAYROLL from CmdSanction to RnRAwardApproved on CMD_SANCTION', async () => {
      const mockEngine = {
        route: vi.fn(async ({ action, toState }) => {
          return { isSuccess: true, value: { action, toState } }
        }),
      }

      const mockDb = {
        process: {
          findFirst: vi.fn(async () => ({
            id: 'proc-rnr-1',
            flow_code: 'RNR_PAYROLL',
            state: WORKFLOW_STATES.RNR_PAYROLL.CMD_SANCTION,
          })),
        },
      }

      const mockEventBus = {
        publish: vi.fn(async () => {}),
      }

      const service = new ProposalMilestoneProgressionService({
        engine: mockEngine as any,
        prisma: mockDb as any,
        eventBus: mockEventBus as any,
      })

      const res = await service.handleMilestoneCompleted({
        entityType: 'rnr_payroll',
        entityId: 'rnr-456',
        milestoneType: 'CMD_SANCTION',
        referenceNo: 'CMD/RNR/SANCTION/2026/002',
        userId: 101,
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value?.progressed).toBe(true)
      expect(res.value?.toState).toBe(WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED)
      expect(mockEngine.route).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-rnr-1',
          action: 'approve_award',
          toState: WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED,
        })
      )
    })
  })

  describe('Task 3: Milestone entity type normalization for route handlers', () => {
    it('normalizes both proposal and acq_land_schedule to canonical acq_land_schedule', () => {
      expect(normalizeCheckableEntityType('proposal')).toBe('acq_land_schedule')
      expect(normalizeCheckableEntityType('acq_proposal')).toBe('acq_land_schedule')
      expect(normalizeCheckableEntityType('acq_land_schedule')).toBe('acq_land_schedule')
      expect(normalizeCheckableEntityType('compensation_payroll')).toBe('compensation_payroll')
      expect(normalizeCheckableEntityType('rnr_payroll')).toBe('rnr_payroll')
    })
  })
})
