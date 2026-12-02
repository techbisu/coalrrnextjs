// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

interface ColonyRow {
  colony_id: string
  colony_code: string
  colony_name: string
  proj_cd: string | null
  mouza_lgd: bigint | null
  total_plots: number
  is_urban: boolean
  status: string
  civic_amenities_certified: boolean
  civic_amenities_certified_at: Date | null
  civic_amenities_certified_by: string | null
  entry_by: string | null
  entry_ts: Date
  updt_by: string | null
  updt_ts: Date | null
}

interface ColonyTestDbState {
  colonies: Map<string, ColonyRow>
  colonyPlots: Map<string, any>
  allotments: Map<string, any>
  processes: Map<string, any>
  actions: any[]
  milestones: Map<string, any>
  entityFlags: any[]
  milestoneDefinitions: Map<string, any>
}

const { state, resetState, mockDb } = vi.hoisted(() => {
  const s: ColonyTestDbState = {
    colonies: new Map(),
    colonyPlots: new Map(),
    allotments: new Map(),
    processes: new Map(),
    actions: [],
    milestones: new Map(),
    entityFlags: [],
    milestoneDefinitions: new Map(),
  }

  function reset() {
    s.colonies.clear()
    s.colonyPlots.clear()
    s.allotments.clear()
    s.processes.clear()
    s.actions = []
    s.milestones.clear()
    s.entityFlags = []
    s.milestoneDefinitions.clear()

    s.milestoneDefinitions.set('RNR_COLONY:RNR_CMD_SANCTION', {
      id: 'msdef-rnr-cmd',
      module_code: 'RNR_COLONY',
      milestone_code: 'RNR_CMD_SANCTION',
      name: 'CMD Administrative Sanction for Resettlement Colony',
      entity_type: 'rnr_colony',
      is_active: true,
      milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
    })
    s.milestoneDefinitions.set('RNR_COLONY:RNR_BOARD_APPROVAL', {
      id: 'msdef-rnr-board',
      module_code: 'RNR_COLONY',
      milestone_code: 'RNR_BOARD_APPROVAL',
      name: 'Corporate Board Resolution for Resettlement Colony',
      entity_type: 'rnr_colony',
      is_active: true,
      milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
    })
  }

  function cloneState(): ColonyTestDbState {
    return {
      colonies: new Map(Array.from(s.colonies.entries()).map(([k, v]) => [k, { ...v }])),
      colonyPlots: new Map(Array.from(s.colonyPlots.entries()).map(([k, v]) => [k, { ...v }])),
      allotments: new Map(Array.from(s.allotments.entries()).map(([k, v]) => [k, { ...v }])),
      processes: new Map(Array.from(s.processes.entries()).map(([k, v]) => [k, { ...v }])),
      actions: s.actions.map((a) => ({ ...a })),
      milestones: new Map(Array.from(s.milestones.entries()).map(([k, v]) => [k, { ...v }])),
      entityFlags: s.entityFlags.map((f) => ({ ...f })),
      milestoneDefinitions: s.milestoneDefinitions,
    }
  }

  let seq = 0
  const nextId = (prefix: string) => `${prefix}-${++seq}`

  function matchesProcWhere(p: any, cond: any): boolean {
    if (!cond) return true
    if (Array.isArray(cond.OR)) {
      return cond.OR.some((sub: any) => matchesProcWhere(p, sub))
    }
    const types = Array.isArray(cond.entity_type?.in)
      ? cond.entity_type.in
      : cond.entity_type
      ? [cond.entity_type]
      : null
    if (types && !types.includes(p.entity_type)) return false
    const ids = Array.isArray(cond.entity_id?.in)
      ? cond.entity_id.in
      : cond.entity_id
      ? [cond.entity_id]
      : null
    if (ids && !ids.includes(p.entity_id)) return false
    if (cond.flow_code && p.flow_code !== cond.flow_code) return false
    return true
  }

  function findColonyInState(target: ColonyTestDbState, idOrCode: string): ColonyRow | undefined {
    const raw = idOrCode.trim()
    const upper = raw.toUpperCase()
    const byCode = target.colonies.get(upper)
    if (byCode) return byCode
    for (const c of target.colonies.values()) {
      if (c.colony_id === raw) return c
    }
    return undefined
  }

  function buildClient(target: ColonyTestDbState): any {
    return {
      $transaction: async (cb: (tx: any) => Promise<any>) => {
        const snapshot = cloneState()
        const txClient = buildClient(snapshot)
        const res = await cb(txClient)
        if (res && typeof res === 'object' && 'isFailure' in res && res.isFailure) {
          return res
        }
        s.colonies = snapshot.colonies
        s.colonyPlots = snapshot.colonyPlots
        s.allotments = snapshot.allotments
        s.processes = snapshot.processes
        s.actions = snapshot.actions
        s.milestones = snapshot.milestones
        s.entityFlags = snapshot.entityFlags
        return res
      },
      $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join(' ')

        if (sql.includes('FROM public.process')) {
          const proc = target.processes.get(String(values[0]))
          return proc ? [{ ...proc }] : []
        }

        if (sql.includes('UPDATE rnr.colony') && sql.includes('civic_amenities_certified = TRUE')) {
          const actor = String(values[0])
          const idOrCode = String(values[2] ?? values[1])
          const col = findColonyInState(target, idOrCode)
          if (!col || col.status.toUpperCase() !== 'ACTIVE') return []
          col.civic_amenities_certified = true
          col.civic_amenities_certified_at = new Date()
          col.civic_amenities_certified_by = actor
          col.updt_by = actor
          col.updt_ts = new Date()
          return [{ ...col }]
        }

        if (sql.includes('FROM rnr.colony c') || /\bFROM rnr\.colony\b(?!_plot)/.test(sql)) {
          if (values.length === 0) {
            return Array.from(target.colonies.values()).map((c) => ({ ...c }))
          }
          const col = findColonyInState(target, String(values[0]))
          return col ? [{ ...col }] : []
        }

        if (sql.includes('FROM rnr.colony_plot')) {
          const code = String(values[0]).trim().toUpperCase()
          const plotNo = String(values[1]).trim().toUpperCase()
          const p = target.colonyPlots.get(`${code}:${plotNo}`)
          return p ? [{ ...p }] : []
        }

        if (sql.includes('FROM rnr.plot_allotment pa')) {
          const a = target.allotments.get(String(values[0]))
          return a ? [{ ...a }] : []
        }

        return []
      }),
      $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join(' ')
        if (sql.includes('UPDATE rnr.colony') && sql.includes('SET status =')) {
          const toState = String(values[0])
          const actor = String(values[1])
          const idOrCode = String(values[2])
          const col = findColonyInState(target, idOrCode)
          if (col) {
            col.status = toState
            col.updt_by = actor
            col.updt_ts = new Date()
            return 1
          }
          return 0
        }
        return 0
      }),
      colony: {
        create: vi.fn(async ({ data }: any) => {
          const code = String(data.colony_code).trim().toUpperCase()
          if (target.colonies.has(code)) {
            const err: any = new Error('Unique constraint')
            err.code = 'P2002'
            throw err
          }
          const row: ColonyRow = {
            colony_id: data.colony_id || `11111111-1111-4111-8111-${String(++seq).padStart(12, '0')}`,
            colony_code: code,
            colony_name: data.colony_name,
            proj_cd: data.proj_cd ?? null,
            mouza_lgd: data.mouza_lgd ?? null,
            total_plots: data.total_plots,
            is_urban: Boolean(data.is_urban),
            status: data.status || 'PENDING_APPROVAL',
            civic_amenities_certified: false,
            civic_amenities_certified_at: null,
            civic_amenities_certified_by: null,
            entry_by: data.entry_by ?? 'system',
            entry_ts: new Date(),
            updt_by: null,
            updt_ts: null,
          }
          target.colonies.set(code, row)
          return { ...row }
        }),
        findFirst: vi.fn(async ({ where }: any) => {
          if (!where) return null
          const candidates = Array.isArray(where.OR) ? where.OR : [where]
          for (const c of target.colonies.values()) {
            for (const cond of candidates) {
              if (cond.colony_id && c.colony_id === cond.colony_id) return { ...c }
              if (cond.colony_code) {
                const targetCode =
                  typeof cond.colony_code === 'string'
                    ? cond.colony_code
                    : cond.colony_code.equals
                if (targetCode && c.colony_code.toUpperCase() === targetCode.toUpperCase()) {
                  return { ...c }
                }
              }
            }
          }
          return null
        }),
        findUnique: vi.fn(async ({ where }: any) => {
          if (where?.colony_code) {
            const c = target.colonies.get(String(where.colony_code).toUpperCase())
            return c ? { ...c } : null
          }
          if (where?.colony_id) {
            for (const c of target.colonies.values()) {
              if (c.colony_id === where.colony_id) return { ...c }
            }
          }
          return null
        }),
        findMany: vi.fn(async ({ where }: any = {}) => {
          return Array.from(target.colonies.values())
            .filter((c) => !where?.proj_cd || c.proj_cd === where.proj_cd)
            .map((c) => ({ ...c }))
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          const candidates = Array.isArray(where?.OR) ? where.OR : [where]
          let count = 0
          for (const c of target.colonies.values()) {
            const matched = candidates.some(
              (cond: any) =>
                (cond.colony_id && c.colony_id === cond.colony_id) ||
                (cond.colony_code && c.colony_code.toUpperCase() === String(cond.colony_code).toUpperCase())
            )
            if (matched) {
              if (data.status !== undefined) c.status = data.status
              count++
            }
          }
          return { count }
        }),
      },
      colony_plot: {
        createMany: vi.fn(async ({ data }: any) => {
          for (const p of data) {
            const key = `${String(p.colony_code).toUpperCase()}:${String(p.plot_no).toUpperCase()}`
            if (!target.colonyPlots.has(key)) {
              target.colonyPlots.set(key, { ...p })
            }
          }
          return { count: data.length }
        }),
        groupBy: vi.fn(async () => []),
      },
      plot_allotment: {},
      process: {
        findFirst: vi.fn(async ({ where }: any) => {
          for (const p of target.processes.values()) {
            if (matchesProcWhere(p, where)) return { ...p }
          }
          return null
        }),
        findUnique: vi.fn(async ({ where }: any) => {
          const p = target.processes.get(where.id)
          return p ? { ...p } : null
        }),
        create: vi.fn(async ({ data }: any) => {
          const proc = {
            id: nextId('proc'),
            entity_type: data.entity_type,
            entity_id: data.entity_id,
            flow_code: data.flow_code,
            state: data.state,
            claimed_by: data.claimed_by ?? null,
            pending_review: data.pending_review ?? null,
            state_entered_at: new Date(),
            created_at: new Date(),
          }
          target.processes.set(proc.id, proc)
          return { ...proc }
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = target.processes.get(where.id)
          if (!existing) return null
          const updated = { ...existing, ...data }
          target.processes.set(where.id, updated)
          return { ...updated }
        }),
      },
      workflow_action: {
        findFirst: vi.fn(async ({ where }: any) => {
          const list = target.actions.filter((a) => a.process_id === where?.process_id)
          return list.length > 0 ? { ...list[list.length - 1] } : null
        }),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: nextId('act'), ...data, created_at: new Date() }
          target.actions.push(rec)
          return { ...rec }
        }),
      },
      milestone_definition: {
        findFirst: vi.fn(async ({ where }: any) => {
          const key = `${where?.module_code}:${where?.milestone_code}`
          return target.milestoneDefinitions.get(key) ?? null
        }),
      },
      manual_milestone: {
        findFirst: vi.fn(async ({ where }: any) => {
          for (const m of target.milestones.values()) {
            if (where?.entity_id && m.entity_id !== where.entity_id) continue
            if (where?.milestone_type && m.milestone_type !== where.milestone_type) continue
            if (where?.outcome && m.outcome !== where.outcome) continue
            if (where?.entity_type) {
              const allowed = Array.isArray(where.entity_type?.in)
                ? where.entity_type.in
                : [where.entity_type]
              if (!allowed.includes(m.entity_type)) continue
            }
            return { ...m }
          }
          return null
        }),
        findMany: vi.fn(async ({ where }: any) => {
          return Array.from(target.milestones.values()).filter((m) => {
            if (where?.entity_id && m.entity_id !== where.entity_id) return false
            if (where?.entity_type) {
              const allowed = Array.isArray(where.entity_type?.in)
                ? where.entity_type.in
                : [where.entity_type]
              if (!allowed.includes(m.entity_type)) return false
            }
            return true
          })
        }),
        create: vi.fn(async ({ data }: any) => {
          const rec = {
            id: nextId('ms'),
            ...data,
            entry_ts: BigInt(Math.floor(Date.now() / 1000)),
          }
          target.milestones.set(rec.id, rec)
          return { ...rec }
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const existing = target.milestones.get(where.id)
          if (!existing) return null
          const updated = { ...existing, ...data }
          target.milestones.set(where.id, updated)
          return { ...updated }
        }),
        delete: vi.fn(async ({ where }: any) => {
          target.milestones.delete(where.id)
          return { id: where.id }
        }),
      },
      entity_flag: {
        findFirst: vi.fn(async ({ where }: any) => {
          return (
            target.entityFlags.find(
              (f) => f.entity_id === where?.entity_id && f.flag_code === where?.flag_code
            ) ?? null
          )
        }),
      },
    }
  }

  reset()
  return {
    state: s,
    resetState: reset,
    mockDb: buildClient(s),
  }
})

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async () => undefined),
  },
}))

