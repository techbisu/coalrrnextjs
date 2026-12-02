// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import {
  rnrAllotmentFlow,
  RNR_ALLOTMENT_STATES,
} from '@/core/workflow/flows/rnr.flow'
import { AdvanceRnrAllotmentUseCase } from '@/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase'
import { roleTier } from '@/core/workflow/services/TransitionRouter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

interface DbState {
  processes: Map<string, any>
  actions: any[]
  colonies: Map<
    string,
    {
      colony_id: string
      colony_code: string
      status: string
      civic_amenities_certified: boolean
    }
  >
  colonyPlots: Map<
    string,
    {
      id: string
      colony_code: string
      plot_no: string
      area_sqm: number
      status: string
      allotted_paf_id: string | null
      allotment_ref: string | null
      allotted_at: Date | null
      allotted_by: string | null
      possession_status: string | null
      possession_date: Date | null
    }
  >
  allotments: Map<
    string,
    {
      allotment_id: string
      allotment_ref: string
      paf_id: string
      colony_code: string
      plot_no: string
      plot_area_sqm: number
      allotted_at: Date
      allotted_by: string | null
      status: string
      possession_status: string | null
      deed_reg_no: string | null
      deed_reg_date: Date | null
    }
  >
  pafFamilies: Map<
    string,
    {
      paf_id: string
      category: string
      socioeconomic: unknown
      resettlement_option: string | null
      housing_option: string | null
      superseded_by: string | null
    }
  >
  pafAssets: Array<{
    paf_id: string
    asset_id: string
    asset_class: string
    asset_type: string
    description: string | null
    asset_state: string | null
  }>
  candidates: Map<string, { candidate_id: string; paf_id: string; status: string }>
  cashInLieuPafIds: Set<string>
}

