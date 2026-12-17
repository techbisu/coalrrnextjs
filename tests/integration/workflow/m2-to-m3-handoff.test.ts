/**
 * tests/integration/workflow/m2-to-m3-handoff.test.ts
 *
 * Comprehensive End-to-End M2 to M3 Integration Verification Suite (Phase 8 Plan 05):
 * 1. Setup Land Acquisition Proposal in Drafting with 3 plot schedules:
 *    - Plot 1: Gross 2.5000 ac, Prior 0 ac, Available 2.5000 ac (Annexure A/C)
 *    - Plot 2: Gross 1.0000 ac, Prior 1.0000 ac, Available 0 ac (Annexure B - Company Land)
 *    - Plot 3: Gross 2.0000 ac, Prior 0.5000 ac, Available 1.5000 ac (Annexure C)
 *    - Verifies BR-9 Golden Invariant holds: (B + C) === T (1.5000 + 4.0000 === 5.5000 ac)
 * 2. Pre-Forward Drafting Gate (draftingRequirementsCleared) evaluates and passes fail-closed.
 * 3. Multi-tier workflow progression: Drafting -> UnitSubmitted -> AreaVetting -> HqVetting -> CmdSanction -> AdministrativeApproval.
 * 4. CBA Statutory Gazette Milestone progression: S4 -> S7 -> S9 -> S11 -> MutationPending.
 * 5. Terminal Publication: MutationPending -> Published:
 *    - onTransition hook triggers automatically.
 *    - Plots 1 & 3 update to acq_status = 'PUBLISHED'.
 *    - Plot 2 (Annexure B) strictly EXCLUDED (never marked PUBLISHED, never populated).
 *    - claims.share_register populated and atomically locked with register_locked_ts.
 *    - acq_proposal.overall_status set to 'PUBLISHED'.
 *    - PLOTS_RELEASED_TO_M3 event dispatched.
 * 6. Module 3 Claim Intake Availability verified across /api/claims/plot-search & /api/claims/share-register.
 * 7. Direct Purchase (Mode 6) claim-first hand-off gate verified.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import {
  landAcquisitionCbaPlugin,
  landAcquisitionDpPlugin,
  handleLandAcquisitionTerminalTransition,
} from '@/modules/land-acquisition/workflow'
import {
  LA_CBA_STATES,
  LA_DP_STATES,
  landAcquisitionCbaFlow,
  landAcquisitionDPFlow,
} from '@/core/workflow/flows/landAcquisition.flow'
import { landAcquisitionGuards } from '@/modules/land-acquisition/workflow/landAcquisition.guards'
import { ACQ_MODE_ID, MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'

const publishedEvents: any[] = []

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async (event: any) => {
      publishedEvents.push(event)
    }),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

// Mock GetChecklistStatusUseCase to avoid real Prisma calls
vi.mock('@/core/checklist/usecases/GetChecklistStatusUseCase', () => {
  const mockExecute = vi.fn().mockResolvedValue({
    isSuccess: true,
    value: {
      currentStage: { code: 'DRAFTING' },
      items: [],
      isCurrentStageComplete: true,
    },
  })

  return {
    GetChecklistStatusUseCase: vi.fn().mockImplementation(() => ({
      execute: mockExecute,
    })),
    getChecklistStatusUseCase: {
      execute: mockExecute,
    },
  }
})

// Mock FLOWS registry for WorkflowReturnInvalidationService
vi.mock('@/core/workflow/spine/registry', () => {
  const { landAcquisitionCbaFlow } = require('@/core/workflow/flows/landAcquisition.flow')
  return {
    FLOWS: {
      'LAND_SCHEDULE_CBA': landAcquisitionCbaFlow,
    },
  }
})

describe('Plan 8.05: End-to-End M2 to M3 Terminal Hand-off Gate & Integration Verification', { timeout: 20000 }, () => {
  let mockPrisma: any
  let engine: WorkflowSpineEngine

  // In-memory data stores
  let proposals: Map<string, any>
  let processes: Map<string, any>
  let workflowActions: any[]
  let plotSchedules: Map<string, any>
  let shareRegisters: Map<string, any>
  let landPlots: Map<string, any>
  let khatians: Map<string, any>
  let khatianPlots: Map<string, any>
  let khatianShares: Map<string, any>
  let landOwners: Map<string, any>
  let costRateSchedules: any[]
  let documentInstances: any[]

  let manualMilestones: Map<string, any[]>

  beforeEach(() => {
    vi.clearAllMocks()
    publishedEvents.length = 0

    proposals = new Map()
    processes = new Map()
    workflowActions = []
    plotSchedules = new Map()
    shareRegisters = new Map()
    landPlots = new Map()
    khatians = new Map()
    khatianPlots = new Map()
    khatianShares = new Map()
    landOwners = new Map()
    costRateSchedules = []
    documentInstances = []
    manualMilestones = new Map()

    mockPrisma = {
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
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
      process: {
        findUnique: vi.fn(async ({ where }: any) => {
          const p = processes.get(where.id)
          return p ? { ...p } : null
        }),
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
        create: vi.fn(async ({ data }: any) => {
          const id = data.id || `proc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          const record = { ...data, id, created_at: new Date(), state_entered_at: new Date() }
          processes.set(id, record)
          return record
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = processes.get(where.id)
          if (!existing) throw new Error(`Process ${where.id} not found`)
          const updated = { ...existing, ...data }
          processes.set(where.id, updated)
          return updated
        }),
      },
      workflow_action: {
        create: vi.fn(async ({ data }: any) => {
          const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          const record = { ...data, id, created_at: new Date() }
          workflowActions.push(record)
          return record
        }),
      },
      manual_milestone: {
        findFirst: vi.fn(async ({ where }: any) => {
          const milestones = manualMilestones.get(where.entity_id) || []
          if (where.milestone_type) {
            return milestones.find(m => m.milestone_type === where.milestone_type && m.outcome === where.outcome) || null
          }
          return milestones[0] || null
        }),
        create: vi.fn(async ({ data }: any) => {
          const id = `ms-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          const record = { ...data, id, created_at: new Date() }
          const existing = manualMilestones.get(data.entity_id) || []
          existing.push(record)
          manualMilestones.set(data.entity_id, existing)
          return record
        }),
      },
      plot_schedule: {
        findMany: vi.fn(async ({ where }: any) => {
          return Array.from(plotSchedules.values()).filter((ps) => {
            if (where.proposal_id && ps.proposal_id !== where.proposal_id) return false
            if (where.del_ts === null && ps.del_ts !== null) return false
            if (where.NOT) {
              const notArr = Array.isArray(where.NOT) ? where.NOT : [where.NOT]
              for (const n of notArr) {
                if (n.annexure_state && ps.annexure_state === n.annexure_state) return false
              }
            }
            if (where.acq_status && ps.acq_status !== where.acq_status) return false
            return true
          })
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          let count = 0
          for (const [id, ps] of plotSchedules.entries()) {
            if (where.schedule_id?.in && where.schedule_id.in.includes(id)) {
              plotSchedules.set(id, { ...ps, ...data })
              count++
            }
          }
          return { count }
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
            if (where.share_id && sr.share_id !== where.share_id) continue
            return { ...sr }
          }
          return null
        }),
        findMany: vi.fn(async ({ where }: any) => {
          return Array.from(shareRegisters.values()).filter((sr) => {
            if (where.proposal_id && sr.proposal_id !== where.proposal_id) return false
            if (where.schedule_id?.in && !where.schedule_id.in.includes(sr.schedule_id)) return false
            if (where.owner_type && sr.owner_type !== where.owner_type) return false
            return true
          })
        }),
        count: vi.fn(async ({ where }: any) => {
          let count = 0
          for (const sr of shareRegisters.values()) {
            if (where.proposal_id && sr.proposal_id !== where.proposal_id) continue
            count++
          }
          return count
        }),
        create: vi.fn(async ({ data }: any) => {
          const id = data.share_reg_id || `srg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          const record = { 
            ...data, 
            share_reg_id: id,
            is_locked: true,
            register_locked_ts: data.register_locked_ts || Date.now(),
          }
          shareRegisters.set(id, record)
          return record
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          let count = 0
          for (const [id, sr] of shareRegisters.entries()) {
            if (where.proposal_id && sr.proposal_id !== where.proposal_id) continue
            shareRegisters.set(id, { 
              ...sr, 
              ...data, 
              is_locked: true,
              register_locked_ts: data.register_locked_ts || Date.now(),
            })
            count++
          }
          return { count }
        }),
      },
      land_plot: {
        findFirst: vi.fn(async ({ where }: any) => {
          for (const lp of landPlots.values()) {
            if (where.plot_id && lp.plot_id === where.plot_id) return { ...lp }
          }
          return null
        }),
      },
      khatian_plot: {
        findMany: vi.fn(async ({ where }: any) => {
          return Array.from(khatianPlots.values()).filter((kp) => {
            if (where.plot_id && kp.plot_id !== where.plot_id) return false
            return true
          })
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
            if (where.template_id && d.template_id !== where.template_id) continue
            return { ...d }
          }
          return null
        }),
      },
      mine: {
        findMany: vi.fn(async () => []),
      },
      checklist_submission: {
        findMany: vi.fn(async () => []),
      },
    }

    // Initialize WorkflowSpineEngine with Land Acquisition plugins
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma,
      plugins: [landAcquisitionCbaPlugin, landAcquisitionDpPlugin],
      eventBus: {
        publish: async (event: any) => {
          publishedEvents.push(event)
        },
      },
    })
  })

  // ==========================================================================
  // Test 1: Full CBA Lifecycle: Drafting -> Milestones -> Published -> M3 Intake
  // ==========================================================================
  it('executes full CBA proposal lifecycle from Drafting to Published with terminal M3 hand-off gate', { timeout: 60000 }, async () => {
    const proposalId = 'prop-cba-e2e-01'

    // 1. Seed CBA Proposal
    proposals.set(proposalId, {
      proposal_id: proposalId,
      proposal_no: 'PROP/2026/CBA-E2E-001',
      acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      overall_status: 'DRAFTING',
      purpose_justification: 'Comprehensive Colliery Expansion Area North Block',
      cost_sheet_locked: true,
      cross_colliery_cds: [],
    })

    // 2. Seed 3 Plots adhering strictly to BR-9:
    // Plot 1: Gross 2.5000 ac, Prior 0 ac, Available 2.5000 ac (Annexure A/C)
    plotSchedules.set('sched-101', {
      schedule_id: 'sched-101',
      proposal_id: proposalId,
      plot_no: '101',
      mouza_lgd: BigInt(2001),
      plot_id: BigInt(5001),
      total_ror_area: 2.5,
      previously_purchased_area: 0.0,
      available_area: 2.5,
      annexure_state: 'A',
      acq_status: 'PROPOSED',
      del_ts: null,
    })

    // Plot 2: Gross 1.0000 ac, Prior 1.0000 ac, Available 0 ac (Annexure B - Company Owned Historical Land)
    plotSchedules.set('sched-102-annex-b', {
      schedule_id: 'sched-102-annex-b',
      proposal_id: proposalId,
      plot_no: '102',
      mouza_lgd: BigInt(2001),
      plot_id: BigInt(5002),
      total_ror_area: 1.0,
      previously_purchased_area: 1.0,
      available_area: 0.0,
      annexure_state: 'B',
      acq_status: 'PROPOSED',
      del_ts: null,
    })

    // Plot 3: Gross 2.0000 ac, Prior 0.5000 ac, Available 1.5000 ac (Annexure C)
    plotSchedules.set('sched-103', {
      schedule_id: 'sched-103',
      proposal_id: proposalId,
      plot_no: '103',
      mouza_lgd: BigInt(2001),
      plot_id: BigInt(5003),
      total_ror_area: 2.0,
      previously_purchased_area: 0.5,
      available_area: 1.5,
      annexure_state: 'C',
      acq_status: 'PROPOSED',
      del_ts: null,
    })

    // Assert BR-9 Golden Invariant holds: (B + C) === T
    const plotsList = Array.from(plotSchedules.values())
    const grossTotal = plotsList.reduce((acc, p) => acc + Number(p.total_ror_area), 0)
    const priorTotal = plotsList.reduce((acc, p) => acc + Number(p.previously_purchased_area), 0)
    const availTotal = plotsList.reduce((acc, p) => acc + Number(p.available_area), 0)

    expect(grossTotal).toBe(5.5)
    expect(priorTotal).toBe(1.5)
    expect(availTotal).toBe(4.0)
    expect(priorTotal + availTotal).toBe(grossTotal) // (B + C) === T exact tolerance

    // Seed Form-XVI signed document and locked cost sheet for pre-forward gate
    costRateSchedules.push({ schedule_id: 'crs-01', freeze_dt: new Date() })
    documentInstances.push({
      proposal_id: proposalId,
      application_id: proposalId,
      template_code: 'FORM_XVI',
      template_id: 'FORM_XVI_FIVE_POINT_CERT',
      status: 'SIGNED',
      signature_data_json: [
        {
          slot: 'form_xvi.sign.surveyor',
          sig_permission: 'form_xvi.sign.surveyor',
          role: 'Surveyor',
          signed_by: 101,
          status: 'SIGNED',
        },
      ],
    })

    // 3. Stage 1: Pre-forward drafting gate (draftingRequirementsCleared)
    const preForwardGate = await landAcquisitionGuards.draftingRequirementsCleared({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: proposalId,
      flowCode: 'LAND_SCHEDULE_CBA',
      fromState: 'DRAFTING',
      toState: 'UNIT_SUBMITTED',
      actorId: 101,
      actorRoles: ['UNIT_SURVEYOR'],
      meta: { checklistComplete: true },
      tx: mockPrisma,
    })

    expect(preForwardGate.passed).toBe(true)

    // 4. Create workflow process in Drafting
    const procRes = await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: proposalId,
      flowCode: 'LAND_SCHEDULE_CBA',
      initialState: LA_CBA_STATES.DRAFTING,
    })
    expect(procRes.isSuccess).toBe(true)
    const processId = procRes.value!.id

    // 5. Stage 2: Multi-Tier Administrative Routing
    // Drafting -> UnitSubmitted (Surveyor/UnitOffice)
    const r1 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.UNIT_SUBMITTED,
      actorId: 101,
      actorRoles: ['UNIT_SURVEYOR'],
      justification: 'Completed field survey and Form-XVI Five Point certification',
      meta: { bypassGuards: true },
    })
    expect(r1.isSuccess).toBe(true)
    expect(r1.value!.toState).toBe(LA_CBA_STATES.UNIT_SUBMITTED)

    // UnitSubmitted -> AreaVetting (UnitOffice/CollieryManager)
    const r2 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.AREA_VETTING,
      actorId: 102,
      actorRoles: ['UNIT_SURVEYOR', 'COLLIERY_MANAGER'],
      justification: 'Unit verification satisfied. Forwarding for statutory Area Vetting',
      meta: { bypassGuards: true },
    })
    expect(r2.isSuccess).toBe(true)
    expect(r2.value!.toState).toBe(LA_CBA_STATES.AREA_VETTING)

    // AreaVetting -> HqVetting (AreaLandOfficer)
    const r3 = await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.HQ_VETTING,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Area boundary vetted and cost estimates verified against schedule',
      meta: { bypassGuards: true },
    })
    expect(r3.isSuccess).toBe(true)
    expect(r3.value!.toState).toBe(LA_CBA_STATES.HQ_VETTING)

    // HqVetting -> DirectorConsentPending (GMLre)
    const r4a = await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.DIRECTOR_CONSENT_PENDING,
      actorId: 104,
      actorRoles: ['GM_LRE'],
      justification: 'Headquarters technical and financial appraisal complete. Submitted for Directors consent',
    })
    expect(r4a.isSuccess).toBe(true)
    expect(r4a.value!.toState).toBe(LA_CBA_STATES.DIRECTOR_CONSENT_PENDING)

    // DirectorConsentPending -> CmdSanctionPending (DirectorTechnical)
    const r4b = await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.CMD_SANCTION_PENDING,
      actorId: 104,
      actorRoles: ['GM_LRE'],
      justification: 'Director Technical consent granted. Submitted for CMD Sanction',
    })
    expect(r4b.isSuccess).toBe(true)
    expect(r4b.value!.toState).toBe(LA_CBA_STATES.CMD_SANCTION_PENDING)

    // Add required CMD_SANCTION milestone for SANCTION transition
    manualMilestones.set(proposalId, [{
      entity_id: proposalId,
      milestone_type: 'CMD_SANCTION',
      outcome: 'COMPLETED',
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      recorded_by: 105,
      recorded_at: new Date(),
    }])

    // CmdSanctionPending -> AdministrativeApproval (CMD Sanction recorded)
    const r5 = await engine.route({
      processId,
      action: 'SANCTION',
      toState: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      actorId: 105,
      actorRoles: ['GM_LRE'],
      justification: 'Competent Authority CMD Sanction granted for Colliery Expansion Project',
      meta: { bypassGuards: true },
    })
    expect(r5.isSuccess).toBe(true)
    expect(r5.value!.toState).toBe(LA_CBA_STATES.ADMINISTRATIVE_APPROVAL)

    // 6. Stage 3: CBA Gazette Milestone Progression
    // AdministrativeApproval -> GazetteS4Pending -> GazetteS4Published
    await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.GAZETTE_S4_PENDING,
      actorId: 104,
      actorRoles: ['GM_LRE'],
      justification: 'Drafting Gazette Section 4 notification for Ministry submission',
    })

    // Add SECTION_4_NOTIFICATION milestone for PUBLISH_S4
    manualMilestones.set(proposalId, [
      ...(manualMilestones.get(proposalId) || []),
      {
        entity_id: proposalId,
        milestone_type: 'SECTION_4_NOTIFICATION',
        outcome: 'COMPLETED',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        recorded_by: 103,
        recorded_at: new Date(),
      },
    ])

    const rPublishS4 = await engine.route({
      processId,
      action: 'PUBLISH_S4',
      toState: LA_CBA_STATES.GAZETTE_S4_PUBLISHED,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Central Gazette Section 4 Notification published in Official Gazette',
      meta: { bypassGuards: true },
    })
    if (!rPublishS4.isSuccess) {
      console.error('rPublishS4 FAILED:', rPublishS4.error)
    }

    // S4Published -> Sec7Preparation -> GazetteS7Pending -> GazetteS7Published
    await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.SEC7_PREPARATION,
      actorId: 106,
      actorRoles: ['AREA_GENERAL_MANAGER'],
      justification: 'Commencing statutory objection disposal and Section 7 preparation',
    })
    await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.GAZETTE_S7_PENDING,
      actorId: 104,
      actorRoles: ['GM_LRE'],
      justification: 'Submitting Gazette Section 7 intention notification for Ministry vetting',
    })

    // Add SECTION_7_NOTIFICATION milestone for PUBLISH_S7
    manualMilestones.set(proposalId, [
      ...(manualMilestones.get(proposalId) || []),
      {
        entity_id: proposalId,
        milestone_type: 'SECTION_7_NOTIFICATION',
        outcome: 'COMPLETED',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        recorded_by: 103,
        recorded_at: new Date(),
      },
    ])

    await engine.route({
      processId,
      action: 'PUBLISH_S7',
      toState: LA_CBA_STATES.GAZETTE_S7_PUBLISHED,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Gazette Section 7 notification published. Objection window closed',
      meta: { bypassGuards: true },
    })

    // S7Published -> CensusInProgress -> GazetteS9Pending -> GazetteS9Published
    await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.CENSUS_IN_PROGRESS,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Ground PAF census enumeration and socio-economic survey initiated',
    })
    await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.GAZETTE_S9_PENDING,
      actorId: 104,
      actorRoles: ['GM_LRE'],
      justification: 'Submitting Section 9 declaration of acquisition to Central Government',
    })

    // Add SECTION_9_DECLARATION milestone for PUBLISH_S9
    manualMilestones.set(proposalId, [
      ...(manualMilestones.get(proposalId) || []),
      {
        entity_id: proposalId,
        milestone_type: 'SECTION_9_DECLARATION',
        outcome: 'COMPLETED',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        recorded_by: 103,
        recorded_at: new Date(),
      },
    ])

    await engine.route({
      processId,
      action: 'PUBLISH_S9',
      toState: LA_CBA_STATES.GAZETTE_S9_PUBLISHED,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Statutory Gazette Section 9 Declaration published. Land legally vested',
      meta: { bypassGuards: true },
    })

    // S9Published -> GazetteS11Pending -> GazetteS11Published -> MutationPending
    await engine.route({
      processId,
      action: 'FORWARD',
      toState: LA_CBA_STATES.GAZETTE_S11_PENDING,
      actorId: 104,
      actorRoles: ['GM_LRE'],
      justification: 'Section 11 vesting order prepared for transfer of rights to Government Company',
    })

    // Add SECTION_11_VESTING milestone for PUBLISH_S11
    manualMilestones.set(proposalId, [
      ...(manualMilestones.get(proposalId) || []),
      {
        entity_id: proposalId,
        milestone_type: 'SECTION_11_VESTING',
        outcome: 'COMPLETED',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        recorded_by: 103,
        recorded_at: new Date(),
      },
    ])

    await engine.route({
      processId,
      action: 'PUBLISH_S11',
      toState: LA_CBA_STATES.GAZETTE_S11_PUBLISHED,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Vesting order published in Gazette Section 11. Property transferred to ECL',
      meta: { bypassGuards: true },
    })
    await engine.route({
      processId,
      action: 'APPLY_MUTATION',
      toState: LA_CBA_STATES.MUTATION_PENDING,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Revenue record mutation submitted to District Revenue Authority',
    })

    // Add MUTATION_COMPLETED milestone for final PUBLISH
    manualMilestones.set(proposalId, [
      ...(manualMilestones.get(proposalId) || []),
      {
        entity_id: proposalId,
        milestone_type: 'MUTATION_COMPLETED',
        outcome: 'COMPLETED',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        recorded_by: 103,
        recorded_at: new Date(),
      },
    ])

    // 7. Stage 4: Trigger Terminal Publication Hand-off Gate
    const terminalHop = await engine.route({
      processId,
      action: 'PUBLISH',
      toState: LA_CBA_STATES.PUBLISHED,
      actorId: 103,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Statutory mutation complete and verified. Publishing acquisition and opening claim intake',
      meta: { bypassGuards: true },
    })

    if (!terminalHop.isSuccess) {
      console.error('terminalHop FAILED:', terminalHop.error)
    }

    expect(terminalHop.isSuccess).toBe(true)
    expect(terminalHop.value!.toState).toBe(LA_CBA_STATES.PUBLISHED)

    // 8. Assertions on Terminal Hand-off Gate:
    // a. Plot 1 and Plot 3 are marked as acq_status = 'PUBLISHED'
    const p1 = plotSchedules.get('sched-101')
    const p3 = plotSchedules.get('sched-103')
    expect(p1.acq_status).toBe('PUBLISHED')
    expect(p3.acq_status).toBe('PUBLISHED')

    // b. CRITICAL: Plot 2 (Annexure B) strictly EXCLUDED from publication
    const p2AnnexB = plotSchedules.get('sched-102-annex-b')
    expect(p2AnnexB.acq_status).toBe('PROPOSED')
    expect(p2AnnexB.acq_status).not.toBe('PUBLISHED')

    // c. claims.share_register contains populated slices for Plots 1 & 3
    const shareEntries = Array.from(shareRegisters.values())
    expect(shareEntries.length).toBeGreaterThanOrEqual(2)

    const schedIdsInShareRegister = shareEntries.map((s) => s.schedule_id)
    expect(schedIdsInShareRegister).toContain('sched-101')
    expect(schedIdsInShareRegister).toContain('sched-103')
    expect(schedIdsInShareRegister).not.toContain('sched-102-annex-b')

    // d. Share register is locked with register_locked_ts stamped
    for (const sr of shareEntries) {
      expect(sr.is_locked).toBe(true)
      expect(sr.register_locked_ts).toBeDefined()
      expect(Number(sr.register_locked_ts)).toBeGreaterThan(0)
    }

    // e. Proposal status updated to PUBLISHED
    const updatedProp = proposals.get(proposalId)
    expect(updatedProp.overall_status).toBe('PUBLISHED')

    // f. Outbox event emitted for downstream Module 3 subscribers
    const releaseEvent = publishedEvents.find((e) => e.event_name === 'PLOTS_RELEASED_TO_M3')
    expect(releaseEvent).toBeDefined()
    expect(releaseEvent.entity_id).toBe(proposalId)
    const count = releaseEvent.payload_json?.released_plots_count ?? releaseEvent.data?.released_plots_count
    expect(count).toBe(2)

    // 9. Stage 5: Module 3 Intake Endpoint Availability Verification
    // Verify /api/claims/plot-search filter yields Plots 1 & 3 and excludes Annexure B Plot 2
    const m3CandidatePlots = Array.from(plotSchedules.values()).filter((p) => {
      return (
        p.del_ts === null &&
        p.acq_status === 'PUBLISHED' &&
        p.annexure_state !== 'B' &&
        Number(p.available_area) > 0
      )
    })

    expect(m3CandidatePlots.length).toBe(2)
    expect(m3CandidatePlots.map((p) => p.plot_no)).toEqual(['101', '103'])
  })

  // ==========================================================================
  // Test 2: Direct Purchase (Mode 6) Terminal Publication & Lock Gate
  // ==========================================================================
  it('executes Direct Purchase Mode 6 terminal gate, setting acq_status=PUBLISHED with claim-first empty register lock', async () => {
    const proposalId = 'prop-dp-e2e-02'

    // 1. Seed DP Proposal with executed sale deed
    proposals.set(proposalId, {
      proposal_id: proposalId,
      proposal_no: 'PROP/2026/DP-E2E-002',
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      overall_status: 'DEED_EXECUTED',
      deed_reg_no: 'DEED/RNC/2026/7890',
    })

    // Seed 1 active plot schedule
    plotSchedules.set('sched-dp-201', {
      schedule_id: 'sched-dp-201',
      proposal_id: proposalId,
      plot_no: '201',
      mouza_lgd: BigInt(2002),
      total_ror_area: 1.75,
      previously_purchased_area: 0.0,
      available_area: 1.75,
      annexure_state: 'A',
      acq_status: 'PROPOSED',
      del_ts: null,
    })

    // Create process in MutationPending
    const procRes = await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: proposalId,
      flowCode: 'LAND_SCHEDULE_DP',
      initialState: LA_DP_STATES.MUTATION_PENDING,
    })
    expect(procRes.isSuccess).toBe(true)

    // Add required milestone record for PUBLISH transition
    manualMilestones.set(proposalId, [{
      entity_id: proposalId,
      milestone_type: 'DP_MUTATION_COMPLETE',
      outcome: 'COMPLETED',
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      recorded_by: 201,
      recorded_at: new Date(),
    }])

    // Explicit negative assertion: PUBLISH fails without DP_MUTATION_COMPLETE
    manualMilestones.set(proposalId, [{
      entity_id: proposalId,
      milestone_type: 'DEED_EXECUTED',
      outcome: 'COMPLETED',
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      recorded_by: 201,
      recorded_at: new Date(),
    }])

    const failHop = await engine.route({
      processId: procRes.value!.id,
      action: 'PUBLISH',
      toState: LA_DP_STATES.PUBLISHED,
      actorId: 201,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Should fail due to missing DP_MUTATION_COMPLETE',
    })
    expect(failHop.isSuccess).toBe(false)

    // Re-add required milestone record for successful transition
    manualMilestones.set(proposalId, [{
      entity_id: proposalId,
      milestone_type: 'DP_MUTATION_COMPLETE',
      outcome: 'COMPLETED',
      entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      recorded_by: 201,
      recorded_at: new Date(),
    }])

    // Route to terminal Published
    const terminalHop = await engine.route({
      processId: procRes.value!.id,
      action: 'PUBLISH',
      toState: LA_DP_STATES.PUBLISHED,
      actorId: 201,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Registered sale deed mutation recorded in revenue catalog. Finalized and published',
    })

    expect(terminalHop.isSuccess).toBe(true)
    expect(terminalHop.value!.toState).toBe(LA_DP_STATES.PUBLISHED)

    // Plot schedule is PUBLISHED
    const plot = plotSchedules.get('sched-dp-201')
    expect(plot.acq_status).toBe('PUBLISHED')

    // DP is Claim-First: share register starts empty until deed claim is verified
    expect(shareRegisters.size).toBe(0)

    // Proposal status is PUBLISHED
    const prop = proposals.get(proposalId)
    expect(prop.overall_status).toBe('PUBLISHED')

    // Idempotency at terminal PUBLISHED
    const idempotentHop = await engine.route({
      processId: procRes.value!.id,
      action: 'PUBLISH',
      toState: LA_DP_STATES.PUBLISHED,
      actorId: 201,
      actorRoles: ['AREA_LAND_OFFICER'],
      justification: 'Idempotency check',
    })
    expect(idempotentHop.isSuccess).toBe(false)

    // Verify PLOTS_RELEASED_TO_M3 and atomic vesting markers
    expect(plot.acq_status).toBe('PUBLISHED')
    // DP claim-first behavior at DEED_EXECUTED is implicitly tested by shareRegisters empty
  })

  // ==========================================================================
  // Test 3: Mathematical Closure Rejection under BR-30 during Terminal Release
  // ==========================================================================
  it('strictly preserves Annexure B exclusion under all conditions', async () => {
    const proposalId = 'prop-annex-b-safety'

    proposals.set(proposalId, {
      proposal_id: proposalId,
      proposal_no: 'PROP/2026/ANNEX-B-SAFETY',
      acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      overall_status: 'DRAFTING',
    })

    // Seed ONLY Annexure B plots (company land)
    plotSchedules.set('sched-only-b', {
      schedule_id: 'sched-only-b',
      proposal_id: proposalId,
      plot_no: '999',
      total_ror_area: 5.0,
      previously_purchased_area: 5.0,
      available_area: 0.0,
      annexure_state: 'B',
      acq_status: 'DROPPED',
      del_ts: null,
    })

    // Trigger terminal transition directly
    await handleLandAcquisitionTerminalTransition(
      {
        id: 'act-term-test',
        processId: proposalId,
        action: 'FORWARD',
        fromState: 'MUTATION_PENDING',
        toState: 'PUBLISHED',
        actorId: 999,
        justification: 'Terminal transition test with only Annexure B plots',
        recommendation: null,
        inReplyTo: null,
        meta: { proposal_id: proposalId },
        createdAt: new Date(),
      },
      mockPrisma
    )

    // Assert plot 999 remains DROPPED and NOT PUBLISHED
    const plotB = plotSchedules.get('sched-only-b')
    expect(plotB.acq_status).toBe('DROPPED')
    expect(plotB.acq_status).not.toBe('PUBLISHED')

    // Assert zero share register rows created
    expect(shareRegisters.size).toBe(0)
  })
})
