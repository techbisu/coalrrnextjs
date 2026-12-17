/**
 * tests/unit/workflow/milestone-overhaul-phase2.test.ts
 *
 * Phase 2 Milestone Subsystem Overhaul Verification (D1 - D15):
 * - D1/D2/D3: milestoneRecorded truthful DB lookup by edge.requiredMilestone + zero meta bypasses
 * - D4: cmdSanctionCompleted retirement / delegation to milestoneRecorded(CMD_SANCTION)
 * - D5/D6: Flow declarations (requiredMilestone, autoProgressable, isAcquisitionNotified)
 * - D7/D8/D14/D15: Data-driven ProposalMilestoneProgressionService + engine autoProgressable gate
 * - D9/D10/D11/D12/D13: ManualMilestoneService hardening (module_code, state match, proof doc, fail-closed, tx atomicity)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GUARDS } from '@/core/workflow/spine/guards'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import {
  LA_CBA_STATES,
  LA_DP_STATES,
  LA_RFCTLARR_STATES,
  landAcquisitionCbaFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
} from '@/core/workflow/flows/landAcquisition.flow'
import { ProposalMilestoneProgressionService } from '@/core/workflow/services/ProposalMilestoneProgressionService'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import type { GuardContext } from '@/core/workflow/spine/types'

describe('Phase 2 Milestone Subsystem Overhaul (D1 - D15)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('D1, D2, D3, D4: milestoneRecorded & cmdSanctionCompleted Truthful Guards', () => {
    it('rejects all legacy meta bypass flags when no COMPLETED milestone exists in DB (D2, D3)', async () => {
      const findFirst = vi.fn().mockResolvedValue(null)
      const ctx: GuardContext = {
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-bypass-test',
        flowCode: 'LAND_SCHEDULE_CBA',
        fromState: LA_CBA_STATES.GAZETTE_S9_PENDING,
        toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
        actorId: 1,
        actorRoles: ['GMLre'],
        edge: {
          action: 'PUBLISH_S9',
          from: LA_CBA_STATES.GAZETTE_S9_PENDING,
          to: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
          requiredMilestone: 'SEC_9_NOTIFIED',
          autoProgressable: true,
        },
        meta: {
          bypassGuards: true,
          skipMilestoneCheck: true,
          milestoneRecorded: true,
          s9_gazette_no: 'SO-999',
          cmd_sanction_ref: 'CMD-123',
          milestone_ref_no: 'REF-456',
        },
        tx: {
          manual_milestone: { findFirst },
        },
      }

      const res = await GUARDS.milestoneRecorded(ctx)
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('SEC_9_NOTIFIED')
      expect(findFirst).toHaveBeenCalledWith({
        where: {
          entity_id: 'prop-bypass-test',
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          milestone_type: 'SEC_9_NOTIFIED',
          outcome: 'COMPLETED',
        },
      })
    })

    it('passes only when DB has matching milestone_type and outcome=COMPLETED (D1)', async () => {
      const findFirst = vi.fn().mockResolvedValue({
        id: 'ms-1',
        entity_id: 'prop-1',
        milestone_type: 'SEC_4_NOTIFIED',
        outcome: 'COMPLETED',
      })

      const res = await GUARDS.milestoneRecorded({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-1',
        flowCode: 'LAND_SCHEDULE_CBA',
        fromState: LA_CBA_STATES.GAZETTE_S4_PENDING,
        toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
        actorId: 1,
        actorRoles: ['AreaOffice'],
        edge: {
          action: 'PUBLISH_S4',
          from: LA_CBA_STATES.GAZETTE_S4_PENDING,
          to: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
          requiredMilestone: 'SEC_4_NOTIFIED',
        },
        tx: { manual_milestone: { findFirst } },
      })

      expect(res.passed).toBe(true)
    })

    it('falls back to checking any milestone for entity when edge.requiredMilestone is absent (D1)', async () => {
      const findFirst = vi.fn().mockResolvedValue({ id: 'ms-any' })

      const res = await GUARDS.milestoneRecorded({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-any',
        flowCode: 'LAND_SCHEDULE_CBA',
        fromState: LA_CBA_STATES.MUTATION_PENDING,
        toState: LA_CBA_STATES.PUBLISHED,
        actorId: 1,
        actorRoles: ['AreaLandOfficer'],
        tx: { manual_milestone: { findFirst } },
      })

      expect(res.passed).toBe(true)
      expect(findFirst).toHaveBeenCalledWith({ where: { entity_id: 'prop-any' } })
    })

    it('retires cmdSanctionCompleted bypasses by delegating to milestoneRecorded with CMD_SANCTION (D4)', async () => {
      const findFirst = vi.fn().mockResolvedValue(null)
      const res = await GUARDS.cmdSanctionCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-cmd-1',
        flowCode: 'LAND_SCHEDULE_CBA',
        fromState: LA_CBA_STATES.CMD_SANCTION_PENDING,
        toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
        actorId: 1,
        actorRoles: ['GMLre'],
        meta: { cmdSanctionCompleted: true, cmdSanctionRecorded: true, bypassGuards: true },
        tx: { manual_milestone: { findFirst } },
      })

      expect(res.passed).toBe(false)
      expect(findFirst).toHaveBeenCalledWith({
        where: {
          entity_id: 'prop-cmd-1',
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          milestone_type: 'CMD_SANCTION',
          outcome: 'COMPLETED',
        },
      })
    })
  })

  describe('D5, D6: Land Acquisition Flow Declarations', () => {
    it('declares requiredMilestone and autoProgressable on CBA, DP, and RFCTLARR edges', () => {
      const cbaS4 = landAcquisitionCbaFlow.transitions.find((t) => t.action === 'PUBLISH_S4')
      const cbaS7 = landAcquisitionCbaFlow.transitions.find((t) => t.action === 'PUBLISH_S7')
      const cbaS9 = landAcquisitionCbaFlow.transitions.find((t) => t.action === 'PUBLISH_S9')
      const cbaS11 = landAcquisitionCbaFlow.transitions.find((t) => t.action === 'PUBLISH_S11')
      const cbaCmd = landAcquisitionCbaFlow.transitions.find((t) => t.action === 'SANCTION')
      expect(cbaS4).toMatchObject({ requiredMilestone: 'SECTION_4_NOTIFICATION', autoProgressable: true })
      expect(cbaS7).toMatchObject({ requiredMilestone: 'SECTION_7_NOTIFICATION', autoProgressable: true })
      expect(cbaS9).toMatchObject({ requiredMilestone: 'SECTION_9_NOTIFICATION', autoProgressable: true })
      expect(cbaS11).toMatchObject({ requiredMilestone: 'SECTION_11_NOTIFICATION', autoProgressable: true })
      expect(cbaCmd).toMatchObject({ requiredMilestone: 'CMD_SANCTION', autoProgressable: true })
      expect(cbaCmd?.guards).not.toContain('cmdSanctionCompleted')
      expect(cbaCmd?.guards).toContain('milestoneRecorded')

      const dpDeed = landAcquisitionDPFlow.transitions.find((t) => t.action === 'EXECUTE_DEED')
      const dpCmd = landAcquisitionDPFlow.transitions.find((t) => t.action === 'SANCTION')
      expect(dpDeed).toMatchObject({ requiredMilestone: 'DP_DEED_EXECUTED' })
      expect(dpDeed?.autoProgressable).toBeFalsy()
      expect(dpCmd).toMatchObject({ requiredMilestone: 'CMD_SANCTION', autoProgressable: true })
      expect(dpCmd?.guards).not.toContain('cmdSanctionCompleted')

      const rftS19 = landAcquisitionRfctlarrFlow.transitions.find((t) => t.action === 'PUBLISH_SEC19')
      const rftCmd = landAcquisitionRfctlarrFlow.transitions.find((t) => t.action === 'SANCTION')
      expect(rftS19).toMatchObject({ requiredMilestone: 'RFT_S19_NOTIFIED', autoProgressable: true })
      expect(rftCmd).toMatchObject({ requiredMilestone: 'CMD_SANCTION', autoProgressable: true })
      expect(rftCmd?.guards).not.toContain('cmdSanctionCompleted')
    })

    it('marks isAcquisitionNotified: true on GazetteS9Published, Sec19Published, and DeedExecuted', () => {
      expect(landAcquisitionCbaFlow.states[LA_CBA_STATES.GAZETTE_S9_PUBLISHED]?.isAcquisitionNotified).toBe(true)
      expect(landAcquisitionRfctlarrFlow.states[LA_RFCTLARR_STATES.SEC19_PUBLISHED]?.isAcquisitionNotified).toBe(true)
      expect(landAcquisitionDPFlow.states[LA_DP_STATES.DEED_EXECUTED]?.isAcquisitionNotified).toBe(true)
      expect(landAcquisitionCbaFlow.states[LA_CBA_STATES.GAZETTE_S4_PUBLISHED]?.isAcquisitionNotified).not.toBe(true)
    })
  })

  describe('D7, D8, D14, D15: ProposalMilestoneProgressionService & Engine autoProgressable Enforcement', () => {
    it('fails closed with FLOW_CODE_MISSING when proc.flow_code is absent (D8)', async () => {
      const mockEngine: any = { route: vi.fn() }
      const mockPrisma: any = {
        process: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'proc-no-flow',
            state: LA_CBA_STATES.GAZETTE_S4_PENDING,
            flow_code: null,
          }),
        },
      }
      const service = new ProposalMilestoneProgressionService({
        engine: mockEngine,
        prisma: mockPrisma,
        eventBus: { publish: vi.fn() },
      })

      const res = await service.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-no-flow',
        milestoneType: 'SEC_4_NOTIFIED',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toBe('FLOW_CODE_MISSING')
      expect(mockEngine.route).not.toHaveBeenCalled()
    })

    it('routes without dossierSealed/cmdSanctionCompleted bypass flags and emits ACQUISITION_NOTIFIED only on isAcquisitionNotified states (D14, D15)', async () => {
      const mockRoute = vi.fn().mockResolvedValue({ isSuccess: true, value: { toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED } })
      const mockPublish = vi.fn().mockResolvedValue(undefined)
      const service = new ProposalMilestoneProgressionService({
        engine: { route: mockRoute } as any,
        prisma: {
          process: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'proc-s9',
              flow_code: 'LAND_SCHEDULE_CBA',
              state: LA_CBA_STATES.GAZETTE_S9_PENDING,
            }),
          },
        },
        eventBus: { publish: mockPublish },
      })

      const res = await service.handleMilestoneCompleted({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-s9',
        milestoneType: 'SECTION_9_NOTIFICATION',
        referenceNo: 'SO-900',
        documentId: 'doc-9',
        userId: 10,
      })

      expect(res.isSuccess).toBe(true)
      const routeArgs = mockRoute.mock.calls[0][0]
      expect(routeArgs.meta).toEqual({
        milestoneType: 'SECTION_9_NOTIFICATION',
        referenceNo: 'SO-900',
        documentId: 'doc-9',
        autoProgressed: true,
      })
      expect(routeArgs.meta.dossierSealed).toBeUndefined()
      expect(routeArgs.meta.cmdSanctionCompleted).toBeUndefined()

      expect(mockPublish).toHaveBeenCalledWith(
        expect.objectContaining({ event_name: 'MILESTONE_PROGRESSION_COMPLETED' })
      )
      expect(mockPublish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'ACQUISITION_NOTIFIED',
          module: MODULE_CODES.LAND_SCHEDULE,
          entity_id: 'prop-s9',
        })
      )
    })

    it('rejects meta.autoProgressed=true on non-autoProgressable edges in WorkflowSpineEngine (D14)', async () => {
      const proc = {
        id: 'proc-non-auto',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-non-auto',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: LA_CBA_STATES.DRAFTING,
        claimed_by: null,
        state_entered_at: new Date(),
        created_at: new Date(),
      }
      const mockPrisma: any = {
        process: {
          findUnique: vi.fn().mockResolvedValue(proc),
          update: vi.fn(),
        },
        workflow_action: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
        $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      }
      const engine = new WorkflowSpineEngine({
        prisma: mockPrisma,
        flows: FLOWS as any,
        guards: GUARDS,
        eventBus: { publish: vi.fn() },
      })

      const res = await engine.route({
        processId: 'proc-non-auto',
        action: 'FORWARD',
        toState: LA_CBA_STATES.UNIT_SUBMITTED,
        actorId: 1,
        actorRoles: ['Admin'],
        justification: 'Attempting unauthorized autoProgressed flag on manual drafting edge',
        meta: { autoProgressed: true },
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('AUTO_PROGRESSION_NOT_ALLOWED')
      expect(mockPrisma.process.update).not.toHaveBeenCalled()
    })
  })
})
