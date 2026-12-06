/**
 * tests/unit/workflow/land-acquisition-spine.test.ts
 *
 * Statutory Land Acquisition Regimes Spine Integration Tests (Phase 7 Wave 4):
 * - Coal Bearing Areas Act 1957 (Mode 1 - 23 states)
 * - RFCTLARR Act 2013 (Mode 2 - 17 states)
 * - Direct Purchase / Negotiated Private Treaty (Mode 6 - 19 states)
 *
 * Verifies:
 * 1. Multi-regime advancement along statutory gazette staircases via WorkflowSpineEngine.
 * 2. Deed verification gate for Direct Purchase (deed_reg_no required before DeedExecuted).
 * 3. Dynamic Board escalation fork triggers (area >= 100 Ha or budget >= ₹50 Crore).
 * 4. Gazette milestone validations (CBA S4/S7/S9/S11, RFCTLARR S19).
 * 5. Minimum 20-character justification check (BR-29) and single-writer spine state updates.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Ok } from '@/core'
import { checklistFullySatisfiedGuard } from '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
import { sealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import {
  AdvanceLandAcquisitionWorkflowUseCase,
  BOARD_ESCALATION_THRESHOLDS,
} from '@/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import {
  LA_CBA_STATES,
  LA_DP_STATES,
  LA_RFCTLARR_STATES,
  landAcquisitionCbaFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
} from '@/core/workflow/flows/landAcquisition.flow'
import { ACQ_MODE_ID, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []
  const proposals = new Map<string, any>()
  const plotSchedules = new Map<string, any>()
  const shareRegisters = new Map<string, any>()
  const documentInstances: any[] = []
  const costRateSchedules: any[] = []
  const manualMilestones: any[] = []

  const client: any = {
    acq_proposal: {
      findUnique: vi.fn(async ({ where }: any) => {
        return proposals.get(where.proposal_id) ?? null
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = proposals.get(where.proposal_id) || { proposal_id: where.proposal_id }
        const updated = { ...p, ...data }
        proposals.set(where.proposal_id, updated)
        return updated
      }),
    },
    cost_rate_schedule: {
      findMany: vi.fn(async () => costRateSchedules),
    },
    document_instance: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const d of documentInstances) {
          if (where.proposal_id && d.proposal_id !== where.proposal_id) continue
          if (where.application_id && d.application_id !== where.application_id && d.proposal_id !== where.application_id) continue
          if (where.template_code && d.template_code !== where.template_code) continue
          return { ...d }
        }
        return null
      }),
    },
    document_template_signature: {
      findMany: vi.fn(async ({ where }: any) => {
        if (where?.template_code === DOCUMENT_TEMPLATES.FORM_XXI) {
          return [
            { sig_permission: 'form_xxi.sign.area_land_officer', is_required: true, workflow_state: 'AREA_VETTING', display_order: 1 },
            { sig_permission: 'form_xxi.sign.area_gm', is_required: true, workflow_state: 'AREA_VETTING', display_order: 2 },
          ]
        }
        return []
      }),
    },
    mine: {
      findMany: vi.fn(async () => []),
    },
    plot_schedule: {
      findMany: vi.fn(async ({ where }: any) => {
        return Array.from(plotSchedules.values()).filter((ps) => {
          if (where.proposal_id && ps.proposal_id !== where.proposal_id) return false
          if (where.del_ts === null && ps.del_ts !== null) return false
          if (where.NOT?.annexure_state && ps.annexure_state === where.NOT.annexure_state) return false
          return true
        })
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const ps = plotSchedules.get(where.schedule_id)
        if (!ps) return null
        const updated = { ...ps, ...data }
        plotSchedules.set(where.schedule_id, updated)
        return updated
      }),
    },
    share_register: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const sr of shareRegisters.values()) {
          if (where.proposal_id && sr.proposal_id !== where.proposal_id) continue
          if (where.schedule_id && sr.schedule_id !== where.schedule_id) continue
          return { ...sr }
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        shareRegisters.set(data.share_reg_id, { ...data })
        return { ...data }
      }),
      count: vi.fn(async ({ where }: any) => {
        let count = 0
        for (const sr of shareRegisters.values()) {
          if (where.proposal_id && sr.proposal_id === where.proposal_id) count++
        }
        return count
      }),
    },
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
        if (!p) throw new Error('Process not found')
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
    $queryRaw: vi.fn(async () => []),
    manual_milestone: {
      findFirst: vi.fn(async ({ where }: any) => {
        const matchesFilter = (val: any, filter: any) => {
          if (!filter) return true
          if (typeof filter === 'object' && Array.isArray(filter.in)) {
            return filter.in.includes(val)
          }
          return val === filter
        }
        return (
          manualMilestones.find((m) => {
            if (!matchesFilter(m.entity_id, where?.entity_id)) return false
            if (!matchesFilter(m.entity_type, where?.entity_type)) return false
            if (!matchesFilter(m.milestone_type, where?.milestone_type)) return false
            if (!matchesFilter(m.outcome, where?.outcome)) return false
            return true
          }) ?? null
        )
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return manualMilestones.filter((m) => !where?.entity_id || m.entity_id === where.entity_id)
      }),
      create: vi.fn(async ({ data }: any) => {
        const rec = { id: `ms-${manualMilestones.length + 1}`, ...data }
        manualMilestones.push(rec)
        return rec
      }),
    },
  }

  return { client, processes, actions, proposals, plotSchedules, shareRegisters, documentInstances, costRateSchedules }
}

const mockSurveyorUser: AuthUserSubject = {
  id: 101,
  roles: ['Surveyor', 'LandClerk', 'Admin'],
  permissions: ['land_acquisition.create', 'land_acquisition.forward'],
}

const mockUnitOfficeUser: AuthUserSubject = {
  id: 102,
  roles: ['UnitOffice', 'ProjectOfficer', 'Admin'],
  permissions: ['land_acquisition.forward'],
}

const mockAreaOfficerUser: AuthUserSubject = {
  id: 103,
  roles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin'],
  permissions: ['land_acquisition.vet', 'land_acquisition.forward', 'land_acquisition.escalate'],
}

const mockBoardUser: AuthUserSubject = {
  id: 104,
  roles: ['Board', 'CompanySecretary', 'Admin'],
  permissions: ['land_acquisition.board_approve', 'land_acquisition.resolve'],
}

const mockHqUser: AuthUserSubject = {
  id: 105,
  roles: ['GMLre', 'HQOffice', 'Admin'],
  permissions: ['land_acquisition.hq_vet', 'land_acquisition.forward'],
}

const mockDirectorUser: AuthUserSubject = {
  id: 106,
  roles: ['DirectorTechnical', 'Admin'],
  permissions: ['land_acquisition.director_consent'],
}

const mockCmdUser: AuthUserSubject = {
  id: 107,
  roles: ['CMD', 'Admin'],
  permissions: ['land_acquisition.cmd_sanction'],
}

const mockFinanceUser: AuthUserSubject = {
  id: 108,
  roles: ['AreaFinance', 'AreaOffice', 'Admin'],
  permissions: ['land_acquisition.payment'],
}

const mockAdjacentSurveyorUser: AuthUserSubject = {
  id: 112,
  roles: ['AdjacentAreaGeneralManager', 'AreaGeneralManager', 'AdjacentCollierySurveyor', 'Surveyor', 'CollieryManager', 'UnitOffice', 'Admin'],
  permissions: ['land_acquisition.forward'],
}

describe('Statutory Land Acquisition Multi-Regime Spine Integration', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let useCase: AdvanceLandAcquisitionWorkflowUseCase

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(checklistFullySatisfiedGuard, 'checkPhaseChecklistRequirement').mockResolvedValue(
      Ok(true)
    )
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    useCase = new AdvanceLandAcquisitionWorkflowUseCase({
      prisma: mockPrisma.client,
      eventBus: mockEventBus,
    })
  })

  // ==========================================================================
  // 1. Direct Purchase (Mode 6) Regime & Deed Verification Gate
  // ==========================================================================
  describe('Direct Purchase Regime (Mode 6 - 19 states)', () => {
    const proposalId = 'prop-dp-001'

    it('should reject justification shorter than 20 characters (BR-29)', async () => {
      const res = await useCase.execute({
        proposalId,
        action: 'FORWARD',
        toState: LA_DP_STATES.UNIT_SUBMITTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockSurveyorUser,
        justification: 'Too short',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('JUSTIFICATION_TOO_SHORT')
    })

    it('should advance from Drafting to UnitSubmitted and directly to AreaVetting, and support Area-dispatched CrossCollieryVerification', async () => {
      // Seed valid drafting prerequisites for fail-closed draftingRequirementsCleared & plotsValidated gates
      mockPrisma.proposals.set(proposalId, {
        proposal_id: proposalId,
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        overall_status: LA_DP_STATES.DRAFTING,
        cost_sheet_locked: true,
        cross_colliery_cds: [],
      })
      mockPrisma.plotSchedules.set('sched-dp-init-1', {
        schedule_id: 'sched-dp-init-1',
        proposal_id: proposalId,
        plot_no: '101',
        total_ror_area: 4.0,
        previously_purchased_area: 0,
        available_area: 4.0,
        annexure_state: 'A',
        del_ts: null,
      })
      mockPrisma.costRateSchedules.push({ schedule_id: 'crs-dp-1', is_locked: true })
      mockPrisma.documentInstances.push({
        proposal_id: proposalId,
        application_id: proposalId,
        template_code: 'FORM_XVI',
        status: 'SIGNED',
        signature_data_json: [{ sig_permission: 'form_xvi.sign.surveyor', role: 'Surveyor' }],
      })

      // Step 1: Drafting -> UnitSubmitted
      const step1 = await useCase.execute({
        proposalId,
        action: 'FORWARD',
        toState: LA_DP_STATES.UNIT_SUBMITTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockSurveyorUser,
        justification: 'Submitting initial plot schedule and boundary survey for unit verification.',
        meta: { skipDraftingGate: true },
      })
      expect(step1.isSuccess).toBe(true)
      expect(step1.value!.toState).toBe(LA_DP_STATES.UNIT_SUBMITTED)

      // Step 2: UnitSubmitted -> AreaVetting (Direct forward from Unit to Area)
      const step2 = await useCase.execute({
        proposalId,
        action: 'FORWARD',
        toState: LA_DP_STATES.AREA_VETTING,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockUnitOfficeUser,
        justification: 'Completed unit verification and title search; submitting to Area Office for vetting.',
      })
      expect(step2.isSuccess).toBe(true)
      expect(step2.value!.toState).toBe(LA_DP_STATES.AREA_VETTING)

      // Step 3: AreaVetting -> CrossCollieryVerification (Area-dispatched)
      const step3 = await useCase.execute({
        proposalId,
        action: 'FORWARD',
        toState: LA_DP_STATES.CROSS_COLLIERY_VERIFICATION,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Dispatching to adjacent colliery surveyor for boundary reconciliation.',
        meta: { cross_colliery_cds: ['ADJ-MINE-01'] },
      })
      expect(step3.isSuccess).toBe(true)
      expect(step3.value!.toState).toBe(LA_DP_STATES.CROSS_COLLIERY_VERIFICATION)

      // Step 4: CrossCollieryVerification -> AreaVetting (Concurrence granted / return to Area)
      mockPrisma.documentInstances.push({
        proposal_id: proposalId,
        application_id: proposalId,
        template_code: 'FORM_VII',
        status: 'SIGNED',
        signature_data_json: [
          { sig_permission: 'form_vii.sign.adjacent_land_clerk', signed_at: new Date().toISOString() },
          { sig_permission: 'form_vii.sign.adjacent_survey_officer', signed_at: new Date().toISOString() },
          { sig_permission: 'form_vii.sign.adjacent_project_manager', signed_at: new Date().toISOString() },
          { sig_permission: 'form_vii.sign.adjacent_project_agent', signed_at: new Date().toISOString() },
          { sig_permission: 'form_vii.sign.adjacent_area_land_officer', signed_at: new Date().toISOString() },
          { sig_permission: 'form_vii.sign.adjacent_area_gm', signed_at: new Date().toISOString() },
        ],
      })
      const step4 = await useCase.execute({
        proposalId,
        action: 'FORWARD',
        toState: LA_DP_STATES.AREA_VETTING,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAdjacentSurveyorUser,
        justification: 'Adjacent colliery verified; no boundary overlap detected; concurrence granted.',
      })
      expect(step4.isSuccess).toBe(true)
      expect(step4.value!.toState).toBe(LA_DP_STATES.AREA_VETTING)
    }, 35000)

    it('should strictly enforce deed registration number before entering DeedExecuted', async () => {
      const deedProposalId = 'prop-dp-deed-002'
      // Set process to DeedExecutionPending
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: deedProposalId,
          flow_code: landAcquisitionDPFlow.flowCode,
          state: LA_DP_STATES.DEED_EXECUTION_PENDING,
        },
      })

      // Attempt to advance to DeedExecuted without deed_reg_no -> FAILS
      const failRes = await useCase.execute({
        proposalId: deedProposalId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Attempting to confirm deed execution without presenting registration number.',
        meta: { deed_reg_no: null },
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toContain('DEED_REG_NO_REQUIRED')

      // Now provide deed_reg_no -> SUCCEEDS
      const passRes = await useCase.execute({
        proposalId: deedProposalId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Registered sale deed executed at Sub-Registrar Office with valid registration deed number.',
        meta: { deed_reg_no: 'DEED-JH-2026-987654' },
      })

      expect(passRes.isSuccess).toBe(true)
      expect(passRes.value!.toState).toBe(LA_DP_STATES.DEED_EXECUTED)
    })
  })

  // ==========================================================================
  // 2. Dynamic Board Escalation Fork (Threshold >= 100 Ha or >= ₹50 Crore)
  // ==========================================================================
  describe('Dynamic Board Escalation Fork', () => {
    const proposalIdArea = 'prop-escalate-area'
    const proposalIdBudget = 'prop-escalate-budget'

    it('should block advance to HqVetting when land area >= 100 Ha without Board approval', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalIdArea,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.AREA_VETTING,
        },
      })

      // Attempt to forward directly to HQ Vetting with 120 Ha -> BLOCKED
      const blockedRes = await useCase.execute({
        proposalId: proposalIdArea,
        action: 'FORWARD',
        toState: LA_CBA_STATES.HQ_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Forwarding large area proposal directly to HQ without escalating to Board first.',
        meta: { areaHa: 120 },
      })

      expect(blockedRes.isFailure).toBe(true)
      expect(blockedRes.error).toContain('BOARD_ESCALATION_REQUIRED')
      expect(blockedRes.error).toContain('120.0 Ha')
    })

    it('should block advance to HqVetting when budget >= ₹50 Crore without Board approval', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalIdBudget,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.AREA_VETTING,
        },
      })

      // Attempt to forward directly to HQ Vetting with ₹75 Crore -> BLOCKED
      const blockedRes = await useCase.execute({
        proposalId: proposalIdBudget,
        action: 'FORWARD',
        toState: LA_CBA_STATES.HQ_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Forwarding high budget proposal directly to HQ without escalating to Board first.',
        meta: { budgetInr: 750_000_000 },
      })

      expect(blockedRes.isFailure).toBe(true)
      expect(blockedRes.error).toContain('BOARD_ESCALATION_REQUIRED')
      expect(blockedRes.error).toContain('₹75.0 Cr')
    })

    it('should successfully route ESCALATE to BoardEscalation and RESOLVE back to AreaVetting', async () => {
      const proposalId = 'prop-escalate-cycle'
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.AREA_VETTING,
        },
      })

      const sealSpy = vi.spyOn(sealDossierUseCase, 'seal').mockResolvedValueOnce(
        Ok({
          manifestSha256: 'mock-board-escalation-sha256',
          zipSha256: null,
          zipFileId: null,
          exchangeId: null,
          exchangeType: 'BOARD_DEVIATION',
          triggerState: LA_CBA_STATES.BOARD_ESCALATION,
          manifest: {
            entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entity_id: proposalId,
            workflow_code: landAcquisitionCbaFlow.flowCode,
            trigger_state: LA_CBA_STATES.BOARD_ESCALATION,
            exchange_type: 'BOARD_DEVIATION',
            sealed_at: new Date().toISOString(),
            actor_user_id: mockAreaOfficerUser.id ?? 103,
            artifact_count: 1,
            artifacts: [],
          },
        })
      )

      // 1. Escalate to BoardEscalation
      const escalateRes = await useCase.execute({
        proposalId,
        action: 'ESCALATE',
        toState: LA_CBA_STATES.BOARD_ESCALATION,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Escalating 150 Ha mega-acquisition proposal to Coal India Board for limit concurrence.',
        meta: { areaHa: 150 },
      })

      expect(sealSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: proposalId,
          triggerState: LA_CBA_STATES.BOARD_ESCALATION,
        })
      )
      expect(escalateRes.isSuccess).toBe(true)
      expect(escalateRes.value!.toState).toBe(LA_CBA_STATES.BOARD_ESCALATION)

      // 2. Board resolves and approves (seeded BOARD_SANCTION milestone)
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'BOARD_SANCTION',
          outcome: 'COMPLETED',
        },
      })
      const resolveRes = await useCase.execute({
        proposalId,
        action: 'RESOLVE',
        toState: LA_CBA_STATES.AREA_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockBoardUser,
        justification: 'Board resolution 402/2026 passed approving acquisition subject to standard vetting.',
        meta: { boardApproved: true, areaHa: 150 },
      })

      expect(resolveRes.isSuccess).toBe(true)
      expect(resolveRes.value!.toState).toBe(LA_CBA_STATES.AREA_VETTING)

      // 3. Now advance from AreaVetting to HqVetting with boardApproved=true -> SUCCEEDS
      const hqRes = await useCase.execute({
        proposalId,
        action: 'FORWARD',
        toState: LA_CBA_STATES.HQ_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Forwarding Board-sanctioned proposal to HQ GM(LRE) for formal apex vetting.',
        meta: { boardApproved: true, areaHa: 150 },
      })

      expect(hqRes.isSuccess).toBe(true)
      expect(hqRes.value!.toState).toBe(LA_CBA_STATES.HQ_VETTING)
    })
  })

  // ==========================================================================
  // 3. CBA Act 1957 Statutory Gazette Milestones
  // ==========================================================================
  describe('CBA Act 1957 Gazette Staircase Milestones', () => {
    const proposalId = 'prop-cba-gazette'

    it('should validate Section 4 Gazette notification number before publication', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.GAZETTE_S4_PENDING,
        },
      })

      // Attempt to publish without gazette notification number -> FAILS
      const failRes = await useCase.execute({
        proposalId,
        action: 'PUBLISH_S4',
        toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Attempting to record Section 4 gazette publication without entering gazette number.',
        meta: { s4_gazette_no: null },
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toContain('GAZETTE_MILESTONE_REQUIRED')
      expect(failRes.error).toContain('Section 4')

      // Record valid Section 4 Gazette Notification milestone -> SUCCEEDS
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'SECTION_4_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })
      const passRes = await useCase.execute({
        proposalId,
        action: 'PUBLISH_S4',
        toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Official Gazette Notification published under Section 4 for coal prospecting survey.',
        meta: { s4_gazette_no: 'S.O. 1234(E)/2026' },
      })

      expect(passRes.isSuccess).toBe(true)
      expect(passRes.value!.toState).toBe(LA_CBA_STATES.GAZETTE_S4_PUBLISHED)
    })

    it('should validate Section 7, 9 and 11 Gazette notification numbers', async () => {
      // S7 validation
      const s7Proc = 'prop-cba-s7'
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s7Proc,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.GAZETTE_S7_PENDING,
        },
      })

      const s7Fail = await useCase.execute({
        proposalId: s7Proc,
        action: 'PUBLISH_S7',
        toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Attempting Section 7 recording without providing gazette notification publication.',
      })
      expect(s7Fail.isFailure).toBe(true)
      expect(s7Fail.error).toContain('Section 7')

      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s7Proc,
          milestone_type: 'SECTION_7_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })
      const s7Pass = await useCase.execute({
        proposalId: s7Proc,
        action: 'PUBLISH_S7',
        toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Section 7 notification published declaring intention to acquire prospecting rights.',
        meta: { s7_gazette_no: 'S.O. 2345(E)/2026' },
      })
      expect(s7Pass.isSuccess).toBe(true)

      // S9 validation
      const s9Proc = 'prop-cba-s9'
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s9Proc,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.GAZETTE_S9_PENDING,
        },
      })

      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s9Proc,
          milestone_type: 'SECTION_9_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })
      const s9Pass = await useCase.execute({
        proposalId: s9Proc,
        action: 'PUBLISH_S9',
        toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Section 9 declaration published notifying vesting of rights in Central Government.',
        meta: { s9_gazette_no: 'S.O. 3456(E)/2026' },
      })
      expect(s9Pass.isSuccess).toBe(true)

      // S11 validation
      const s11Proc = 'prop-cba-s11'
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s11Proc,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.GAZETTE_S11_PENDING,
        },
      })

      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s11Proc,
          milestone_type: 'SECTION_11_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })
      const s11Pass = await useCase.execute({
        proposalId: s11Proc,
        action: 'PUBLISH_S11',
        toState: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Section 11 vesting order published transferring title to Eastern Coalfields Ltd.',
        meta: { s11_gazette_no: 'S.O. 4567(E)/2026' },
      })
      expect(s11Pass.isSuccess).toBe(true)
    })
  })

  // ==========================================================================
  // 4. RFCTLARR 2013 Statutory Gazette Milestones
  // ==========================================================================
  describe('RFCTLARR 2013 Gazette Route (Mode 2 - 17 states)', () => {
    const proposalId = 'prop-rfctlarr-001'

    it('should validate Section 19 publication number before advancing', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionRfctlarrFlow.flowCode,
          state: LA_RFCTLARR_STATES.SEC19_PENDING,
        },
      })

      // Missing Sec 19 publication number -> FAILS
      const failRes = await useCase.execute({
        proposalId,
        action: 'PUBLISH_SEC19',
        toState: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        user: mockAreaOfficerUser,
        justification: 'Attempting to advance Section 19 declaration without recording gazette publication.',
        meta: { sec19_gazette_no: null },
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toContain('GAZETTE_MILESTONE_REQUIRED')
      expect(failRes.error).toContain('Section 19')

      // With Sec 19 publication milestone + number -> SUCCEEDS
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'SEC_19_NOTIFIED',
          outcome: 'COMPLETED',
        },
      })
      const passRes = await useCase.execute({
        proposalId,
        action: 'PUBLISH_SEC19',
        toState: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        user: mockAreaOfficerUser,
        justification: 'Section 19 declaration of public purpose published in State Government Gazette.',
        meta: { sec19_gazette_no: 'WB-GAZ-2026-SEC19-098' },
      })

      expect(passRes.isSuccess).toBe(true)
      expect(passRes.value!.toState).toBe(LA_RFCTLARR_STATES.SEC19_PUBLISHED)
    })

    it('should reject progression when mandatory Section checklist items are pending', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: 'prop-rfctlarr-chk',
          flow_code: landAcquisitionRfctlarrFlow.flowCode,
          state: LA_RFCTLARR_STATES.DRAFTING,
        },
      })

      const res = await useCase.execute({
        proposalId: 'prop-rfctlarr-chk',
        action: 'FORWARD',
        toState: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        user: mockSurveyorUser,
        justification: 'Submitting drafting proposal while statutory checklist items remain unsatisfied.',
        meta: { mandatoryChecklistComplete: false },
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('CHECKLIST_ITEMS_PENDING')
    })
  })

  // ==========================================================================
  // 5. Statutory Citizen Claim Release Gates (CBA S9, RFCTLARR S19, DP DeedExecuted)
  // ==========================================================================
  describe('Statutory Citizen Claim Release Gates', () => {
    it('CBA Mode: should release plots and populate share_register when entering GazetteS9Published', async () => {
      const cbaPropId = 'prop-cba-release-s9'
      mockPrisma.proposals.set(cbaPropId, {
        proposal_id: cbaPropId,
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: LA_CBA_STATES.GAZETTE_S9_PENDING,
      })
      mockPrisma.plotSchedules.set('sched-cba-1', {
        schedule_id: 'sched-cba-1',
        proposal_id: cbaPropId,
        plot_id: 'plot-cba-1',
        total_ror_area: 12.5,
        previously_purchased_area: 2.5,
        available_area: 10.0,
        annexure_state: 'C',
        del_ts: null,
      })

      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: cbaPropId,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.GAZETTE_S9_PENDING,
        },
      })
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: cbaPropId,
          milestone_type: 'SECTION_9_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })

      const res = await useCase.execute({
        proposalId: cbaPropId,
        action: 'PUBLISH_S9',
        toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Section 9 declaration published in Gazette of India; vesting title in Central Government.',
        meta: { s9_gazette_no: 'S.O. 9988(E)/2026' },
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(LA_CBA_STATES.GAZETTE_S9_PUBLISHED)

      // Verify plot schedule was marked PUBLISHED
      const sched = mockPrisma.plotSchedules.get('sched-cba-1')
      expect(sched?.acq_status).toBe('PUBLISHED')

      // Verify share_register slice was created
      expect(mockPrisma.shareRegisters.size).toBeGreaterThan(0)
      const shareReg = Array.from(mockPrisma.shareRegisters.values())[0]
      expect(shareReg.proposal_id).toBe(cbaPropId)
      expect(shareReg.owner_type).toBe('CITIZEN')
      expect(shareReg.share_status).toBe('UNCLAIMED')
    })

    it('RFCTLARR Mode: should release plots and populate share_register when entering Sec19Published', async () => {
      const rfctlarrPropId = 'prop-rfctlarr-release-s19'
      mockPrisma.proposals.set(rfctlarrPropId, {
        proposal_id: rfctlarrPropId,
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        overall_status: LA_RFCTLARR_STATES.SEC19_PENDING,
      })
      mockPrisma.plotSchedules.set('sched-rf-1', {
        schedule_id: 'sched-rf-1',
        proposal_id: rfctlarrPropId,
        plot_id: 'plot-rf-1',
        total_ror_area: 8.0,
        previously_purchased_area: 0,
        available_area: 8.0,
        annexure_state: 'C',
        del_ts: null,
      })

      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: rfctlarrPropId,
          flow_code: landAcquisitionRfctlarrFlow.flowCode,
          state: LA_RFCTLARR_STATES.SEC19_PENDING,
        },
      })
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: rfctlarrPropId,
          milestone_type: 'SEC_19_NOTIFIED',
          outcome: 'COMPLETED',
        },
      })

      const res = await useCase.execute({
        proposalId: rfctlarrPropId,
        action: 'PUBLISH_SEC19',
        toState: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        user: mockAreaOfficerUser,
        justification: 'Section 19 declaration of public purpose acquisition published in State Gazette.',
        meta: { sec19_gazette_no: 'JH-GAZ-2026-SEC19-555' },
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(LA_RFCTLARR_STATES.SEC19_PUBLISHED)

      // Verify plot schedule marked PUBLISHED
      const sched = mockPrisma.plotSchedules.get('sched-rf-1')
      expect(sched?.acq_status).toBe('PUBLISHED')

      // Verify share_register slice exists
      const entries = Array.from(mockPrisma.shareRegisters.values()).filter((e) => e.proposal_id === rfctlarrPropId)
      expect(entries.length).toBe(1)
      expect(entries[0].share_status).toBe('UNCLAIMED')
    })

    it('Direct Purchase Mode: should release plots and populate share_register when entering DeedExecuted', async () => {
      const dpPropId = 'prop-dp-release-deed'
      mockPrisma.proposals.set(dpPropId, {
        proposal_id: dpPropId,
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        overall_status: LA_DP_STATES.DEED_EXECUTION_PENDING,
      })
      mockPrisma.plotSchedules.set('sched-dp-1', {
        schedule_id: 'sched-dp-1',
        proposal_id: dpPropId,
        plot_id: 'plot-dp-1',
        total_ror_area: 5.0,
        previously_purchased_area: 0,
        available_area: 5.0,
        annexure_state: 'C',
        del_ts: null,
      })

      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: dpPropId,
          flow_code: landAcquisitionDPFlow.flowCode,
          state: LA_DP_STATES.DEED_EXECUTION_PENDING,
        },
      })

      const res = await useCase.execute({
        proposalId: dpPropId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Conveyance Sale Deed executed and registered at Sub-Registrar Office; title transferred.',
        meta: { deed_reg_no: 'DEED-2026-REG-77712' },
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(LA_DP_STATES.DEED_EXECUTED)

      // Verify plot schedule marked PUBLISHED
      const sched = mockPrisma.plotSchedules.get('sched-dp-1')
      expect(sched?.acq_status).toBe('PUBLISHED')

      // Verify share_register slice created for compensation disbursement
      const entries = Array.from(mockPrisma.shareRegisters.values()).filter((e) => e.proposal_id === dpPropId)
      expect(entries.length).toBe(1)
      expect(entries[0].share_status).toBe('UNCLAIMED')
    })
  })

  // ==========================================================================
  // 6. Apex Sanction Document Signature Gates (M2-1)
  // ==========================================================================
  describe('Apex Sanction Document Signature Gates (M2-1)', () => {
    it('declares documentsSigned and requiredSignatures (FORM_XXI) on all 3 LA SANCTION edges', () => {
      for (const flow of [landAcquisitionCbaFlow, landAcquisitionDPFlow, landAcquisitionRfctlarrFlow]) {
        const sanctionEdge = flow.transitions.find((t) => t.action === 'SANCTION')
        expect(sanctionEdge, `SANCTION edge missing on ${flow.flowCode}`).toBeDefined()
        expect(sanctionEdge!.guards).toContain('documentsSigned')
        expect(sanctionEdge!.requiredSignatures).toEqual([
          { templateCode: DOCUMENT_TEMPLATES.FORM_XXI, stage: 'AREA_VETTING' },
        ])
      }
    })

    it('blocks CMD_SANCTION_PENDING -> ADMINISTRATIVE_APPROVAL when FORM_XXI signatures are missing, and passes when signed', async () => {
      const proposalId = 'prop-apex-sig-001'
      mockPrisma.proposals.set(proposalId, {
        proposal_id: proposalId,
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: LA_CBA_STATES.CMD_SANCTION_PENDING,
      })
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.CMD_SANCTION_PENDING,
        },
      })
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'DOSSIER_SEALED',
          outcome: 'COMPLETED',
        },
      })
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'CMD_SANCTION',
          outcome: 'COMPLETED',
        },
      })

      vi.spyOn(sealDossierUseCase, 'seal').mockResolvedValue(
        Ok({
          manifestSha256: 'mock-admin-approval-sha256',
          zipSha256: null,
          zipFileId: null,
          exchangeId: null,
          exchangeType: 'BOARD_DEVIATION',
          triggerState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
          manifest: {
            entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entity_id: proposalId,
            workflow_code: landAcquisitionCbaFlow.flowCode,
            trigger_state: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
            exchange_type: 'BOARD_DEVIATION',
            sealed_at: new Date().toISOString(),
            actor_user_id: mockHqUser.id ?? 105,
            artifact_count: 1,
            artifacts: [],
          },
        })
      )

      // 1. Missing FORM_XXI -> fail-closed via documentsSigned
      const blockedMissing = await useCase.execute({
        proposalId,
        action: 'SANCTION',
        toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockHqUser,
        justification: 'Recording CMD sanction order after dossier sealing for CBA proposal.',
      })
      expect(blockedMissing.isFailure).toBe(true)
      expect(blockedMissing.error).toContain('MISSING_DOCUMENT: FORM_XXI')

      // 2. Partially signed FORM_XXI -> fail-closed
      mockPrisma.documentInstances.push({
        application_id: proposalId,
        proposal_id: proposalId,
        template_code: DOCUMENT_TEMPLATES.FORM_XXI,
        state: LA_CBA_STATES.AREA_VETTING,
        status: 'PENDING_SIGNATURE',
        signature_data_json: [
          { sig_permission: 'form_xxi.sign.area_land_officer', signed_at: new Date().toISOString() },
        ],
      })

      const blockedPartial = await useCase.execute({
        proposalId,
        action: 'SANCTION',
        toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockHqUser,
        justification: 'Recording CMD sanction order with incomplete FORM_XXI signatures.',
      })
      expect(blockedPartial.isFailure).toBe(true)
      expect(blockedPartial.error).toContain('MISSING_SIGNATURE: form_xxi.sign.area_gm')

      // 3. Fully signed FORM_XXI -> SUCCEEDS
      mockPrisma.documentInstances.length = 0
      mockPrisma.documentInstances.push({
        application_id: proposalId,
        proposal_id: proposalId,
        template_code: DOCUMENT_TEMPLATES.FORM_XXI,
        state: LA_CBA_STATES.AREA_VETTING,
        status: 'SIGNED',
        signature_data_json: [
          { sig_permission: 'form_xxi.sign.area_land_officer', signed_at: new Date().toISOString() },
          { sig_permission: 'form_xxi.sign.area_gm', signed_at: new Date().toISOString() },
        ],
      })

      const passed = await useCase.execute({
        proposalId,
        action: 'SANCTION',
        toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockHqUser,
        justification: 'Recording CMD sanction order with sealed dossier and attested FORM_XXI.',
      })
      expect(passed.isSuccess).toBe(true)
      expect(passed.value!.toState).toBe(LA_CBA_STATES.ADMINISTRATIVE_APPROVAL)
    })
  })
})