function createStatefulMockPrisma(state: DbState) {
  function cloneState(): DbState {
    return {
      processes: new Map(
        Array.from(state.processes.entries()).map(([k, v]) => [k, { ...v }])
      ),
      actions: state.actions.map((a) => ({ ...a })),
      colonies: new Map(
        Array.from(state.colonies.entries()).map(([k, v]) => [k, { ...v }])
      ),
      colonyPlots: new Map(
        Array.from(state.colonyPlots.entries()).map(([k, v]) => [k, { ...v }])
      ),
      allotments: new Map(
        Array.from(state.allotments.entries()).map(([k, v]) => [k, { ...v }])
      ),
      pafFamilies: new Map(
        Array.from(state.pafFamilies.entries()).map(([k, v]) => [k, { ...v }])
      ),
      pafAssets: state.pafAssets.map((a) => ({ ...a })),
      candidates: new Map(
        Array.from(state.candidates.entries()).map(([k, v]) => [k, { ...v }])
      ),
      cashInLieuPafIds: new Set(state.cashInLieuPafIds),
    }
  }

  function buildClient(s: DbState): any {
    const matchesProcWhere = (p: any, cond: any): boolean => {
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
      if (cond.entity_id && p.entity_id !== cond.entity_id) return false
      if (cond.flow_code && p.flow_code !== cond.flow_code) return false
      return true
    }

    return {
      plot_allotment: {},
      colony_plot: {},
      colony: {},
      $transaction: async (cb: (tx: any) => Promise<any>) => {
        const snapshot = cloneState()
        const txClient = buildClient(snapshot)
        const res = await cb(txClient)
        // Commit snapshot back to state only if callback did not throw and returned success
        if (res && typeof res === 'object' && 'isFailure' in res && res.isFailure) {
          return res
        }
        state.processes = snapshot.processes
        state.actions = snapshot.actions
        state.colonies = snapshot.colonies
        state.colonyPlots = snapshot.colonyPlots
        state.allotments = snapshot.allotments
        state.pafFamilies = snapshot.pafFamilies
        state.pafAssets = snapshot.pafAssets
        state.candidates = snapshot.candidates
        state.cashInLieuPafIds = snapshot.cashInLieuPafIds
        return res
      },
      $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join(' ')

        if (sql.includes('FROM public.process')) {
          const proc = s.processes.get(String(values[0]))
          return proc ? [{ ...proc }] : []
        }

        if (sql.includes('FROM rnr.plot_allotment pa')) {
          const id = String(values[0])
          const a = s.allotments.get(id)
          return a ? [{ ...a }] : []
        }

        if (sql.includes('FROM paf.paf_family pf')) {
          const fam = s.pafFamilies.get(String(values[0]))
          return fam && !fam.superseded_by ? [{ ...fam }] : []
        }

        if (sql.includes('FROM paf.paf_asset pa')) {
          const pafId = String(values[0])
          return s.pafAssets.filter(
            (a) => a.paf_id === pafId && (!a.asset_state || a.asset_state === 'ACTIVE')
          )
        }

        if (sql.includes('FROM rnr.resettlement_candidate')) {
          const pafId = String(values[0])
          const cand = s.candidates.get(pafId)
          if (cand && ['ELIGIBLE', 'DOCKET_DRAFTED'].includes(cand.status)) {
            return [{ ...cand }]
          }
          return []
        }

        if (sql.includes('FROM rnr.payroll_line pl')) {
          const pafId = String(values[0])
          return s.cashInLieuPafIds.has(pafId) ? [{ id: 'cash-line-1' }] : []
        }

        if (sql.includes('FROM rnr.plot_allotment') && sql.includes('allotment_id::text <>')) {
          const pafId = String(values[0])
          const excludeId = String(values[1])
          return Array.from(s.allotments.values())
            .filter(
              (a) =>
                a.paf_id === pafId &&
                a.allotment_id !== excludeId &&
                a.status.toUpperCase() !== 'CANCELLED'
            )
            .map((a) => ({
              allotment_id: a.allotment_id,
              allotment_ref: a.allotment_ref,
              status: a.status,
            }))
        }

        if (
          sql.includes('FROM rnr.colony_plot') &&
          sql.includes('WHERE allotted_paf_id =')
        ) {
          const pafId = String(values[0])
          return Array.from(s.colonyPlots.values()).filter(
            (p) =>
              p.allotted_paf_id === pafId &&
              ['RESERVED', 'ALLOTTED', 'HANDED_OVER'].includes(p.status.toUpperCase())
          )
        }

        if (sql.includes('FROM rnr.colony_plot') && sql.includes('FOR UPDATE')) {
          const code = String(values[0]).trim().toUpperCase()
          const plotNo = String(values[1]).trim().toUpperCase()
          const p = s.colonyPlots.get(`${code}:${plotNo}`)
          return p ? [{ ...p }] : []
        }

        if (sql.includes('FROM rnr.colony_plot')) {
          const code = String(values[0]).trim().toUpperCase()
          const plotNo = String(values[1]).trim().toUpperCase()
          const p = s.colonyPlots.get(`${code}:${plotNo}`)
          return p ? [{ ...p }] : []
        }

        if (sql.includes('FROM rnr.colony c') || /\bFROM rnr\.colony\b(?!_plot)/.test(sql)) {
          const code = String(values[0]).trim().toUpperCase()
          const col = s.colonies.get(code)
          return col ? [{ ...col }] : []
        }

        return []
      }),
      $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join(' ')

        // 1. Reserve plot (PLOT_SELECTED) or revert sanction to RESERVED
        if (sql.includes('UPDATE rnr.colony_plot') && sql.includes("status = 'RESERVED'")) {
          if (sql.includes('WHERE id =')) {
            const [pafId, ref, plotId] = values
            for (const p of s.colonyPlots.values()) {
              if (p.id === plotId) {
                p.status = 'RESERVED'
                p.allotted_paf_id = pafId
                p.allotment_ref = ref
              }
            }
          } else {
            const [colonyCode, plotNo, pafId] = values
            const p = s.colonyPlots.get(`${String(colonyCode).toUpperCase()}:${String(plotNo).toUpperCase()}`)
            if (p && p.allotted_paf_id === pafId) {
              p.status = 'RESERVED'
            }
          }
          return 1
        }

        // 2. Sanction plot (SANCTIONED)
        if (sql.includes('UPDATE rnr.colony_plot') && sql.includes("status = 'ALLOTTED'")) {
          const [pafId, ref, actor, colonyCode, plotNo] = values
          const p = s.colonyPlots.get(`${String(colonyCode).toUpperCase()}:${String(plotNo).toUpperCase()}`)
          if (p) {
            p.status = 'ALLOTTED'
            p.allotted_paf_id = pafId
            p.allotment_ref = ref
            p.allotted_by = actor
            p.allotted_at = new Date()
          }
          return 1
        }

        // 3. Handover possession (POSSESSION_GIVEN)
        if (
          sql.includes('UPDATE rnr.colony_plot') &&
          sql.includes("possession_status = 'HANDED_OVER'")
        ) {
          const [colonyCode, plotNo] = values
          const p = s.colonyPlots.get(`${String(colonyCode).toUpperCase()}:${String(plotNo).toUpperCase()}`)
          if (p) {
            p.possession_status = 'HANDED_OVER'
            p.status = 'HANDED_OVER'
            p.possession_date = new Date()
          }
          return 1
        }

        // 4. Release plot (CANCELLED or RETURN to pre-selection)
        if (sql.includes('UPDATE rnr.colony_plot') && sql.includes("status = 'VACANT'")) {
          const [colonyCode, plotNo, pafId, ref] = values
          for (const p of s.colonyPlots.values()) {
            const matchByPlot =
              p.colony_code.toUpperCase() === String(colonyCode).toUpperCase() &&
              p.plot_no.toUpperCase() === String(plotNo).toUpperCase() &&
              p.allotted_paf_id === pafId
            if (matchByPlot || p.allotment_ref === ref) {
              p.status = 'VACANT'
              p.allotted_paf_id = null
              p.allotment_ref = null
              p.allotted_at = null
              p.allotted_by = null
              p.possession_status = 'PENDING'
              p.possession_date = null
            }
          }
          return 1
        }

        // 5. Update rnr.plot_allotment (PLOT_SELECTED)
        if (sql.includes('UPDATE rnr.plot_allotment') && sql.includes("status = 'PLOT_SELECTED'")) {
          if (values.length === 5) {
            const [colonyCode, plotNo, areaSqm, actor, allotmentId] = values
            const a = s.allotments.get(String(allotmentId))
            if (a) {
              a.colony_code = colonyCode
              a.plot_no = plotNo
              a.plot_area_sqm = Number(areaSqm)
              a.status = 'PLOT_SELECTED'
              a.allotted_by = actor
            }
          } else {
            const [actor, allotmentId] = values
            const a = s.allotments.get(String(allotmentId))
            if (a) {
              a.status = 'PLOT_SELECTED'
              a.allotted_by = actor
            }
          }
          return 1
        }

        // 6. Update rnr.plot_allotment (SANCTIONED)
        if (sql.includes('UPDATE rnr.plot_allotment') && sql.includes("status = 'SANCTIONED'")) {
          const [allottedBy, , allotmentId] = values
          const a = s.allotments.get(String(allotmentId))
          if (a) {
            a.status = 'SANCTIONED'
            a.allotted_by = allottedBy
            a.allotted_at = new Date()
          }
          return 1
        }

        // 7. Update rnr.plot_allotment (POSSESSION_GIVEN)
        if (
          sql.includes('UPDATE rnr.plot_allotment') &&
          sql.includes("status = 'POSSESSION_GIVEN'")
        ) {
          const [, allotmentId] = values
          const a = s.allotments.get(String(allotmentId))
          if (a) {
            a.possession_status = 'HANDED_OVER'
            a.status = 'POSSESSION_GIVEN'
          }
          return 1
        }

        // 8. Update rnr.plot_allotment (CLOSED with deed)
        if (sql.includes('UPDATE rnr.plot_allotment') && sql.includes("status = 'CLOSED'")) {
          const [deedRegNo, deedRegDate, , allotmentId] = values
          const a = s.allotments.get(String(allotmentId))
          if (a) {
            a.deed_reg_no = deedRegNo
            a.deed_reg_date = deedRegDate
            a.status = 'CLOSED'
          }
          return 1
        }

        // 9. Generic rnr.plot_allotment status sync
        if (sql.includes('UPDATE rnr.plot_allotment')) {
          if (values.length === 3) {
            const [toState, , allotmentId] = values
            const a = s.allotments.get(String(allotmentId))
            if (a) a.status = toState
          } else if (values.length === 5) {
            const [toState, code, pNo, , allotmentId] = values
            const a = s.allotments.get(String(allotmentId))
            if (a) {
              a.status = toState
              if (code) a.colony_code = code
              if (pNo) a.plot_no = pNo
            }
          }
          return 1
        }

        // 10. Update rnr.resettlement_candidate
        if (sql.includes('UPDATE rnr.resettlement_candidate')) {
          if (sql.includes("status = 'DOCKET_DRAFTED'")) {
            const cand = s.candidates.get(String(values[0]))
            if (cand && cand.status !== 'CANCELLED') cand.status = 'DOCKET_DRAFTED'
          } else if (sql.includes("status = 'ALLOTTED'")) {
            const cand = s.candidates.get(String(values[0]))
            if (cand && cand.status !== 'CANCELLED') cand.status = 'ALLOTTED'
          } else if (sql.includes("status = 'ELIGIBLE'")) {
            const cand = s.candidates.get(String(values[0]))
            if (cand && cand.status !== 'CANCELLED') cand.status = 'ELIGIBLE'
          }
          return 1
        }

        return 0
      }),
      process: {
        findFirst: vi.fn(async ({ where }: any) => {
          for (const p of s.processes.values()) {
            if (matchesProcWhere(p, where)) return { ...p }
          }
          return null
        }),
        findUnique: vi.fn(async ({ where }: any) => {
          const p = s.processes.get(where.id)
          return p ? { ...p } : null
        }),
        create: vi.fn(async ({ data }: any) => {
          const id = data.id ?? `proc-${s.processes.size + 1}`
          const rec = {
            id,
            ...data,
            state_entered_at: new Date(),
            created_at: new Date(),
          }
          s.processes.set(id, rec)
          return { ...rec }
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const p = s.processes.get(where.id)
          if (!p) throw new Error('Process not found')
          const updated = { ...p, ...data }
          s.processes.set(where.id, updated)
          return { ...updated }
        }),
      },
      workflow_action: {
        findFirst: vi.fn(async ({ where }: any) => {
          const matching = s.actions.filter((a) => a.process_id === where.process_id)
          return matching.length > 0 ? matching[matching.length - 1] : null
        }),
        create: vi.fn(async ({ data }: any) => {
          const rec = {
            id: `act-${s.actions.length + 1}`,
            ...data,
            created_at: new Date(),
          }
          s.actions.push(rec)
          return { ...rec }
        }),
      },
    }
  }

  return buildClient(state)
}