import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import { RNR_COLONY_STATES, rnrColonyFlow } from '@/core/workflow/flows/rnr.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { PrismaColonyPlotRepository } from '@/infrastructure/persistence/repositories/PrismaColonyPlotRepository'
import { CreateColonyUseCase } from '@/application/use-cases/rnr-payrolls/CreateColonyUseCase'
import { AdvanceRnrColonyWorkflowUseCase } from '@/application/use-cases/rnr-payrolls/AdvanceRnrColonyWorkflowUseCase'
import { CertifyColonyAmenitiesUseCase } from '@/application/use-cases/rnr-payrolls/CertifyColonyAmenitiesUseCase'
import { AllotColonyPlotUseCase } from '@/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase'
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import '@/core/workflow/services/ProposalMilestoneProgressionService'
import { rnrGuards } from '@/modules/rnr-payrolls/workflow/rnr.guards'
import { InMemoryColonyPlotRepository } from '@/infrastructure/persistence/repositories/InMemoryColonyPlotRepository'

describe('Resettlement Colony Approval Workflow & Amenities Certification (Wave 3 Step 2)', () => {
  let repo: PrismaColonyPlotRepository
  let engine: WorkflowSpineEngine
  let createColonyUseCase: CreateColonyUseCase
  let advanceColonyUseCase: AdvanceRnrColonyWorkflowUseCase
  let certifyAmenitiesUseCase: CertifyColonyAmenitiesUseCase

  const unitActor = {
    id: 101,
    roles: ['Project Agent'],
    permissions: ['tier.unit_office', 'rnr.view', 'rnr.create', 'rnr.assemble'],
  }
  const areaLandOfficer = {
    id: 201,
    roles: ['Area Land Officer'],
    permissions: ['tier.area_office', 'rnr.view', 'rnr.area_vet'],
  }
  const areaGm = {
    id: 202,
    roles: ['Area General Manager'],
    permissions: ['tier.area_office', 'rnr.view', 'rnr.area_vet'],
  }
  const hqGmLre = {
    id: 301,
    roles: ['GM LRE'],
    permissions: ['tier.hq_office', 'rnr.view', 'rnr.hq_vet', 'workflow.approve'],
  }

  beforeEach(() => {
    resetState()
    repo = new PrismaColonyPlotRepository()
    engine = new WorkflowSpineEngine({
      prisma: mockDb,
      flows: FLOWS as any,
      guards: GUARDS,
      plugins: [...MODULE_PLUGINS],
    })
    createColonyUseCase = new CreateColonyUseCase(repo, { engine })
    advanceColonyUseCase = new AdvanceRnrColonyWorkflowUseCase({
      engine,
      colonyPlotRepo: repo,
    })
    certifyAmenitiesUseCase = new CertifyColonyAmenitiesUseCase(repo)
  })

  it('registers RNR_COLONY flow and plugin with strict UPPER_SNAKE_CASE states', () => {
    expect(FLOWS[MODULE_CODES.RNR_COLONY]).toBe(rnrColonyFlow)
    expect(rnrColonyFlow.flowCode).toBe(WORKFLOW_CODES.RNR_COLONY)
    expect(rnrColonyFlow.initialState).toBe('PENDING_APPROVAL')
    expect(Object.keys(rnrColonyFlow.states)).toEqual([
      'PENDING_APPROVAL',
      'UNIT_SUBMITTED',
      'AREA_VETTING',
      'HQ_VETTING',
      'ACTIVE',
      'REJECTED',
    ])
    expect(MODULE_PLUGINS.some((p) => p.flowCode === 'RNR_COLONY')).toBe(true)
  })

  it('creates colony in PENDING_APPROVAL, initializes RNR_COLONY process, and blocks plot allotment until ACTIVE', async () => {
    const createRes = await createColonyUseCase.execute({
      colony_code: 'COL-NEW-01',
      colony_name: 'Birsa Model Resettlement Colony',
      proj_cd: 'PROJ-01',
      mouza_lgd: 340012,
      total_plots: 5,
      is_urban: true,
      entry_by: '101',
    })

    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) return

    expect(createRes.value.status).toBe('PENDING_APPROVAL')
    expect(createRes.value.civic_amenities_certified).toBe(false)
    expect(createRes.value.process_id).toBeDefined()

    const procRes = await engine.getProcessByEntity(
      CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      createRes.value.colony_id,
      WORKFLOW_CODES.RNR_COLONY
    )
    expect(procRes.isSuccess).toBe(true)
    if (procRes.isSuccess) {
      expect(procRes.value.state).toBe(RNR_COLONY_STATES.PENDING_APPROVAL)
    }

    // AllotColonyPlotUseCase rejects PENDING_APPROVAL colonies
    const memRepo = new InMemoryColonyPlotRepository()
    memRepo.seedColony({
      colony_id: createRes.value.colony_id,
      colony_code: 'COL-NEW-01',
      colony_name: createRes.value.colony_name,
      proj_cd: 'PROJ-01',
      status: 'PENDING_APPROVAL',
    })
    memRepo.seedPlots([
      { id: 'p1', colony_code: 'COL-NEW-01', plot_no: 'P-001', area_sqm: 100, status: 'VACANT' },
    ])
    const allotUseCase = new AllotColonyPlotUseCase(memRepo)
    const allotRes = await allotUseCase.execute({
      paf_id: 'PAF-1',
      colony_code: 'COL-NEW-01',
      plot_no: 'P-001',
      year: 2026,
      pafFamily: {
        paf_id: 'PAF-1',
        acq_mode_id: 'CBA',
        family_head_name: 'Test Head',
        category: 'HOMESTEAD_LOSER',
        housing_option: 'PLOT',
        paf_assets: [{ asset_id: 'a1', asset_class: 'STRUCTURE', asset_type: 'HOMESTEAD' }],
      },
    })
    expect(allotRes.isSuccess).toBe(false)
    expect(allotRes.error).toContain('COLONY_NOT_ACTIVE')

    // Step 4 plotVacant guard also rejects while colony is PENDING_APPROVAL
    state.allotments.set('allot-1', {
      allotment_id: 'allot-1',
      allotment_ref: 'ALLOT/COL-NEW-01/2026/0001',
      paf_id: 'PAF-1',
      colony_code: 'COL-NEW-01',
      plot_no: 'P-001',
      plot_area_sqm: 100,
      allotted_at: new Date(),
      status: 'DRAFT',
    })
    const guardPending = await rnrGuards.plotVacant({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: 'allot-1',
      flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
      fromState: 'COLONY_PLOT_DRAFTED',
      toState: 'PLOT_SELECTED',
      actorId: 101,
      actorRoles: ['Surveyor'],
      tx: mockDb,
    })
    expect(guardPending.passed).toBe(false)
    expect(guardPending.reason).toContain("must be 'ACTIVE'")
  })

  it('advances PENDING_APPROVAL -> UNIT_SUBMITTED -> AREA_VETTING -> HQ_VETTING and blocks HQ_VETTING -> ACTIVE without RNR_CMD_SANCTION', async () => {
    const createRes = await createColonyUseCase.execute({
      colony_code: 'COL-WF-01',
      colony_name: 'Colony Workflow Verification Site',
      proj_cd: 'PROJ-01',
      mouza_lgd: 340012,
      total_plots: 3,
      is_urban: false,
      entry_by: '101',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) return
    const colonyId = createRes.value.colony_id

    // 1. Rejects missing actor or short justification
    const noActor = await advanceColonyUseCase.execute({
      colonyIdOrCode: 'COL-WF-01',
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: { id: 0, roles: ['Project Agent'], permissions: ['tier.unit_office'] },
      justification: 'Valid justification over 20 characters',
    })
    expect(noActor.isFailure).toBe(true)
    expect(noActor.error).toContain('ACTOR_REQUIRED')

    const shortJust = await advanceColonyUseCase.execute({
      colonyIdOrCode: 'COL-WF-01',
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: unitActor,
      justification: 'Too short',
    })
    expect(shortJust.isFailure).toBe(true)
    expect(shortJust.error).toContain('JUSTIFICATION_TOO_SHORT')

    // 2. Rejects offline CMD / Board actors
    const offlineCmd = await advanceColonyUseCase.execute({
      colonyIdOrCode: 'COL-WF-01',
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: { id: 999, roles: ['CMD'], permissions: ['tier.hq_office'] },
      justification: 'Attempted direct CMD software action should be rejected',
    })
    expect(offlineCmd.isFailure).toBe(true)
    expect(offlineCmd.error).toContain('OFFLINE_AUTHORITY_FORBIDDEN')

    // 3. PENDING_APPROVAL -> UNIT_SUBMITTED
    const step1 = await advanceColonyUseCase.execute({
      colonyIdOrCode: 'COL-WF-01',
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: unitActor,
      justification: 'Colony master layout and site coordinates verified by unit team',
    })
    expect(step1.isSuccess).toBe(true)
    expect((await repo.findColonyByCode('COL-WF-01'))?.status).toBe('UNIT_SUBMITTED')

    // 4. UNIT_SUBMITTED -> AREA_VETTING
    const step2 = await advanceColonyUseCase.execute({
      colonyIdOrCode: 'COL-WF-01',
      action: 'AREA_VET',
      toState: RNR_COLONY_STATES.AREA_VETTING,
      user: areaLandOfficer,
      justification: 'Area Land Cell vetted mouza boundaries and plot demarcation',
    })
    expect(step2.isSuccess).toBe(true)
    expect((await repo.findColonyByCode('COL-WF-01'))?.status).toBe('AREA_VETTING')

    // 5. AREA_VETTING -> HQ_VETTING
    const step3 = await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'APPROVE_AREA',
      toState: RNR_COLONY_STATES.HQ_VETTING,
      user: areaGm,
      justification: 'Area GM approved resettlement colony proposal for HQ L&RE scrutiny',
    })
    expect(step3.isSuccess).toBe(true)
    expect((await repo.findColonyByCode('COL-WF-01'))?.status).toBe('HQ_VETTING')

    // 6. Plot allotment guard still fails while HQ_VETTING
    state.allotments.set('allot-hq', {
      allotment_id: 'allot-hq',
      allotment_ref: 'ALLOT/COL-WF-01/2026/0001',
      paf_id: 'PAF-1',
      colony_code: 'COL-WF-01',
      plot_no: 'P-001',
      plot_area_sqm: 150,
      allotted_at: new Date(),
      status: 'DRAFT',
    })
    const guardHq = await rnrGuards.plotVacant({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: 'allot-hq',
      flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
      fromState: 'COLONY_PLOT_DRAFTED',
      toState: 'PLOT_SELECTED',
      actorId: 101,
      actorRoles: ['Surveyor'],
      tx: mockDb,
    })
    expect(guardHq.passed).toBe(false)
    expect(guardHq.reason).toContain('HQ_VETTING')

    // 7. Advancing HQ_VETTING -> ACTIVE without RNR_CMD_SANCTION milestone fails closed
    const prematureActivate = await advanceColonyUseCase.execute({
      colonyIdOrCode: 'COL-WF-01',
      action: 'ACTIVATE_COLONY',
      toState: RNR_COLONY_STATES.ACTIVE,
      user: hqGmLre,
      justification: 'Attempting activation without CMD sanction milestone recorded',
    })
    expect(prematureActivate.isFailure).toBe(true)
    expect(prematureActivate.error).toContain('milestoneRecorded')
    expect((await repo.findColonyByCode('COL-WF-01'))?.status).toBe('HQ_VETTING')
  })

  it('auto-progresses HQ_VETTING -> ACTIVE and flips rnr.colony.status when RNR_CMD_SANCTION is recorded, then allows CertifyColonyAmenitiesUseCase', async () => {
    const createRes = await createColonyUseCase.execute({
      colony_code: 'COL-AUTO-01',
      colony_name: 'Auto Progress Colony',
      proj_cd: 'PROJ-01',
      mouza_lgd: 340012,
      total_plots: 4,
      is_urban: true,
      entry_by: '101',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) return
    const colonyId = createRes.value.colony_id

    await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: unitActor,
      justification: 'Unit submission with verified resettlement colony layout plan',
    })
    await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'AREA_VET',
      toState: RNR_COLONY_STATES.AREA_VETTING,
      user: areaLandOfficer,
      justification: 'Area vetting cleared all cadastral and mouza land schedules',
    })
    await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'APPROVE_AREA',
      toState: RNR_COLONY_STATES.HQ_VETTING,
      user: areaGm,
      justification: 'Area GM endorsed colony establishment budget and site plan',
    })

    // Cannot certify civic amenities while colony is not ACTIVE
    const prematureCert = await certifyAmenitiesUseCase.execute({
      colonyIdOrCode: 'COL-AUTO-01',
      user: areaGm,
    })
    expect(prematureCert.isFailure).toBe(true)
    expect(prematureCert.error).toContain('COLONY_NOT_ACTIVE')

    // Claim process to HQ GM LRE desk so ManualMilestoneService.validateWorkflowClaim passes
    const procRes = await engine.getProcessByEntity(
      CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      colonyId,
      WORKFLOW_CODES.RNR_COLONY
    )
    expect(procRes.isSuccess).toBe(true)
    if (!procRes.isSuccess) return
    await engine.claim(procRes.value.id, hqGmLre.id)

    // Record offline CMD Sanction milestone via ManualMilestoneService
    const msRes = await manualMilestoneService.recordMilestone(
      {
        entity_type: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
        entity_id: colonyId,
        milestone_type: 'RNR_CMD_SANCTION',
        authority: 'CMD (Offline Sanction Order)',
        reference_no: 'CMD/RNR/2026/042',
        outcome: 'COMPLETED',
        remarks: 'CMD approved colony master plan and civic budget',
        user_id: String(hqGmLre.id),
      },
      { id: String(hqGmLre.id), roles: hqGmLre.roles, permissions: hqGmLre.permissions }
    )

    expect(msRes.isSuccess).toBe(true)

    // Verify auto-progression moved process to ACTIVE and plugin flipped rnr.colony.status = ACTIVE
    const afterProc = await engine.getProcessByEntity(
      CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      colonyId,
      WORKFLOW_CODES.RNR_COLONY
    )
    expect(afterProc.isSuccess).toBe(true)
    if (afterProc.isSuccess) {
      expect(afterProc.value.state).toBe(RNR_COLONY_STATES.ACTIVE)
    }

    const activeColony = await repo.findColonyByCode('COL-AUTO-01')
    expect(activeColony?.status).toBe('ACTIVE')
    expect(activeColony?.civic_amenities_certified).toBe(false)

    // Plot is now eligible for Step 4 plotVacant guard, while civicAmenitiesCertified still blocks handover
    state.allotments.set('allot-active', {
      allotment_id: 'allot-active',
      allotment_ref: 'ALLOT/COL-AUTO-01/2026/0001',
      paf_id: 'PAF-1',
      colony_code: 'COL-AUTO-01',
      plot_no: 'P-001',
      plot_area_sqm: 100,
      allotted_at: new Date(),
      status: 'DRAFT',
    })
    const plotGuardAfterActivate = await rnrGuards.plotVacant({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: 'allot-active',
      flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
      fromState: 'COLONY_PLOT_DRAFTED',
      toState: 'PLOT_SELECTED',
      actorId: 101,
      actorRoles: ['Surveyor'],
      tx: mockDb,
    })
    expect(plotGuardAfterActivate.passed).toBe(true)

    const amenitiesGuardBefore = await rnrGuards.civicAmenitiesCertified({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: 'allot-active',
      flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
      fromState: 'SANCTIONED',
      toState: 'POSSESSION_GIVEN',
      actorId: 101,
      actorRoles: ['Project Agent'],
      tx: mockDb,
    })
    expect(amenitiesGuardBefore.passed).toBe(false)

    // Unauthorized user without operational rnr/workflow permission cannot certify amenities
    const unauthCert = await certifyAmenitiesUseCase.execute({
      colonyIdOrCode: 'COL-AUTO-01',
      user: { id: 500, roles: ['Deo'], permissions: ['rnr.view'] },
    })
    expect(unauthCert.isFailure).toBe(true)
    expect(unauthCert.error).toContain('UNAUTHORIZED_PERMISSION')

    // Operational officer certifies civic amenities -> civic_amenities_certified = true
    const certRes = await certifyAmenitiesUseCase.execute({
      colonyIdOrCode: 'COL-AUTO-01',
      user: areaGm,
      remarks: 'Drinking water, approach roads, drainage, and power lines certified',
    })
    expect(certRes.isSuccess).toBe(true)
    if (certRes.isSuccess) {
      expect(certRes.value.civic_amenities_certified).toBe(true)
      expect(certRes.value.civic_amenities_certified_by).toBe(String(areaGm.id))
    }

    // Step 4 civicAmenitiesCertified guard now passes
    const amenitiesGuardAfter = await rnrGuards.civicAmenitiesCertified({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: 'allot-active',
      flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
      fromState: 'SANCTIONED',
      toState: 'POSSESSION_GIVEN',
      actorId: 101,
      actorRoles: ['Project Agent'],
      tx: mockDb,
    })
    expect(amenitiesGuardAfter.passed).toBe(true)

    // findAllColonies returns status and civic_amenities_certified
    const summaries = await repo.findAllColonies()
    expect(summaries).toHaveLength(1)
    expect(summaries[0].colony_id).toBe(colonyId)
    expect(summaries[0].status).toBe('ACTIVE')
    expect(summaries[0].civic_amenities_certified).toBe(true)
  })

  it('enforces RNR_BOARD_APPROVAL milestone via boardMilestoneIfRelaxation when policy_relaxation_required is true', async () => {
    const createRes = await createColonyUseCase.execute({
      colony_code: 'COL-RELAX-01',
      colony_name: 'Relaxation Colony',
      proj_cd: 'PROJ-01',
      mouza_lgd: 340012,
      total_plots: 2,
      is_urban: false,
      entry_by: '101',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) return
    const colonyId = createRes.value.colony_id

    await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: unitActor,
      justification: 'Submitting colony requiring R&R policy relaxation to HQ',
    })
    await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'AREA_VET',
      toState: RNR_COLONY_STATES.AREA_VETTING,
      user: areaLandOfficer,
      justification: 'Area vetting complete with policy relaxation flag noted',
    })
    await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'APPROVE_AREA',
      toState: RNR_COLONY_STATES.HQ_VETTING,
      user: areaGm,
      justification: 'Area GM recommends policy relaxation approval from Board',
    })

    // Record CMD sanction milestone without Board approval while policy_relaxation_required is set
    mockDb.manual_milestone.create({
      data: {
        entity_type: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
        entity_id: colonyId,
        milestone_type: 'RNR_CMD_SANCTION',
        outcome: 'COMPLETED',
        reference_no: 'CMD/2026/99',
        entry_by: '301',
      },
    })

    const blockedWithoutBoard = await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'ACTIVATE_COLONY',
      toState: RNR_COLONY_STATES.ACTIVE,
      user: hqGmLre,
      justification: 'Activating colony with policy relaxation before board milestone',
      meta: { policy_relaxation_required: true },
    })
    expect(blockedWithoutBoard.isFailure).toBe(true)
    expect(blockedWithoutBoard.error).toContain('boardMilestoneIfRelaxation')

    await mockDb.manual_milestone.create({
      data: {
        entity_type: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
        entity_id: colonyId,
        milestone_type: 'RNR_BOARD_APPROVAL',
        outcome: 'COMPLETED',
        reference_no: 'BOARD/2026/12',
        entry_by: '301',
      },
    })

    const allowedWithBoard = await advanceColonyUseCase.execute({
      colonyIdOrCode: colonyId,
      action: 'ACTIVATE_COLONY',
      toState: RNR_COLONY_STATES.ACTIVE,
      user: hqGmLre,
      justification: 'Both CMD sanction and Corporate Board resolution recorded cleanly',
      meta: { policy_relaxation_required: true },
    })
    expect(allowedWithBoard.isSuccess).toBe(true)
    expect((await repo.findColonyByCode('COL-RELAX-01'))?.status).toBe('ACTIVE')
  })
})
