/**
 * tests/unit/workflow/land-acquisition-spine.test.ts
 *
 * Statutory Land Acquisition Regimes Spine Integration Tests (Phase 17 Migrated):
 * - Coal Bearing Areas Act 1957 (Mode 1 - 22 states)
 * - RFCTLARR Act 2013 (Mode 2 - 16 states)
 * - Direct Purchase / Negotiated Private Treaty (Mode 6 - 18 states)
 *
 * Verifies:
 * 1. Multi-regime advancement along statutory gazette staircases via WorkflowSpineEngine + landAcquisitionPlugins.
 * 2. Fail-closed Deed verification & DP_DEED_EXECUTED milestone gates for Direct Purchase.
 * 3. Dynamic Board escalation thresholds via AcqLandScheduleFactAdapter + proposalConfig and BOARD_ESCALATION -> BOARD_SANCTION cycle.
 * 4. Gazette milestone validations (CBA S4/S7/S9/S11, RFCTLARR S19) and citizen claim release gates.
 * 5. Minimum 20-character justification check (BR-29) and Apex Sanction FORM_XXI signature gates.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Ok, type Result } from '@/core'
import { checklistFullySatisfiedGuard } from '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
import { checklistVerificationService } from '@/core/checklist/services/ChecklistVerificationService'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import {
  LA_CBA_STATES,
  LA_DP_STATES,
  LA_RFCTLARR_STATES,
  landAcquisitionCbaFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
} from '@/core/workflow/flows/landAcquisition.flow'
import { landAcquisitionPlugins } from '@/modules/land-acquisition/workflow'
import { AcqLandScheduleFactAdapter } from '@/core/flags/adapters/AcqLandScheduleFactAdapter'
import { proposalConfig } from '@/core/config/proposal.config'
import { ACQ_MODE_ID, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'

let activeMockDb: any = {}

vi.mock('@/lib/db', () => ({
  db: new Proxy(
    {},
    {
      get(_target, prop) {
        return activeMockDb?.[prop]
      },
    }
  ),
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []
  const proposals = new Map<string, any>()
  const plotSchedules = new Map<string, any>()
  const shareRegisters = new Map<string, any>()
  const documentInstances: any[] = []
  const costRateSchedules: any[] = []
  const manualMilestones: any[] = []
  const auditLogs: any[] = []
  const outboxEvents: any[] = []

  const matchesIdFilter = (value: unknown, filter: any) => {
    if (filter === undefined) return true
    if (typeof filter === 'object' && filter !== null && Array.isArray(filter.in)) {
      return filter.in.includes(value)
    }
    return value === filter
  }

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
    landtype: {
      findMany: vi.fn(async () => []),
    },
    checklist_entity_context: {
      findFirst: vi.fn(async () => null),
    },
    plot_schedule: {
      findMany: vi.fn(async ({ where }: any) => {
        return Array.from(plotSchedules.values()).filter((ps) => {
          if (where?.proposal_id && ps.proposal_id !== where.proposal_id) return false
          if (where?.del_ts === null && ps.del_ts !== null) return false
          if (where?.NOT) {
            const notList = Array.isArray(where.NOT) ? where.NOT : [where.NOT]
            for (const n of notList) {
              if (n?.annexure_state && ps.annexure_state === n.annexure_state) return false
            }
          }
          return true
        })
      }),
      count: vi.fn(async ({ where }: any) => {
        return Array.from(plotSchedules.values()).filter((ps) => {
          if (where?.proposal_id && ps.proposal_id !== where.proposal_id) return false
          if (where?.del_ts === null && ps.del_ts !== null) return false
          return true
        }).length
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const ps = plotSchedules.get(where.schedule_id)
        if (!ps) return null
        const updated = { ...ps, ...data }
        plotSchedules.set(where.schedule_id, updated)
        return updated
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0
        for (const [key, ps] of plotSchedules.entries()) {
          if (!matchesIdFilter(ps.schedule_id, where?.schedule_id)) continue
          if (where?.proposal_id && ps.proposal_id !== where.proposal_id) continue
          plotSchedules.set(key, { ...ps, ...data })
          count++
        }
        return { count }
      }),
    },
    share_register: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const sr of shareRegisters.values()) {
          if (where?.proposal_id && sr.proposal_id !== where.proposal_id) continue
          if (where?.schedule_id && sr.schedule_id !== where.schedule_id) continue
          return { ...sr }
        }
        return null
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const results: any[] = []
        for (const sr of shareRegisters.values()) {
          if (where?.proposal_id && sr.proposal_id !== where.proposal_id) continue
          if (!matchesIdFilter(sr.schedule_id, where?.schedule_id)) continue
          results.push({ ...sr })
        }
        return results
      }),
      create: vi.fn(async ({ data }: any) => {
        shareRegisters.set(data.share_reg_id, { ...data })
        return { ...data }
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0
        for (const [key, sr] of shareRegisters.entries()) {
          if (where?.proposal_id && sr.proposal_id !== where.proposal_id) continue
          if (where?.register_locked_ts === null && sr.register_locked_ts !== null && sr.register_locked_ts !== undefined) continue
          shareRegisters.set(key, { ...sr, ...data })
          count++
        }
        return { count }
      }),
      count: vi.fn(async ({ where }: any) => {
        let count = 0
        for (const sr of shareRegisters.values()) {
          if (where?.proposal_id && sr.proposal_id === where.proposal_id) count++
        }
        return count
      }),
    },
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        const checkMatch = (p: any, cond: any) => {
          if (cond?.entity_type && p.entity_type !== cond.entity_type) return false
          if (cond?.entity_id && p.entity_id !== cond.entity_id) return false
          if (cond?.flow_code && p.flow_code !== cond.flow_code) return false
          return true
        }
        for (const p of processes.values()) {
          if (where?.OR && Array.isArray(where.OR)) {
            if (where.OR.some((cond: any) => checkMatch(p, cond))) {
              return { ...p }
            }
          } else if (checkMatch(p, where || {})) {
            return { ...p }
          }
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
      findFirst: vi.fn(async ({ where }: any) => {
        const matching = actions.filter((a) => a.process_id === where.process_id)
        return matching.length > 0 ? { ...matching[matching.length - 1] } : null
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return actions.filter((a) => a.process_id === where.process_id)
      }),
    },
    audit_log: {
      create: vi.fn(async ({ data }: any) => {
        const rec = { id: `audit-${auditLogs.length + 1}`, ...data }
        auditLogs.push(rec)
        return rec
      }),
    },
    outbox_event: {
      create: vi.fn(async ({ data }: any) => {
        const rec = { id: `outbox-${outboxEvents.length + 1}`, ...data }
        outboxEvents.push(rec)
        return rec
      }),
    },
    outbox_events: {
      create: vi.fn(async ({ data }: any) => {
        const rec = { id: `outbox-${outboxEvents.length + 1}`, ...data }
        outboxEvents.push(rec)
        return rec
      }),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 0),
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

  return { client, processes, actions, proposals, plotSchedules, shareRegisters, documentInstances, costRateSchedules, manualMilestones }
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

const mockHqUser: AuthUserSubject = {
  id: 105,
  roles: ['GMLre', 'HQOffice', 'Admin'],
  permissions: ['land_acquisition.hq_vet', 'land_acquisition.forward', 'land_acquisition.resolve'],
}

const mockAdjacentSurveyorUser: AuthUserSubject = {
  id: 112,
  roles: ['AdjacentAreaGeneralManager', 'AreaGeneralManager', 'AdjacentCollierySurveyor', 'Surveyor', 'CollieryManager', 'UnitOffice', 'Admin'],
  permissions: ['land_acquisition.forward'],
}

function resolveFlowCodeForMode(acqModeId: number): string {
  switch (acqModeId) {
    case ACQ_MODE_ID.DIRECT_PURCHASE:
      return landAcquisitionDPFlow.flowCode
    case ACQ_MODE_ID.RFCTLARR:
      return landAcquisitionRfctlarrFlow.flowCode
    case ACQ_MODE_ID.CBA:
    default:
      return landAcquisitionCbaFlow.flowCode
  }
}

describe('Statutory Land Acquisition Multi-Regime Spine Integration', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  async function routeProposal(params: {
    processId?: string
    proposalId: string
    action: string
    toState: string
    acqModeId: number
    user: AuthUserSubject
    justification: string
    recommendation?: string
    meta?: Record<string, any>
  }): Promise<Result<WorkflowActionDTO>> {
    const flowCode = resolveFlowCodeForMode(params.acqModeId)
    let proc = params.processId
      ? await mockPrisma.client.process.findUnique({ where: { id: params.processId } })
      : await mockPrisma.client.process.findFirst({
          where: {
            entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entity_id: params.proposalId,
            flow_code: flowCode,
          },
        })

    if (!proc) {
      const created = await engine.createProcess({
        flowCode,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: params.proposalId,
      })
      if (created.isFailure) {
        return created as unknown as Result<WorkflowActionDTO>
      }
      proc = created.value
    }

    return engine.route({
      processId: proc.id,
      action: params.action,
      toState: params.toState,
      actorId: Number(params.user.id),
      actorRoles: [...(params.user.roles ?? [])],
      actorPermissions: [...(params.user.permissions ?? [])],
      justification: params.justification,
      recommendation: params.recommendation,
      meta: params.meta,
    })
  }

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(checklistFullySatisfiedGuard, 'checkPhaseChecklistRequirement').mockResolvedValue(
      Ok(true)
    )
    mockPrisma = createMockPrisma()
    activeMockDb = mockPrisma.client
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      plugins: landAcquisitionPlugins,
      eventBus: mockEventBus,
    })
  })

  // ==========================================================================
  // 1. Direct Purchase (Mode 6) Regime & Deed Verification Gate
  // ==========================================================================
  describe('Direct Purchase Regime (Mode 6 - 18 states)', () => {
    const proposalId = 'prop-dp-001'

    it('should reject justification shorter than 20 characters (BR-29)', async () => {
      const res = await routeProposal({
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
      const step1 = await routeProposal({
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
      const step2 = await routeProposal({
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
      const step3 = await routeProposal({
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
      const step4 = await routeProposal({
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

    it('should strictly enforce persisted deed_reg_no and DP_DEED_EXECUTED milestone before entering DeedExecuted', async () => {
      const deedProposalId = 'prop-dp-deed-002'
      mockPrisma.proposals.set(deedProposalId, {
        proposal_id: deedProposalId,
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        overall_status: LA_DP_STATES.DEED_EXECUTION_PENDING,
        deed_reg_no: null,
      })
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: deedProposalId,
          flow_code: landAcquisitionDPFlow.flowCode,
          state: LA_DP_STATES.DEED_EXECUTION_PENDING,
        },
      })

      // Attempt to advance without acq_proposal.deed_reg_no (even if meta.deed_reg_no is supplied) -> FAILS fail-closed
      const failRes = await routeProposal({
        proposalId: deedProposalId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Attempting to confirm deed execution without persisted deed registration number.',
        meta: { deed_reg_no: 'SPOOFED-META-DEED-001' },
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toMatch(/deedVerified|deed_reg_no|milestoneRecorded/)

      // Seed persisted acq_proposal.deed_reg_no, still missing DP_DEED_EXECUTED milestone -> FAILS
      mockPrisma.proposals.set(deedProposalId, {
        proposal_id: deedProposalId,
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        overall_status: LA_DP_STATES.DEED_EXECUTION_PENDING,
        deed_reg_no: 'DEED-JH-2026-987654',
      })

      const missingMilestoneRes = await routeProposal({
        proposalId: deedProposalId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Attempting to confirm deed execution before recording DP_DEED_EXECUTED milestone.',
      })

      expect(missingMilestoneRes.isFailure).toBe(true)
      expect(missingMilestoneRes.error).toMatch(/milestoneRecorded|DP_DEED_EXECUTED/)

      // Seed DP_DEED_EXECUTED milestone -> SUCCEEDS
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: deedProposalId,
          milestone_type: 'DP_DEED_EXECUTED',
          outcome: 'COMPLETED',
        },
      })

      const passRes = await routeProposal({
        proposalId: deedProposalId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Registered sale deed executed at Sub-Registrar Office with valid registration deed number.',
      })

      expect(passRes.isSuccess).toBe(true)
      expect(passRes.value!.toState).toBe(LA_DP_STATES.DEED_EXECUTED)
    })
  })

  // ==========================================================================
  // 2. Dynamic Board Escalation Fork (proposalConfig + AcqLandScheduleFactAdapter + Spine)
  // ==========================================================================
  describe('Dynamic Board Escalation Fork', () => {
    it('computes requires_board_approval from proposalConfig.boardApprovalThresholds.areaGmDelegationLimitLakhs via AcqLandScheduleFactAdapter', async () => {
      const adapter = new AcqLandScheduleFactAdapter()
      const delegationLimitLakhs = proposalConfig.boardApprovalThresholds.areaGmDelegationLimitLakhs
      const delegationLimitInr = delegationLimitLakhs * 100000

      expect(delegationLimitLakhs).toBe(500)

      const withinLimitId = 'prop-within-delegation'
      mockPrisma.proposals.set(withinLimitId, {
        proposal_id: withinLimitId,
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: LA_CBA_STATES.AREA_VETTING,
        grand_total_cost_est: delegationLimitInr,
      })

      const withinFacts = await adapter.resolveDomainFacts(withinLimitId)
      expect(withinFacts.requires_board_approval).toBe(false)
      expect(withinFacts.is_board_approval_req).toBe(false)

      const aboveLimitId = 'prop-above-delegation'
      mockPrisma.proposals.set(aboveLimitId, {
        proposal_id: aboveLimitId,
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: LA_CBA_STATES.AREA_VETTING,
        grand_total_cost_est: delegationLimitInr + 25_000_000,
      })

      const aboveFacts = await adapter.resolveDomainFacts(aboveLimitId)
      expect(aboveFacts.requires_board_approval).toBe(true)
      expect(aboveFacts.is_board_approval_req).toBe(true)
    })

    it('declares sealRequired: true on BOARD_ESCALATION, blocks RESOLVE without BOARD_SANCTION, and routes AREA_VETTING -> BOARD_ESCALATION -> AREA_VETTING -> HQ_VETTING once recorded', async () => {
      const proposalId = 'prop-escalate-cycle'
      expect(landAcquisitionCbaFlow.states[LA_CBA_STATES.BOARD_ESCALATION]?.sealRequired).toBe(true)
      expect(landAcquisitionDPFlow.states[LA_DP_STATES.BOARD_ESCALATION]?.sealRequired).toBe(true)
      expect(landAcquisitionRfctlarrFlow.states[LA_RFCTLARR_STATES.BOARD_ESCALATION]?.sealRequired).toBe(true)

      mockPrisma.proposals.set(proposalId, {
        proposal_id: proposalId,
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: LA_CBA_STATES.AREA_VETTING,
        grand_total_cost_est: (proposalConfig.boardApprovalThresholds.areaGmDelegationLimitLakhs + 100) * 100000,
      })

      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.AREA_VETTING,
        },
      })

      // 1. Escalate to BOARD_ESCALATION
      const escalateRes = await routeProposal({
        proposalId,
        action: 'ESCALATE',
        toState: LA_CBA_STATES.BOARD_ESCALATION,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Escalating proposal exceeding Area GM delegation threshold to Board for approval.',
      })

      expect(escalateRes.isSuccess).toBe(true)
      expect(escalateRes.value!.toState).toBe(LA_CBA_STATES.BOARD_ESCALATION)

      // 2. RESOLVE without BOARD_SANCTION milestone -> BLOCKED fail-closed by milestoneRecorded
      const blockedResolve = await routeProposal({
        proposalId,
        action: 'RESOLVE',
        toState: LA_CBA_STATES.AREA_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockHqUser,
        justification: 'Attempting to resolve Board Escalation prior to recording BOARD_SANCTION milestone.',
      })

      expect(blockedResolve.isFailure).toBe(true)
      expect(blockedResolve.error).toMatch(/milestoneRecorded|BOARD_SANCTION/)

      // 3. Record BOARD_SANCTION milestone -> RESOLVE succeeds
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'BOARD_SANCTION',
          outcome: 'COMPLETED',
        },
      })

      const resolveRes = await routeProposal({
        proposalId,
        action: 'RESOLVE',
        toState: LA_CBA_STATES.AREA_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockHqUser,
        justification: 'Board resolution 402/2026 passed approving acquisition subject to standard vetting.',
      })

      expect(resolveRes.isSuccess).toBe(true)
      expect(resolveRes.value!.toState).toBe(LA_CBA_STATES.AREA_VETTING)

      // 4. Advance from AREA_VETTING to HQ_VETTING -> SUCCEEDS
      const hqRes = await routeProposal({
        proposalId,
        action: 'FORWARD',
        toState: LA_CBA_STATES.HQ_VETTING,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Forwarding Board-sanctioned proposal to HQ GM(LRE) for formal apex vetting.',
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

    it('should validate Section 4 Gazette notification milestone before publication', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionCbaFlow.flowCode,
          state: LA_CBA_STATES.GAZETTE_S4_PENDING,
        },
      })

      // Attempt to publish without Section 4 milestone -> FAILS
      const failRes = await routeProposal({
        proposalId,
        action: 'PUBLISH_S4',
        toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Attempting to record Section 4 gazette publication without entering milestone.',
        meta: { s4_gazette_no: null },
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toMatch(/milestoneRecorded|SECTION_4_NOTIFICATION/)

      // Record valid Section 4 Gazette Notification milestone -> SUCCEEDS
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'SECTION_4_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })
      const passRes = await routeProposal({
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

    it('should validate Section 7, 9 and 11 Gazette notification milestones', async () => {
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

      const s7Fail = await routeProposal({
        proposalId: s7Proc,
        action: 'PUBLISH_S7',
        toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Attempting Section 7 recording without providing gazette notification publication.',
      })
      expect(s7Fail.isFailure).toBe(true)
      expect(s7Fail.error).toMatch(/milestoneRecorded|SECTION_7_NOTIFICATION/)

      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: s7Proc,
          milestone_type: 'SECTION_7_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })
      const s7Pass = await routeProposal({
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
      const s9Pass = await routeProposal({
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
      const s11Pass = await routeProposal({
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
  describe('RFCTLARR 2013 Gazette Route (Mode 2 - 16 states)', () => {
    const proposalId = 'prop-rfctlarr-001'

    it('should validate Section 19 publication milestone before advancing', async () => {
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flow_code: landAcquisitionRfctlarrFlow.flowCode,
          state: LA_RFCTLARR_STATES.SEC19_PENDING,
        },
      })

      // Missing Sec 19 publication milestone -> FAILS
      const failRes = await routeProposal({
        proposalId,
        action: 'PUBLISH_SEC19',
        toState: LA_RFCTLARR_STATES.SEC19_PUBLISHED,
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        user: mockAreaOfficerUser,
        justification: 'Attempting to advance Section 19 declaration without recording gazette publication.',
        meta: { sec19_gazette_no: null },
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toMatch(/milestoneRecorded|RFT_S19_NOTIFIED/)

      // With Sec 19 publication milestone -> SUCCEEDS
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'RFT_S19_NOTIFIED',
          outcome: 'COMPLETED',
        },
      })
      const passRes = await routeProposal({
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
      const chkPropId = 'prop-rfctlarr-chk'
      mockPrisma.proposals.set(chkPropId, {
        proposal_id: chkPropId,
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        overall_status: LA_RFCTLARR_STATES.DRAFTING,
        cost_sheet_locked: true,
      })
      mockPrisma.plotSchedules.set('sched-rf-chk-1', {
        schedule_id: 'sched-rf-chk-1',
        proposal_id: chkPropId,
        plot_no: '201',
        total_ror_area: 6.0,
        previously_purchased_area: 0,
        available_area: 6.0,
        annexure_state: 'C',
        del_ts: null,
      })
      await mockPrisma.client.process.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: chkPropId,
          flow_code: landAcquisitionRfctlarrFlow.flowCode,
          state: LA_RFCTLARR_STATES.DRAFTING,
        },
      })

      vi.spyOn(checklistVerificationService, 'verifyMandatoryItems').mockResolvedValueOnce({
        isSatisfied: false,
        unsatisfiedCount: 1,
        missingItems: ['CHK_RFT_INIT_01'],
      })

      const res = await routeProposal({
        proposalId: chkPropId,
        action: 'FORWARD',
        toState: LA_RFCTLARR_STATES.UNIT_SUBMITTED,
        acqModeId: ACQ_MODE_ID.RFCTLARR,
        user: mockSurveyorUser,
        justification: 'Submitting drafting proposal while statutory checklist items remain unsatisfied.',
        meta: { mandatoryChecklistComplete: false },
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toMatch(/Unsatisfied initiation checklist items|CHECKLIST_ITEMS_PENDING/)
    })
  })

  // ==========================================================================
  // 5. Statutory Citizen Claim Release Gates (CBA S11, RFCTLARR S19, DP DeedExecuted)
  // ==========================================================================
  describe('Statutory Citizen Claim Release Gates', () => {
    it('CBA Mode: should release plots and populate share_register when entering GazetteS11Published', async () => {
      const cbaPropId = 'prop-cba-release-s11'
      mockPrisma.proposals.set(cbaPropId, {
        proposal_id: cbaPropId,
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: LA_CBA_STATES.GAZETTE_S11_PENDING,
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
          state: LA_CBA_STATES.GAZETTE_S11_PENDING,
        },
      })
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: cbaPropId,
          milestone_type: 'SECTION_11_NOTIFICATION',
          outcome: 'COMPLETED',
        },
      })

      const res = await routeProposal({
        proposalId: cbaPropId,
        action: 'PUBLISH_S11',
        toState: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
        acqModeId: ACQ_MODE_ID.CBA,
        user: mockAreaOfficerUser,
        justification: 'Section 11 vesting order published in Gazette of India; vesting title in Coal Company.',
        meta: { s11_gazette_no: 'S.O. 9988(E)/2026' },
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(LA_CBA_STATES.GAZETTE_S11_PUBLISHED)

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
          milestone_type: 'RFT_S19_NOTIFIED',
          outcome: 'COMPLETED',
        },
      })

      const res = await routeProposal({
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

    it('Direct Purchase Mode: should mark plots PUBLISHED while keeping share_register claim-first when entering DeedExecuted', async () => {
      const dpPropId = 'prop-dp-release-deed'
      mockPrisma.proposals.set(dpPropId, {
        proposal_id: dpPropId,
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        overall_status: LA_DP_STATES.DEED_EXECUTION_PENDING,
        deed_reg_no: 'DEED-2026-REG-77712',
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
      await mockPrisma.client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: dpPropId,
          milestone_type: 'DP_DEED_EXECUTED',
          outcome: 'COMPLETED',
        },
      })

      const res = await routeProposal({
        proposalId: dpPropId,
        action: 'EXECUTE_DEED',
        toState: LA_DP_STATES.DEED_EXECUTED,
        acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE,
        user: mockAreaOfficerUser,
        justification: 'Conveyance Sale Deed executed and registered at Sub-Registrar Office; title transferred.',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(LA_DP_STATES.DEED_EXECUTED)

      // Verify plot schedule marked PUBLISHED
      const sched = mockPrisma.plotSchedules.get('sched-dp-1')
      expect(sched?.acq_status).toBe('PUBLISHED')

      // Direct Purchase is claim-first: share_register stays unseeded until claims intake
      const entries = Array.from(mockPrisma.shareRegisters.values()).filter((e) => e.proposal_id === dpPropId)
      expect(entries.length).toBe(0)
      expect(mockPrisma.shareRegisters.size).toBe(0)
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

      // 1. Missing FORM_XXI -> fail-closed via documentsSigned
      const blockedMissing = await routeProposal({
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

      const blockedPartial = await routeProposal({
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

      const passed = await routeProposal({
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