describe('RNR_ALLOTMENT Workflow Spine, Guards & Locking (Wave 2)', () => {
  let dbState: DbState
  let mockPrisma: any
  let engine: WorkflowSpineEngine
  let useCase: AdvanceRnrAllotmentUseCase

  const ALLOT_ID = '11111111-1111-4111-8111-111111111111'
  const ALLOT_ID_2 = '22222222-2222-4222-8222-222222222222'
  const VALID_JUSTIFICATION =
    'Statutory verification completed for displaced PAF colony plot allotment'

  beforeEach(() => {
    dbState = {
      processes: new Map(),
      actions: [],
      colonies: new Map([
        [
          'COL01',
          {
            colony_id: 'col-1',
            colony_code: 'COL01',
            status: 'ACTIVE',
            civic_amenities_certified: true,
          },
        ],
        [
          'COL_PENDING',
          {
            colony_id: 'col-2',
            colony_code: 'COL_PENDING',
            status: 'PENDING_APPROVAL',
            civic_amenities_certified: false,
          },
        ],
      ]),
      colonyPlots: new Map([
        [
          'COL01:A-101',
          {
            id: 'cp-1',
            colony_code: 'COL01',
            plot_no: 'A-101',
            area_sqm: 100,
            status: 'VACANT',
            allotted_paf_id: null,
            allotment_ref: null,
            allotted_at: null,
            allotted_by: null,
            possession_status: 'PENDING',
            possession_date: null,
          },
        ],
        [
          'COL01:A-102',
          {
            id: 'cp-2',
            colony_code: 'COL01',
            plot_no: 'A-102',
            area_sqm: 100,
            status: 'VACANT',
            allotted_paf_id: null,
            allotment_ref: null,
            allotted_at: null,
            allotted_by: null,
            possession_status: 'PENDING',
            possession_date: null,
          },
        ],
      ]),
      allotments: new Map([
        [
          ALLOT_ID,
          {
            allotment_id: ALLOT_ID,
            allotment_ref: 'ALLOT/COL01/2026/0001',
            paf_id: 'PAF-001',
            colony_code: 'COL01',
            plot_no: 'A-101',
            plot_area_sqm: 100,
            allotted_at: new Date(),
            allotted_by: '1',
            status: 'DRAFT',
            possession_status: 'PENDING',
            deed_reg_no: null,
            deed_reg_date: null,
          },
        ],
      ]),
      pafFamilies: new Map([
        [
          'PAF-001',
          {
            paf_id: 'PAF-001',
            category: 'DISPLACED',
            socioeconomic: null,
            resettlement_option: 'PLOT',
            housing_option: null,
            superseded_by: null,
          },
        ],
      ]),
      pafAssets: [
        {
          paf_id: 'PAF-001',
          asset_id: 'AST-1',
          asset_class: 'STRUCTURE',
          asset_type: 'HOMESTEAD',
          description: 'Primary residential dwelling',
          asset_state: 'ACTIVE',
        },
      ],
      candidates: new Map([
        ['PAF-001', { candidate_id: 'cand-1', paf_id: 'PAF-001', status: 'ELIGIBLE' }],
      ]),
      cashInLieuPafIds: new Set(),
    }

    mockPrisma = createStatefulMockPrisma(dbState)
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma,
      flows: FLOWS as any,
      guards: GUARDS,
      plugins: [...MODULE_PLUGINS],
      eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
    })
    useCase = new AdvanceRnrAllotmentUseCase({ engine })
  })

  it('validates that every role in rnrAllotmentFlow resolves a valid TransitionRouter.roleTier', async () => {
    const rolesToCheck = new Set<string>()
    for (const s of Object.values(rnrAllotmentFlow.states)) {
      if (s.assignedRole) rolesToCheck.add(s.assignedRole)
    }
    for (const t of rnrAllotmentFlow.transitions) {
      for (const r of t.requiredRoles ?? []) {
        if (r !== 'Admin' && r !== 'Super Administrator') rolesToCheck.add(r)
      }
    }

    for (const role of rolesToCheck) {
      const tier = await roleTier(role)
      expect(tier, `Role '${role}' must resolve a valid tier`).not.toBeNull()
    }
    expect(rolesToCheck.has('LiaisonOfficer')).toBe(false)
    expect(rolesToCheck.has('TownPlanner')).toBe(false)
    expect(rolesToCheck.has('RevenueOfficer')).toBe(false)
  })

  it('executes full 10-state happy path DRAFT -> ... -> CLOSED with DB locking & deed check', async () => {
    await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: ALLOT_ID,
      flowCode: 'RNR_ALLOTMENT',
      initialState: RNR_ALLOTMENT_STATES.DRAFT,
    })

    // 1. DRAFT -> PAF_ELIGIBILITY_VERIFIED
    const s1 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: { id: 10, roles: ['Land Clerk'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s1.isSuccess).toBe(true)
    expect(dbState.allotments.get(ALLOT_ID)?.status).toBe('PAF_ELIGIBILITY_VERIFIED')

    // 2. PAF_ELIGIBILITY_VERIFIED -> DISPLACED_STATUS_CONFIRMED
    const s2 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'CONFIRM_DISPLACED',
      toState: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      user: { id: 11, roles: ['Project Agent'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s2.isSuccess).toBe(true)

    // 3. DISPLACED_STATUS_CONFIRMED -> COLONY_PLOT_DRAFTED
    const s3 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'DRAFT_PLOT',
      toState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      user: { id: 12, roles: ['Surveyor'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s3.isSuccess).toBe(true)

    // Plot still VACANT before PLOT_SELECTED
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('VACANT')

    // 4. COLONY_PLOT_DRAFTED -> PLOT_SELECTED (locks & reserves plot, marks candidate DOCKET_DRAFTED)
    const s4 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'SELECT_PLOT',
      toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      user: { id: 12, roles: ['Surveyor'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s4.isSuccess).toBe(true)
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('RESERVED')
    expect(dbState.colonyPlots.get('COL01:A-101')?.allotted_paf_id).toBe('PAF-001')
    expect(dbState.candidates.get('PAF-001')?.status).toBe('DOCKET_DRAFTED')

    // 5. PLOT_SELECTED -> ALLOTMENT_ORDER_DRAFTED
    const s5 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'DRAFT_ORDER',
      toState: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      user: { id: 13, roles: ['Area Land Officer'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s5.isSuccess).toBe(true)

    // 6. ALLOTMENT_ORDER_DRAFTED -> SANCTIONED
    const s6 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'SANCTION',
      toState: RNR_ALLOTMENT_STATES.SANCTIONED,
      user: { id: 14, roles: ['Area General Manager'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s6.isSuccess).toBe(true)
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('ALLOTTED')
    expect(dbState.allotments.get(ALLOT_ID)?.status).toBe('SANCTIONED')
    expect(dbState.candidates.get('PAF-001')?.status).toBe('ALLOTTED')

    // 7. SANCTIONED -> POSSESSION_GIVEN (civicAmenitiesCertified passes)
    const s7 = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'HANDOVER_POSSESSION',
      toState: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      user: { id: 11, roles: ['Project Agent'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s7.isSuccess).toBe(true)
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('HANDED_OVER')
    expect(dbState.colonyPlots.get('COL01:A-101')?.possession_status).toBe('HANDED_OVER')
    expect(dbState.allotments.get(ALLOT_ID)?.possession_status).toBe('HANDED_OVER')

    // 8a. Attempt CLOSED without deed_reg_no -> fails and rolls back
    const s8Fail = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'CLOSE',
      toState: RNR_ALLOTMENT_STATES.CLOSED,
      user: { id: 14, roles: ['Area General Manager'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(s8Fail.isFailure).toBe(true)
    expect(s8Fail.error).toContain('DEED_REG_NO_REQUIRED')
    expect(dbState.allotments.get(ALLOT_ID)?.status).toBe('POSSESSION_GIVEN')

    // 8b. CLOSED with deed_reg_no succeeds
    const s8Ok = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'CLOSE',
      toState: RNR_ALLOTMENT_STATES.CLOSED,
      user: { id: 14, roles: ['Area General Manager'] },
      justification: VALID_JUSTIFICATION,
      meta: { deed_reg_no: 'DEED/ECL/2026/0042' },
    })
    expect(s8Ok.isSuccess).toBe(true)
    expect(dbState.allotments.get(ALLOT_ID)?.status).toBe('CLOSED')
    expect(dbState.allotments.get(ALLOT_ID)?.deed_reg_no).toBe('DEED/ECL/2026/0042')
  })

  it('releases reserved plot and reverts candidate to ELIGIBLE on RETURN from PLOT_SELECTED and on CANCEL', async () => {
    const proc = await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: ALLOT_ID,
      flowCode: 'RNR_ALLOTMENT',
      initialState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
    })
    expect(proc.isSuccess).toBe(true)

    const selected = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'SELECT_PLOT',
      toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      user: { id: 12, roles: ['Surveyor'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(selected.isSuccess).toBe(true)
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('RESERVED')
    expect(dbState.candidates.get('PAF-001')?.status).toBe('DOCKET_DRAFTED')

    // Return PLOT_SELECTED -> COLONY_PLOT_DRAFTED
    const returned = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'RETURN',
      toState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      user: { id: 13, roles: ['Area Land Officer'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(returned.isSuccess).toBe(true)
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('VACANT')
    expect(dbState.colonyPlots.get('COL01:A-101')?.allotted_paf_id).toBeNull()
    expect(dbState.candidates.get('PAF-001')?.status).toBe('ELIGIBLE')

    // Re-select and advance to SANCTIONED, then CANCEL -> releases plot & reverts candidate
    await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'SELECT_PLOT',
      toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      user: { id: 12, roles: ['Surveyor'] },
      justification: VALID_JUSTIFICATION,
    })
    await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'DRAFT_ORDER',
      toState: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      user: { id: 13, roles: ['Area Land Officer'] },
      justification: VALID_JUSTIFICATION,
    })
    await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'SANCTION',
      toState: RNR_ALLOTMENT_STATES.SANCTIONED,
      user: { id: 14, roles: ['Area General Manager'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('ALLOTTED')

    const cancelled = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'CANCEL',
      toState: RNR_ALLOTMENT_STATES.CANCELLED,
      user: { id: 14, roles: ['Area General Manager'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(cancelled.isSuccess).toBe(true)
    expect(dbState.colonyPlots.get('COL01:A-101')?.status).toBe('VACANT')
    expect(dbState.colonyPlots.get('COL01:A-101')?.allotted_paf_id).toBeNull()
    expect(dbState.allotments.get(ALLOT_ID)?.status).toBe('CANCELLED')
    expect(dbState.candidates.get('PAF-001')?.status).toBe('ELIGIBLE')
  })

  it('blocks second concurrent allotment on same plot via FOR UPDATE / plotVacant', async () => {
    dbState.pafFamilies.set('PAF-002', {
      paf_id: 'PAF-002',
      category: 'DISPLACED',
      socioeconomic: null,
      resettlement_option: 'PLOT',
      housing_option: null,
      superseded_by: null,
    })
    dbState.pafAssets.push({
      paf_id: 'PAF-002',
      asset_id: 'AST-2',
      asset_class: 'STRUCTURE',
      asset_type: 'HOMESTEAD',
      description: 'House 2',
      asset_state: 'ACTIVE',
    })
    dbState.candidates.set('PAF-002', {
      candidate_id: 'cand-2',
      paf_id: 'PAF-002',
      status: 'ELIGIBLE',
    })
    dbState.allotments.set(ALLOT_ID_2, {
      allotment_id: ALLOT_ID_2,
      allotment_ref: 'ALLOT/COL01/2026/0002',
      paf_id: 'PAF-002',
      colony_code: 'COL01',
      plot_no: 'A-101',
      plot_area_sqm: 100,
      allotted_at: new Date(),
      allotted_by: '1',
      status: 'COLONY_PLOT_DRAFTED',
      possession_status: 'PENDING',
      deed_reg_no: null,
      deed_reg_date: null,
    })

    await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: ALLOT_ID,
      flowCode: 'RNR_ALLOTMENT',
      initialState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
    })
    await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: ALLOT_ID_2,
      flowCode: 'RNR_ALLOTMENT',
      initialState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
    })

    const first = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'SELECT_PLOT',
      toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      user: { id: 12, roles: ['Surveyor'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(first.isSuccess).toBe(true)

    const second = await useCase.execute({
      allotmentId: ALLOT_ID_2,
      action: 'SELECT_PLOT',
      toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      user: { id: 12, roles: ['Surveyor'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(second.isFailure).toBe(true)
    expect(second.error).toContain('plotVacant')
  })

  it('rejects CASH_IN_LIEU / HOUSE_CASH_IN_LIEU double-benefit and BR-46 duplicate allotment', async () => {
    dbState.cashInLieuPafIds.add('PAF-001')

    await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: ALLOT_ID,
      flowCode: 'RNR_ALLOTMENT',
      initialState: RNR_ALLOTMENT_STATES.DRAFT,
    })

    const cashBlocked = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: { id: 10, roles: ['Land Clerk'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(cashBlocked.isFailure).toBe(true)
    expect(cashBlocked.error).toContain('HOUSE_CASH_IN_LIEU')

    // Clear cash line and test BR-46 duplicate active allotment
    dbState.cashInLieuPafIds.clear()
    dbState.allotments.set(ALLOT_ID_2, {
      allotment_id: ALLOT_ID_2,
      allotment_ref: 'ALLOT/COL01/2026/0099',
      paf_id: 'PAF-001',
      colony_code: 'COL01',
      plot_no: 'A-102',
      plot_area_sqm: 100,
      allotted_at: new Date(),
      allotted_by: '1',
      status: 'DRAFT',
      possession_status: 'PENDING',
      deed_reg_no: null,
      deed_reg_date: null,
    })

    const dupBlocked = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: { id: 10, roles: ['Land Clerk'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(dupBlocked.isFailure).toBe(true)
    expect(dupBlocked.error).toContain('BR-46')
  })

  it('blocks POSSESSION_GIVEN when civicAmenitiesCertified is false', async () => {
    dbState.colonies.get('COL01')!.civic_amenities_certified = false

    await engine.createProcess({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: ALLOT_ID,
      flowCode: 'RNR_ALLOTMENT',
      initialState: RNR_ALLOTMENT_STATES.SANCTIONED,
    })

    const res = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'HANDOVER_POSSESSION',
      toState: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      user: { id: 11, roles: ['Project Agent'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('civicAmenitiesCertified')
  })

  it('enforces ACTOR_REQUIRED and BR-29 20-char justification', async () => {
    const noActor = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: { id: '' as any, roles: ['Land Clerk'] },
      justification: VALID_JUSTIFICATION,
    })
    expect(noActor.isFailure).toBe(true)
    expect(noActor.error).toContain('ACTOR_REQUIRED')

    const shortJust = await useCase.execute({
      allotmentId: ALLOT_ID,
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: { id: 10, roles: ['Land Clerk'] },
      justification: 'Too short',
    })
    expect(shortJust.isFailure).toBe(true)
    expect(shortJust.error).toContain('JUSTIFICATION_TOO_SHORT')
  })

  it('throws PLOT_NOT_VACANT during FOR UPDATE lock if a concurrent transaction already reserved the plot', async () => {
    const { PrismaColonyPlotRepository } = await import(
      '@/infrastructure/persistence/repositories/PrismaColonyPlotRepository'
    )
    const repo = new PrismaColonyPlotRepository()

    // Simulate plot already flipped to RESERVED by a concurrent tx before FOR UPDATE returns
    dbState.colonyPlots.get('COL01:A-101')!.status = 'RESERVED'
    dbState.colonyPlots.get('COL01:A-101')!.allotted_paf_id = 'PAF-CONCURRENT'

    await expect(
      repo.reservePlotForAllotment({
        allotmentId: ALLOT_ID,
        colonyCode: 'COL01',
        plotNo: 'A-101',
        actor: '12',
        tx: mockPrisma,
      })
    ).rejects.toThrow('PLOT_NOT_VACANT')
  })
})
