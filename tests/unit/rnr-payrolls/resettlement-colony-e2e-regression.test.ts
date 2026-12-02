// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

interface E2EDbState {
  colonies: Map<string, any>
  colonyPlots: Map<string, any>
  allotments: Map<string, any>
  pafFamilies: Map<string, any>
  pafAssets: any[]
  materializedFamilies: any[]
  cashInLieuLines: Set<string>
  candidates: Map<string, any>
  processes: Map<string, any>
  actions: any[]
  milestones: Map<string, any>
  milestoneDefinitions: Map<string, any>
  entityFlags: any[]
}

const { state, resetState, mockDb } = vi.hoisted(() => {
  const s: E2EDbState = {
    colonies: new Map(),
    colonyPlots: new Map(),
    allotments: new Map(),
    pafFamilies: new Map(),
    pafAssets: [],
    materializedFamilies: [],
    cashInLieuLines: new Set(),
    candidates: new Map(),
    processes: new Map(),
    actions: [],
    milestones: new Map(),
    milestoneDefinitions: new Map(),
    entityFlags: [],
  }

  let seq = 0
  let txQueue: Promise<void> = Promise.resolve()

  function reset() {
    seq = 0
    txQueue = Promise.resolve()
    s.colonies.clear()
    s.colonyPlots.clear()
    s.allotments.clear()
    s.pafFamilies.clear()
    s.pafAssets = []
    s.materializedFamilies = []
    s.cashInLieuLines.clear()
    s.candidates.clear()
    s.processes.clear()
    s.actions = []
    s.milestones.clear()
    s.milestoneDefinitions.clear()
    s.entityFlags = []

    s.milestoneDefinitions.set('RNR_COLONY:RNR_CMD_SANCTION', {
      id: 'msdef-cmd',
      module_code: 'RNR_COLONY',
      milestone_code: 'RNR_CMD_SANCTION',
      name: 'CMD Administrative Sanction for Resettlement Colony',
      entity_type: 'rnr_colony',
      is_active: true,
      milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
    })
    s.milestoneDefinitions.set('RNR_COLONY:RNR_BOARD_APPROVAL', {
      id: 'msdef-board',
      module_code: 'RNR_COLONY',
      milestone_code: 'RNR_BOARD_APPROVAL',
      name: 'Corporate Board Resolution for Resettlement Colony',
      entity_type: 'rnr_colony',
      is_active: true,
      milestone_dependency_milestone_dependency_milestone_idTomilestone_definition: [],
    })
  }

  function cloneState(): E2EDbState {
    return {
      colonies: new Map(Array.from(s.colonies.entries()).map(([k, v]) => [k, { ...v }])),
      colonyPlots: new Map(Array.from(s.colonyPlots.entries()).map(([k, v]) => [k, { ...v }])),
      allotments: new Map(Array.from(s.allotments.entries()).map(([k, v]) => [k, { ...v }])),
      pafFamilies: new Map(Array.from(s.pafFamilies.entries()).map(([k, v]) => [k, { ...v }])),
      pafAssets: s.pafAssets.map((a) => ({ ...a })),
      materializedFamilies: s.materializedFamilies.map((f) => ({ ...f })),
      cashInLieuLines: new Set(s.cashInLieuLines),
      candidates: new Map(Array.from(s.candidates.entries()).map(([k, v]) => [k, { ...v }])),
      processes: new Map(Array.from(s.processes.entries()).map(([k, v]) => [k, { ...v }])),
      actions: s.actions.map((a) => ({ ...a })),
      milestones: new Map(Array.from(s.milestones.entries()).map(([k, v]) => [k, { ...v }])),
      milestoneDefinitions: s.milestoneDefinitions,
      entityFlags: s.entityFlags.map((f) => ({ ...f })),
    }
  }

  function findColony(target: E2EDbState, idOrCode: string) {
    const raw = idOrCode.trim()
    const upper = raw.toUpperCase()
    if (target.colonies.has(upper)) return target.colonies.get(upper)
    for (const c of target.colonies.values()) {
      if (c.colony_id === raw) return c
    }
    return undefined
  }

  function matchesProcWhere(p: any, cond: any): boolean {
    if (!cond) return true
    if (Array.isArray(cond.OR)) return cond.OR.some((sub: any) => matchesProcWhere(p, sub))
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

  function buildClient(target: E2EDbState): any {
    return {
      // Serialize concurrent $transaction commits like PostgreSQL FOR UPDATE row locking
      $transaction: async (cb: (tx: any) => Promise<any>) => {
        const run = txQueue.then(async () => {
          const snapshot = cloneState()
          const txClient = buildClient(snapshot)
          const res = await cb(txClient)
          if (res && typeof res === 'object' && 'isFailure' in res && res.isFailure) {
            return res
          }
          s.colonies = snapshot.colonies
          s.colonyPlots = snapshot.colonyPlots
          s.allotments = snapshot.allotments
          s.pafFamilies = snapshot.pafFamilies
          s.pafAssets = snapshot.pafAssets
          s.materializedFamilies = snapshot.materializedFamilies
          s.cashInLieuLines = snapshot.cashInLieuLines
          s.candidates = snapshot.candidates
          s.processes = snapshot.processes
          s.actions = snapshot.actions
          s.milestones = snapshot.milestones
          s.entityFlags = snapshot.entityFlags
          return res
        })
        txQueue = run.then(
          () => undefined,
          () => undefined
        )
        return run
      },
      $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join(' ')

        if (sql.includes('FROM public.process')) {
          const proc = target.processes.get(String(values[0]))
          return proc ? [{ ...proc }] : []
        }

        if (sql.includes('FROM rnr.payroll_family_materialization')) {
          return target.materializedFamilies.map((f) => ({ ...f }))
        }

        if (sql.includes('FROM rnr.resettlement_candidate rc')) {
          const projCd = String(values[0])
          const searchParam = values[1] as string | null
          const searchLower = searchParam ? searchParam.replace(/%/g, '').toLowerCase() : null

          return Array.from(target.candidates.values())
            .filter((c) => c.proj_cd === projCd && c.status === 'ELIGIBLE')
            .filter((c) => {
              const hasActiveAllot = Array.from(target.allotments.values()).some(
                (a) => a.paf_id === c.paf_id && a.status.toUpperCase() !== 'CANCELLED'
              )
              return !hasActiveAllot && !target.cashInLieuLines.has(c.paf_id)
            })
            .map((c) => {
              const fam = target.pafFamilies.get(c.paf_id)
              return {
                candidate_id: c.candidate_id,
                paf_id: c.paf_id,
                family_head_name: fam?.family_head_name ?? 'Unknown',
                category: fam?.category ?? 'LANDOWNER',
                sc_st_obc: fam?.sc_st_obc ?? null,
                is_bpl: fam?.is_bpl ?? false,
                members_count: fam?.members_count ?? 1,
                proj_cd: c.proj_cd,
                proposal_id: c.proposal_id,
                award_no: c.award_no,
                resettlement_option: fam?.resettlement_option ?? 'PLOT',
              }
            })
            .filter((r) =>
              !searchLower
                ? true
                : r.family_head_name.toLowerCase().includes(searchLower) ||
                  r.paf_id.toLowerCase().includes(searchLower)
            )
        }

        if (sql.includes('INSERT INTO rnr.resettlement_candidate')) {
          const [pafId, payrollId, proposalId, projCd, awardNo] = values
          const existing = Array.from(target.candidates.values()).find(
            (c) => c.payroll_id === payrollId && c.paf_id === pafId
          )
          if (existing) {
            if (existing.status === 'ALLOTTED') return []
            existing.award_no = awardNo ?? existing.award_no
            return [{ inserted: false }]
          }
          const rec = {
            candidate_id: `cand-${++seq}`,
            paf_id: pafId,
            payroll_id: payrollId,
            proposal_id: proposalId,
            proj_cd: projCd,
            award_no: awardNo ?? null,
            status: 'ELIGIBLE',
            created_at: new Date(),
            updated_at: new Date(),
          }
          target.candidates.set(pafId, rec)
          return [{ inserted: true }]
        }

        if (
          sql.includes('SELECT DISTINCT pl.paf_id') &&
          sql.includes('FROM rnr.payroll_line pl')
        ) {
          return Array.from(target.cashInLieuLines).map((paf_id) => ({ paf_id }))
        }

        if (
          sql.includes('SELECT DISTINCT paf_id') &&
          sql.includes('FROM rnr.plot_allotment')
        ) {
          return Array.from(target.allotments.values())
            .filter((a) => a.status.toUpperCase() !== 'CANCELLED')
            .map((a) => ({ paf_id: a.paf_id }))
        }

        if (
          sql.includes('SELECT paf_id, payroll_id, status') &&
          sql.includes('FROM rnr.resettlement_candidate')
        ) {
          return Array.from(target.candidates.values()).filter((c) => c.status !== 'CANCELLED')
        }

        if (sql.includes('FROM rnr.resettlement_candidate') && sql.includes('WHERE paf_id =')) {
          const pafId = String(values[0])
          const cand = target.candidates.get(pafId)
          if (!cand) return []
          if (sql.includes("IN ('ELIGIBLE', 'DOCKET_DRAFTED')")) {
            return ['ELIGIBLE', 'DOCKET_DRAFTED'].includes(cand.status) ? [{ ...cand }] : []
          }
          return cand.status !== 'CANCELLED' ? [{ ...cand }] : []
        }

        if (sql.includes('FROM rnr.plot_allotment pa')) {
          const a = target.allotments.get(String(values[0]))
          return a ? [{ ...a }] : []
        }

        if (sql.includes('FROM rnr.plot_allotment') && sql.includes('allotment_id::text <>')) {
          const pafId = String(values[0])
          const excludeId = String(values[1])
          return Array.from(target.allotments.values())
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

        if (sql.includes('FROM paf.paf_family pf')) {
          const fam = target.pafFamilies.get(String(values[0]))
          return fam && !fam.superseded_by ? [{ ...fam }] : []
        }

        if (sql.includes('FROM paf.paf_asset pa')) {
          const pafId = String(values[0])
          return target.pafAssets.filter(
            (a) => a.paf_id === pafId && (!a.asset_state || a.asset_state === 'ACTIVE')
          )
        }

        if (sql.includes('FROM rnr.payroll_line pl')) {
          const pafId = String(values[0])
          return target.cashInLieuLines.has(pafId) ? [{ id: `cash-${pafId}` }] : []
        }

        if (sql.includes('FROM rnr.colony_plot') && sql.includes('WHERE allotted_paf_id =')) {
          const pafId = String(values[0])
          return Array.from(target.colonyPlots.values()).filter(
            (p) =>
              p.allotted_paf_id === pafId &&
              ['RESERVED', 'ALLOTTED', 'HANDED_OVER'].includes(p.status.toUpperCase())
          )
        }

        if (sql.includes('FROM rnr.colony_plot')) {
          const code = String(values[0]).trim().toUpperCase()
          const plotNo = String(values[1]).trim().toUpperCase()
          const p = target.colonyPlots.get(`${code}:${plotNo}`)
          return p ? [{ ...p }] : []
        }

        if (sql.includes('UPDATE rnr.colony') && sql.includes('civic_amenities_certified = TRUE')) {
          const actor = String(values[0])
          const idOrCode = String(values[2] ?? values[1])
          const col = findColony(target, idOrCode)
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
          const col = findColony(target, String(values[0]))
          return col ? [{ ...col }] : []
        }

        return []
      }),
      $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join(' ')

        if (/\bUPDATE rnr\.colony\b(?!_plot)/.test(sql) && sql.includes('SET status =')) {
          const toState = String(values[0])
          const actor = String(values[1])
          const idOrCode = String(values[2])
          const col = findColony(target, idOrCode)
          if (col) {
            col.status = toState
            col.updt_by = actor
            col.updt_ts = new Date()
            return 1
          }
          return 0
        }

        if (sql.includes('UPDATE rnr.colony_plot') && sql.includes("status = 'RESERVED'")) {
          if (sql.includes('WHERE id =')) {
            const [pafId, ref, plotId] = values
            for (const p of target.colonyPlots.values()) {
              if (p.id === plotId) {
                p.status = 'RESERVED'
                p.allotted_paf_id = pafId
                p.allotment_ref = ref
              }
            }
          } else {
            const [colonyCode, plotNo, pafId] = values
            const p = target.colonyPlots.get(
              `${String(colonyCode).toUpperCase()}:${String(plotNo).toUpperCase()}`
            )
            if (p && p.allotted_paf_id === pafId) p.status = 'RESERVED'
          }
          return 1
        }

        if (sql.includes('UPDATE rnr.colony_plot') && sql.includes("status = 'ALLOTTED'")) {
          const [pafId, ref, actor, colonyCode, plotNo] = values
          const p = target.colonyPlots.get(
            `${String(colonyCode).toUpperCase()}:${String(plotNo).toUpperCase()}`
          )
          if (p) {
            p.status = 'ALLOTTED'
            p.allotted_paf_id = pafId
            p.allotment_ref = ref
            p.allotted_by = actor
            p.allotted_at = new Date()
          }
          return 1
        }

        if (
          sql.includes('UPDATE rnr.colony_plot') &&
          sql.includes("possession_status = 'HANDED_OVER'")
        ) {
          const [colonyCode, plotNo] = values
          const p = target.colonyPlots.get(
            `${String(colonyCode).toUpperCase()}:${String(plotNo).toUpperCase()}`
          )
          if (p) {
            p.possession_status = 'HANDED_OVER'
            p.status = 'HANDED_OVER'
            p.possession_date = new Date()
          }
          return 1
        }

        if (sql.includes('UPDATE rnr.colony_plot') && sql.includes("status = 'VACANT'")) {
          const [colonyCode, plotNo, pafId, ref] = values
          for (const p of target.colonyPlots.values()) {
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

        if (sql.includes('UPDATE rnr.plot_allotment') && sql.includes("status = 'PLOT_SELECTED'")) {
          if (values.length === 5) {
            const [colonyCode, plotNo, areaSqm, actor, allotmentId] = values
            const a = target.allotments.get(String(allotmentId))
            if (a) {
              a.colony_code = colonyCode
              a.plot_no = plotNo
              a.plot_area_sqm = Number(areaSqm)
              a.status = 'PLOT_SELECTED'
              a.allotted_by = actor
            }
          } else {
            const [actor, allotmentId] = values
            const a = target.allotments.get(String(allotmentId))
            if (a) {
              a.status = 'PLOT_SELECTED'
              a.allotted_by = actor
            }
          }
          return 1
        }

        if (sql.includes('UPDATE rnr.plot_allotment') && sql.includes("status = 'SANCTIONED'")) {
          const [allottedBy, , allotmentId] = values
          const a = target.allotments.get(String(allotmentId))
          if (a) {
            a.status = 'SANCTIONED'
            a.allotted_by = allottedBy
            a.allotted_at = new Date()
          }
          return 1
        }

        if (
          sql.includes('UPDATE rnr.plot_allotment') &&
          sql.includes("status = 'POSSESSION_GIVEN'")
        ) {
          const [, allotmentId] = values
          const a = target.allotments.get(String(allotmentId))
          if (a) {
            a.possession_status = 'HANDED_OVER'
            a.status = 'POSSESSION_GIVEN'
          }
          return 1
        }

        if (sql.includes('UPDATE rnr.plot_allotment') && sql.includes("status = 'CLOSED'")) {
          const [deedRegNo, deedRegDate, , allotmentId] = values
          const a = target.allotments.get(String(allotmentId))
          if (a) {
            a.deed_reg_no = deedRegNo
            a.deed_reg_date = deedRegDate
            a.status = 'CLOSED'
          }
          return 1
        }

        if (sql.includes('UPDATE rnr.plot_allotment')) {
          if (values.length === 3) {
            const [toState, , allotmentId] = values
            const a = target.allotments.get(String(allotmentId))
            if (a) a.status = toState
          } else if (values.length === 5) {
            const [toState, code, pNo, , allotmentId] = values
            const a = target.allotments.get(String(allotmentId))
            if (a) {
              a.status = toState
              if (code) a.colony_code = code
              if (pNo) a.plot_no = pNo
            }
          }
          return 1
        }

        if (sql.includes('UPDATE rnr.resettlement_candidate')) {
          const targetStatus = sql.includes("status = 'DOCKET_DRAFTED'")
            ? 'DOCKET_DRAFTED'
            : sql.includes("status = 'ALLOTTED'")
            ? 'ALLOTTED'
            : sql.includes("status = 'ELIGIBLE'")
            ? 'ELIGIBLE'
            : null
          if (targetStatus) {
            const cand = target.candidates.get(String(values[0]))
            if (cand && cand.status !== 'CANCELLED') cand.status = targetStatus
          }
          return 1
        }

        return 0
      }),
      colony: {
        create: vi.fn(async ({ data }: any) => {
          const code = String(data.colony_code).trim().toUpperCase()
          const row = {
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
        findUnique: vi.fn(async ({ where }: any) => {
          if (where?.colony_code) {
            const c = target.colonies.get(String(where.colony_code).toUpperCase())
            return c ? { ...c } : null
          }
          return null
        }),
        findFirst: vi.fn(async ({ where }: any) => {
          const candidates = Array.isArray(where?.OR) ? where.OR : [where]
          for (const c of target.colonies.values()) {
            for (const cond of candidates) {
              if (cond?.colony_id && c.colony_id === cond.colony_id) return { ...c }
              if (cond?.colony_code) {
                const code =
                  typeof cond.colony_code === 'string'
                    ? cond.colony_code
                    : cond.colony_code.equals
                if (code && c.colony_code.toUpperCase() === code.toUpperCase()) return { ...c }
              }
            }
          }
          return null
        }),
        findMany: vi.fn(async () => Array.from(target.colonies.values())),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      colony_plot: {
        createMany: vi.fn(async ({ data }: any) => {
          for (const p of data) {
            const key = `${String(p.colony_code).toUpperCase()}:${String(p.plot_no).toUpperCase()}`
            if (!target.colonyPlots.has(key)) {
              target.colonyPlots.set(key, {
                ...p,
                allotted_paf_id: null,
                allotment_ref: null,
                allotted_at: null,
                allotted_by: null,
                possession_status: 'PENDING',
                possession_date: null,
              })
            }
          }
          return { count: data.length }
        }),
        findFirst: vi.fn(async ({ where }: any) => {
          const code = String(where?.colony_code?.equals ?? where?.colony_code ?? '').toUpperCase()
          const plotNo = String(where?.plot_no?.equals ?? where?.plot_no ?? '').toUpperCase()
          const p = target.colonyPlots.get(`${code}:${plotNo}`)
          return p ? { ...p } : null
        }),
        groupBy: vi.fn(async () => []),
      },
      plot_allotment: {
        findFirst: vi.fn(async ({ where }: any) => {
          if (where?.allotment_id) {
            return target.allotments.get(where.allotment_id) ?? null
          }
          if (where?.paf_id) {
            for (const a of target.allotments.values()) {
              if (a.paf_id === where.paf_id && a.status.toUpperCase() !== 'CANCELLED') {
                return { ...a }
              }
            }
          }
          return null
        }),
        count: vi.fn(async ({ where }: any) => {
          const code = String(where?.colony_code || '').toUpperCase()
          return Array.from(target.allotments.values()).filter(
            (a) => a.colony_code.toUpperCase() === code
          ).length
        }),
        create: vi.fn(async ({ data }: any) => {
          const id = data.allotment_id || `aaaaaaaa-aaaa-4aaa-8aaa-${String(++seq).padStart(12, '0')}`
          const rec = {
            allotment_id: id,
            allotment_ref: data.allotment_ref,
            paf_id: data.paf_id,
            colony_code: data.colony_code,
            plot_no: data.plot_no,
            plot_area_sqm: data.plot_area_sqm,
            allotted_at: data.allotted_at ?? new Date(),
            allotted_by: data.allotted_by ?? 'system',
            status: data.status || 'DRAFT',
            possession_status: data.possession_status || 'PENDING',
            deed_reg_no: null,
            deed_reg_date: null,
            entry_ts: new Date(),
          }
          target.allotments.set(id, rec)
          return { ...rec }
        }),
      },
      paf_family: {
        findUnique: vi.fn(async ({ where }: any) => {
          const fam = target.pafFamilies.get(where?.paf_id)
          if (!fam) return null
          return {
            ...fam,
            paf_asset: target.pafAssets.filter((a) => a.paf_id === fam.paf_id),
            paf_family_member: [],
          }
        }),
      },
      paf_asset: {
        findMany: vi.fn(async ({ where }: any) => {
          const ids: string[] = where?.paf_id?.in ?? []
          return target.pafAssets.filter((a) => ids.includes(a.paf_id) && a.asset_state === 'ACTIVE')
        }),
      },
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
            id: `proc-${++seq}`,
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
        findMany: vi.fn(async ({ where }: any) => {
          return target.actions
            .filter((a) => a.process_id === where?.process_id)
            .map((a) => ({ ...a, actor: { user_id: a.actor_id, name: `Officer ${a.actor_id}` } }))
        }),
        create: vi.fn(async ({ data }: any) => {
          const rec = { id: `act-${++seq}`, ...data, created_at: new Date() }
          target.actions.push(rec)
          return { ...rec }
        }),
      },
      milestone_definition: {
        findFirst: vi.fn(async ({ where }: any) => {
          return target.milestoneDefinitions.get(`${where?.module_code}:${where?.milestone_code}`) ?? null
        }),
      },
      manual_milestone: {
        findFirst: vi.fn(async ({ where }: any) => {
          for (const m of target.milestones.values()) {
            if (where?.entity_id && m.entity_id !== where.entity_id) continue
            if (where?.milestone_type && m.milestone_type !== where.milestone_type) continue
            if (where?.outcome && m.outcome !== where.outcome) continue
            return { ...m }
          }
          return null
        }),
        findMany: vi.fn(async () => []),
        create: vi.fn(async ({ data }: any) => {
          const rec = {
            id: `ms-${++seq}`,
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
      },
      entity_flag: {
        findFirst: vi.fn(async () => null),
      },
    }
  }

  reset()
  return { state: s, resetState: reset, mockDb: buildClient(s) }
})

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn(async () => undefined) },
}))

import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import { RNR_ALLOTMENT_STATES, RNR_COLONY_STATES } from '@/core/workflow/flows/rnr.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { PrismaColonyPlotRepository } from '@/infrastructure/persistence/repositories/PrismaColonyPlotRepository'
import { PrismaResettlementCandidateRepository } from '@/infrastructure/persistence/repositories/PrismaResettlementCandidateRepository'
import { CreateColonyUseCase } from '@/application/use-cases/rnr-payrolls/CreateColonyUseCase'
import { AdvanceRnrColonyWorkflowUseCase } from '@/application/use-cases/rnr-payrolls/AdvanceRnrColonyWorkflowUseCase'
import { CertifyColonyAmenitiesUseCase } from '@/application/use-cases/rnr-payrolls/CertifyColonyAmenitiesUseCase'
import { PopulateResettlementCandidatesUseCase } from '@/application/use-cases/rnr-payrolls/PopulateResettlementCandidatesUseCase'
import { GetEligibleColonyPafsUseCase } from '@/application/use-cases/rnr-payrolls/GetEligibleColonyPafsUseCase'
import { AllotColonyPlotUseCase } from '@/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase'
import { AdvanceRnrAllotmentUseCase } from '@/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase'
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import '@/core/workflow/services/ProposalMilestoneProgressionService'

describe('Resettlement Colony E2E Regression Suite (Step 6)', () => {
  let colonyRepo: PrismaColonyPlotRepository
  let candidateRepo: PrismaResettlementCandidateRepository
  let engine: WorkflowSpineEngine
  let createColony: CreateColonyUseCase
  let advanceColony: AdvanceRnrColonyWorkflowUseCase
  let certifyAmenities: CertifyColonyAmenitiesUseCase
  let populateCandidates: PopulateResettlementCandidatesUseCase
  let getEligiblePafs: GetEligibleColonyPafsUseCase
  let allotColonyPlot: AllotColonyPlotUseCase
  let advanceAllotment: AdvanceRnrAllotmentUseCase

  const PROJ_CD = 'PRJ-REG-01'
  const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111'
  const PAYROLL_ID = 'rnr-pay-reg-01'
  const VALID_JUSTIFICATION =
    'Statutory field verification and R&R compliance checks completed satisfactorily'

  const unitActor = {
    id: 101,
    roles: ['Project Agent', 'Land Clerk', 'Surveyor'],
    permissions: ['tier.unit_office', 'rnr.view', 'rnr.create', 'rnr.assemble'],
  }
  const areaActor = {
    id: 201,
    roles: ['Area Land Officer', 'Area General Manager'],
    permissions: ['tier.area_office', 'rnr.view', 'rnr.area_vet'],
  }
  const hqActor = {
    id: 301,
    roles: ['GM LRE', 'Land Officer LRE'],
    permissions: ['tier.hq_office', 'rnr.view', 'rnr.hq_vet', 'workflow.approve'],
  }

  beforeEach(() => {
    resetState()
    colonyRepo = new PrismaColonyPlotRepository()
    candidateRepo = new PrismaResettlementCandidateRepository()
    engine = new WorkflowSpineEngine({
      prisma: mockDb,
      flows: FLOWS as any,
      guards: GUARDS,
      plugins: [...MODULE_PLUGINS],
      eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
    })
    createColony = new CreateColonyUseCase(colonyRepo, { engine })
    advanceColony = new AdvanceRnrColonyWorkflowUseCase({ engine, colonyPlotRepo: colonyRepo })
    certifyAmenities = new CertifyColonyAmenitiesUseCase(colonyRepo)
    populateCandidates = new PopulateResettlementCandidatesUseCase(candidateRepo)
    getEligiblePafs = new GetEligibleColonyPafsUseCase(colonyRepo, candidateRepo)
    allotColonyPlot = new AllotColonyPlotUseCase(colonyRepo, candidateRepo, { engine })
    advanceAllotment = new AdvanceRnrAllotmentUseCase({ engine })
  })

  function seedDisplacedPaf(
    pafId: string,
    headName: string,
    resettlementOption: 'PLOT' | 'CASH_IN_LIEU' | 'LUMP_SUM' = 'PLOT'
  ) {
    const fam = {
      paf_id: pafId,
      proposal_id: PROPOSAL_ID,
      proj_cd: PROJ_CD,
      family_head_name: headName,
      category: 'HOMESTEAD_LOSER',
      socioeconomic: {},
      resettlement_option: resettlementOption === 'LUMP_SUM' ? null : resettlementOption,
      housing_option: resettlementOption === 'LUMP_SUM' ? 'LUMP_SUM' : null,
      sc_st_obc: 'ST',
      is_bpl: true,
      members_count: 4,
      superseded_by: null,
    }
    state.pafFamilies.set(pafId, fam)
    state.materializedFamilies.push(fam)
    state.pafAssets.push({
      paf_id: pafId,
      asset_id: `AST-${pafId}`,
      asset_class: 'STRUCTURE',
      asset_type: 'HOMESTEAD',
      description: 'Residential homestead structure',
      asset_state: 'ACTIVE',
    })
  }

  async function createAndActivateColony(colonyCode = 'COL-REG-01') {
    const cr = await createColony.execute({
      colony_code: colonyCode,
      colony_name: 'Regression Test Resettlement Colony',
      proj_cd: PROJ_CD,
      mouza_lgd: 340012,
      total_plots: 4,
      is_urban: true,
      entry_by: '101',
    })
    expect(cr.isSuccess).toBe(true)
    if (!cr.isSuccess) throw new Error(cr.error)

    await advanceColony.execute({
      colonyIdOrCode: colonyCode,
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceColony.execute({
      colonyIdOrCode: colonyCode,
      action: 'AREA_VET',
      toState: RNR_COLONY_STATES.AREA_VETTING,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceColony.execute({
      colonyIdOrCode: colonyCode,
      action: 'APPROVE_AREA',
      toState: RNR_COLONY_STATES.HQ_VETTING,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })

    const procRes = await engine.getProcessByEntity(
      CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      cr.value.colony_id,
      WORKFLOW_CODES.RNR_COLONY
    )
    expect(procRes.isSuccess).toBe(true)
    if (procRes.isSuccess) {
      await engine.claim(procRes.value.id, hqActor.id)
    }

    const ms = await manualMilestoneService.recordMilestone(
      {
        entity_type: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
        entity_id: cr.value.colony_id,
        milestone_type: 'RNR_CMD_SANCTION',
        authority: 'CMD (Offline Order)',
        reference_no: 'CMD/RNR/2026/100',
        outcome: 'COMPLETED',
        user_id: String(hqActor.id),
      },
      { id: String(hqActor.id), roles: hqActor.roles, permissions: hqActor.permissions }
    )
    expect(ms.isSuccess).toBe(true)
    return cr.value
  }

  it('(a) Plot-race test: 2 parallel transitions to PLOT_SELECTED on same plot let exactly 1 win', async () => {
    await createAndActivateColony('COL-RACE')
    seedDisplacedPaf('PAF-RACE-1', 'Raju Munda', 'PLOT')
    seedDisplacedPaf('PAF-RACE-2', 'Sita Oraon', 'PLOT')

    await populateCandidates.execute({
      payroll_id: PAYROLL_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: PROJ_CD,
      award_no: 'RNR/PRJ-REG-01/0001',
      actor_id: '301',
    })

    // Both families initiate DRAFT dockets targeting the same VACANT plot P-001
    const d1 = await allotColonyPlot.execute({
      paf_id: 'PAF-RACE-1',
      colony_code: 'COL-RACE',
      plot_no: 'P-001',
      allotted_by: '101',
      year: 2026,
    })
    const d2 = await allotColonyPlot.execute({
      paf_id: 'PAF-RACE-2',
      colony_code: 'COL-RACE',
      plot_no: 'P-001',
      allotted_by: '101',
      year: 2026,
    })
    expect(d1.isSuccess).toBe(true)
    expect(d2.isSuccess).toBe(true)
    if (!d1.isSuccess || !d2.isSuccess) return

    const id1 = d1.value.allotment_id!
    const id2 = d2.value.allotment_id!

    // Advance both to COLONY_PLOT_DRAFTED
    for (const id of [id1, id2]) {
      await advanceAllotment.execute({
        allotmentId: id,
        action: 'VERIFY_PAF',
        toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
        user: unitActor,
        justification: VALID_JUSTIFICATION,
      })
      await advanceAllotment.execute({
        allotmentId: id,
        action: 'CONFIRM_DISPLACED',
        toState: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
        user: areaActor,
        justification: VALID_JUSTIFICATION,
      })
      await advanceAllotment.execute({
        allotmentId: id,
        action: 'DRAFT_PLOT',
        toState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
        user: unitActor,
        justification: VALID_JUSTIFICATION,
      })
    }

    // Parallel race to PLOT_SELECTED on P-001
    const [res1, res2] = await Promise.all([
      advanceAllotment.execute({
        allotmentId: id1,
        action: 'SELECT_PLOT',
        toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
        user: unitActor,
        justification: VALID_JUSTIFICATION,
      }),
      advanceAllotment.execute({
        allotmentId: id2,
        action: 'SELECT_PLOT',
        toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
        user: unitActor,
        justification: VALID_JUSTIFICATION,
      }),
    ])

    const outcomes = [res1, res2]
    const winners = outcomes.filter((r) => r.isSuccess)
    const losers = outcomes.filter((r) => r.isFailure)

    expect(winners).toHaveLength(1)
    expect(losers).toHaveLength(1)
    expect(losers[0].error).toMatch(/plotVacant|PLOT_NOT_VACANT|RESERVED/i)

    const plot = state.colonyPlots.get('COL-RACE:P-001')
    expect(plot?.status).toBe('RESERVED')
    expect(plot?.allotted_paf_id).toBe('PAF-RACE-1')
    expect(state.allotments.get(id1)?.status).toBe('PLOT_SELECTED')
    expect(state.allotments.get(id2)?.status).toBe('COLONY_PLOT_DRAFTED')
  })

  it('(b) Double-benefit test: CASH_IN_LIEU / LUMP_SUM excluded from candidate pipeline, blocked at docket creation, and blocked at guard', async () => {
    await createAndActivateColony('COL-DBL')
    seedDisplacedPaf('PAF-PLOT-OK', 'Valid Plot Family', 'PLOT')
    seedDisplacedPaf('PAF-CASH-OPT', 'Cash Option Family', 'CASH_IN_LIEU')
    seedDisplacedPaf('PAF-LUMP-OPT', 'Lump Sum Family', 'LUMP_SUM')
    seedDisplacedPaf('PAF-CASH-LINE', 'Cash Line Family', 'PLOT')
    state.cashInLieuLines.add('PAF-CASH-LINE')

    const pop = await populateCandidates.execute({
      payroll_id: PAYROLL_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: PROJ_CD,
      award_no: 'RNR/PRJ-REG-01/0002',
      actor_id: '301',
    })
    expect(pop.isSuccess).toBe(true)
    if (!pop.isSuccess) return
    expect(pop.value.candidate_paf_ids).toEqual(['PAF-PLOT-OK'])

    // Eligible PAFs endpoint/use-case excludes CASH_IN_LIEU, LUMP_SUM, and cash-line PAFs
    const eligible = await getEligiblePafs.execute({ colony_code: 'COL-DBL' })
    expect(eligible.isSuccess).toBe(true)
    if (!eligible.isSuccess) return
    expect(eligible.value.map((e) => e.paf_id)).toEqual(['PAF-PLOT-OK'])

    // AllotColonyPlotUseCase blocks CASH_IN_LIEU, LUMP_SUM, and cash-line PAFs
    const blkCash = await allotColonyPlot.execute({
      paf_id: 'PAF-CASH-OPT',
      colony_code: 'COL-DBL',
      plot_no: 'P-001',
      year: 2026,
    })
    expect(blkCash.isFailure).toBe(true)
    expect(blkCash.error).toContain('DEC-36_VIOLATION')

    const blkLump = await allotColonyPlot.execute({
      paf_id: 'PAF-LUMP-OPT',
      colony_code: 'COL-DBL',
      plot_no: 'P-001',
      year: 2026,
    })
    expect(blkLump.isFailure).toBe(true)
    expect(blkLump.error).toContain('DEC-36_VIOLATION')

    const blkLine = await allotColonyPlot.execute({
      paf_id: 'PAF-CASH-LINE',
      colony_code: 'COL-DBL',
      plot_no: 'P-001',
      year: 2026,
    })
    expect(blkLine.isFailure).toBe(true)
    expect(blkLine.error).toContain('DEC-36_VIOLATION')

    // Even if a pre-existing DRAFT docket existed before cash-in-lieu was taken, pafEligibilityVerified blocks advancement
    state.allotments.set('allot-cash-bypass', {
      allotment_id: 'allot-cash-bypass',
      allotment_ref: 'ALLOT/COL-DBL/2026/0099',
      paf_id: 'PAF-CASH-LINE',
      colony_code: 'COL-DBL',
      plot_no: 'P-002',
      plot_area_sqm: 100,
      allotted_at: new Date(),
      allotted_by: '101',
      status: 'DRAFT',
      possession_status: 'PENDING',
    })
    const guardBlock = await advanceAllotment.execute({
      allotmentId: 'allot-cash-bypass',
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(guardBlock.isFailure).toBe(true)
    expect(guardBlock.error).toContain('pafEligibilityVerified')
  })

  it('(c) No-CMD-milestone test: colony starts PENDING_APPROVAL, blocks ACTIVE & plot allotment without RNR_CMD_SANCTION, activates once recorded', async () => {
    const cr = await createColony.execute({
      colony_code: 'COL-NOCMD',
      colony_name: 'Colony Awaiting CMD Sanction',
      proj_cd: PROJ_CD,
      mouza_lgd: 340012,
      total_plots: 3,
      is_urban: false,
      entry_by: '101',
    })
    expect(cr.isSuccess).toBe(true)
    if (!cr.isSuccess) return
    expect(cr.value.status).toBe('PENDING_APPROVAL')

    seedDisplacedPaf('PAF-WAIT-1', 'Waiting Family', 'PLOT')
    await populateCandidates.execute({
      payroll_id: PAYROLL_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: PROJ_CD,
      actor_id: '301',
    })

    // Cannot initiate allotment while PENDING_APPROVAL
    const allotWhilePending = await allotColonyPlot.execute({
      paf_id: 'PAF-WAIT-1',
      colony_code: 'COL-NOCMD',
      plot_no: 'P-001',
      year: 2026,
    })
    expect(allotWhilePending.isFailure).toBe(true)
    expect(allotWhilePending.error).toContain('COLONY_NOT_ACTIVE')

    // Advance PENDING_APPROVAL -> UNIT_SUBMITTED -> AREA_VETTING -> HQ_VETTING
    await advanceColony.execute({
      colonyIdOrCode: 'COL-NOCMD',
      action: 'SUBMIT_UNIT',
      toState: RNR_COLONY_STATES.UNIT_SUBMITTED,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceColony.execute({
      colonyIdOrCode: 'COL-NOCMD',
      action: 'AREA_VET',
      toState: RNR_COLONY_STATES.AREA_VETTING,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceColony.execute({
      colonyIdOrCode: 'COL-NOCMD',
      action: 'APPROVE_AREA',
      toState: RNR_COLONY_STATES.HQ_VETTING,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })

    // Attempt HQ_VETTING -> ACTIVE without RNR_CMD_SANCTION milestone -> fails closed
    const noCmdRes = await advanceColony.execute({
      colonyIdOrCode: 'COL-NOCMD',
      action: 'ACTIVATE_COLONY',
      toState: RNR_COLONY_STATES.ACTIVE,
      user: hqActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(noCmdRes.isFailure).toBe(true)
    expect(noCmdRes.error).toContain('milestoneRecorded')
    expect((await colonyRepo.findColonyByCode('COL-NOCMD'))?.status).toBe('HQ_VETTING')

    // Claim & record RNR_CMD_SANCTION -> auto-progresses to ACTIVE
    const procRes = await engine.getProcessByEntity(
      CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      cr.value.colony_id,
      WORKFLOW_CODES.RNR_COLONY
    )
    expect(procRes.isSuccess).toBe(true)
    if (procRes.isSuccess) {
      await engine.claim(procRes.value.id, hqActor.id)
    }

    const msRes = await manualMilestoneService.recordMilestone(
      {
        entity_type: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
        entity_id: cr.value.colony_id,
        milestone_type: 'RNR_CMD_SANCTION',
        authority: 'CMD (Offline)',
        reference_no: 'CMD/RNR/2026/202',
        outcome: 'COMPLETED',
        user_id: String(hqActor.id),
      },
      { id: String(hqActor.id), roles: hqActor.roles, permissions: hqActor.permissions }
    )
    expect(msRes.isSuccess).toBe(true)
    expect((await colonyRepo.findColonyByCode('COL-NOCMD'))?.status).toBe('ACTIVE')

    // Now docket creation succeeds in DRAFT
    const allotNow = await allotColonyPlot.execute({
      paf_id: 'PAF-WAIT-1',
      colony_code: 'COL-NOCMD',
      plot_no: 'P-001',
      year: 2026,
    })
    expect(allotNow.isSuccess).toBe(true)
    if (allotNow.isSuccess) {
      expect(allotNow.value.status).toBe('DRAFT')
    }
  })

  it('(d) Full docket DRAFT -> CLOSED + RETURN path + CANCEL path with audit history on every hop', async () => {
    await createAndActivateColony('COL-FULL')
    seedDisplacedPaf('PAF-FULL-1', 'Full Path Family', 'PLOT')
    seedDisplacedPaf('PAF-CANCEL-2', 'Cancelled Path Family', 'PLOT')

    await populateCandidates.execute({
      payroll_id: PAYROLL_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: PROJ_CD,
      award_no: 'RNR/PRJ-REG-01/0003',
      actor_id: '301',
    })

    // 1. Create DRAFT docket for PAF-FULL-1
    const d1 = await allotColonyPlot.execute({
      paf_id: 'PAF-FULL-1',
      colony_code: 'COL-FULL',
      plot_no: 'P-001',
      allotted_by: '101',
      year: 2026,
    })
    expect(d1.isSuccess).toBe(true)
    if (!d1.isSuccess) return
    const id1 = d1.value.allotment_id!

    // Plot still VACANT in DRAFT
    expect(state.colonyPlots.get('COL-FULL:P-001')?.status).toBe('VACANT')

    // 2. Advance DRAFT -> PAF_ELIGIBILITY_VERIFIED -> DISPLACED_STATUS_CONFIRMED -> COLONY_PLOT_DRAFTED -> PLOT_SELECTED
    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'VERIFY_PAF',
          toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
          user: unitActor,
          justification: VALID_JUSTIFICATION,
        })
      ).isSuccess
    ).toBe(true)

    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'CONFIRM_DISPLACED',
          toState: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
          user: areaActor,
          justification: VALID_JUSTIFICATION,
        })
      ).isSuccess
    ).toBe(true)

    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'DRAFT_PLOT',
          toState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
          user: unitActor,
          justification: VALID_JUSTIFICATION,
        })
      ).isSuccess
    ).toBe(true)

    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'SELECT_PLOT',
          toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
          user: unitActor,
          justification: VALID_JUSTIFICATION,
        })
      ).isSuccess
    ).toBe(true)

    expect(state.colonyPlots.get('COL-FULL:P-001')?.status).toBe('RESERVED')
    expect(state.candidates.get('PAF-FULL-1')?.status).toBe('DOCKET_DRAFTED')

    // 3. RETURN path: PLOT_SELECTED -> COLONY_PLOT_DRAFTED releases P-001 & reverts candidate to ELIGIBLE
    const ret = await advanceAllotment.execute({
      allotmentId: id1,
      action: 'RETURN',
      toState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(ret.isSuccess).toBe(true)
    expect(state.colonyPlots.get('COL-FULL:P-001')?.status).toBe('VACANT')
    expect(state.colonyPlots.get('COL-FULL:P-001')?.allotted_paf_id).toBeNull()
    expect(state.candidates.get('PAF-FULL-1')?.status).toBe('ELIGIBLE')

    // 4. Re-select a different plot P-002 -> ALLOTMENT_ORDER_DRAFTED -> SANCTIONED
    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'SELECT_PLOT',
          toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
          user: unitActor,
          justification: VALID_JUSTIFICATION,
          meta: { colony_code: 'COL-FULL', plot_no: 'P-002' },
        })
      ).isSuccess
    ).toBe(true)
    expect(state.colonyPlots.get('COL-FULL:P-002')?.status).toBe('RESERVED')

    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'DRAFT_ORDER',
          toState: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
          user: areaActor,
          justification: VALID_JUSTIFICATION,
        })
      ).isSuccess
    ).toBe(true)

    expect(
      (
        await advanceAllotment.execute({
          allotmentId: id1,
          action: 'SANCTION',
          toState: RNR_ALLOTMENT_STATES.SANCTIONED,
          user: areaActor,
          justification: VALID_JUSTIFICATION,
        })
      ).isSuccess
    ).toBe(true)
    expect(state.colonyPlots.get('COL-FULL:P-002')?.status).toBe('ALLOTTED')
    expect(state.candidates.get('PAF-FULL-1')?.status).toBe('ALLOTTED')

    // 5. POSSESSION_GIVEN blocked until civic amenities certified
    const possBlocked = await advanceAllotment.execute({
      allotmentId: id1,
      action: 'HANDOVER_POSSESSION',
      toState: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(possBlocked.isFailure).toBe(true)
    expect(possBlocked.error).toContain('civicAmenitiesCertified')

    // Certify civic amenities, then hand over possession
    const certRes = await certifyAmenities.execute({
      colonyIdOrCode: 'COL-FULL',
      user: areaActor,
    })
    expect(certRes.isSuccess).toBe(true)

    const possOk = await advanceAllotment.execute({
      allotmentId: id1,
      action: 'HANDOVER_POSSESSION',
      toState: RNR_ALLOTMENT_STATES.POSSESSION_GIVEN,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(possOk.isSuccess).toBe(true)
    expect(state.colonyPlots.get('COL-FULL:P-002')?.status).toBe('HANDED_OVER')

    // 6. CLOSED requires deed_reg_no
    const closeNoDeed = await advanceAllotment.execute({
      allotmentId: id1,
      action: 'CLOSE',
      toState: RNR_ALLOTMENT_STATES.CLOSED,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(closeNoDeed.isFailure).toBe(true)
    expect(closeNoDeed.error).toContain('DEED_REG_NO_REQUIRED')

    const closeOk = await advanceAllotment.execute({
      allotmentId: id1,
      action: 'CLOSE',
      toState: RNR_ALLOTMENT_STATES.CLOSED,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
      meta: { deed_reg_no: 'DEED/REG/2026/0888' },
    })
    expect(closeOk.isSuccess).toBe(true)
    expect(state.allotments.get(id1)?.status).toBe('CLOSED')
    expect(state.allotments.get(id1)?.deed_reg_no).toBe('DEED/REG/2026/0888')

    // Assert workflow_action audit history recorded all 10 successful transitions for docket 1
    const proc1 = Array.from(state.processes.values()).find((p) => p.entity_id === id1)
    const actionsForDocket1 = state.actions.filter((a) => a.process_id === proc1.id)
    expect(actionsForDocket1).toHaveLength(10)
    expect(actionsForDocket1.map((a) => `${a.from_state}->${a.to_state}`)).toEqual([
      'DRAFT->PAF_ELIGIBILITY_VERIFIED',
      'PAF_ELIGIBILITY_VERIFIED->DISPLACED_STATUS_CONFIRMED',
      'DISPLACED_STATUS_CONFIRMED->COLONY_PLOT_DRAFTED',
      'COLONY_PLOT_DRAFTED->PLOT_SELECTED',
      'PLOT_SELECTED->COLONY_PLOT_DRAFTED',
      'COLONY_PLOT_DRAFTED->PLOT_SELECTED',
      'PLOT_SELECTED->ALLOTMENT_ORDER_DRAFTED',
      'ALLOTMENT_ORDER_DRAFTED->SANCTIONED',
      'SANCTIONED->POSSESSION_GIVEN',
      'POSSESSION_GIVEN->CLOSED',
    ])

    // 7. CANCEL path on second docket releases P-003 and reverts candidate to ELIGIBLE
    const d2 = await allotColonyPlot.execute({
      paf_id: 'PAF-CANCEL-2',
      colony_code: 'COL-FULL',
      plot_no: 'P-003',
      allotted_by: '101',
      year: 2026,
    })
    expect(d2.isSuccess).toBe(true)
    if (!d2.isSuccess) return
    const id2 = d2.value.allotment_id!

    await advanceAllotment.execute({
      allotmentId: id2,
      action: 'VERIFY_PAF',
      toState: RNR_ALLOTMENT_STATES.PAF_ELIGIBILITY_VERIFIED,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceAllotment.execute({
      allotmentId: id2,
      action: 'CONFIRM_DISPLACED',
      toState: RNR_ALLOTMENT_STATES.DISPLACED_STATUS_CONFIRMED,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceAllotment.execute({
      allotmentId: id2,
      action: 'DRAFT_PLOT',
      toState: RNR_ALLOTMENT_STATES.COLONY_PLOT_DRAFTED,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    await advanceAllotment.execute({
      allotmentId: id2,
      action: 'SELECT_PLOT',
      toState: RNR_ALLOTMENT_STATES.PLOT_SELECTED,
      user: unitActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(state.colonyPlots.get('COL-FULL:P-003')?.status).toBe('RESERVED')

    const cancelRes = await advanceAllotment.execute({
      allotmentId: id2,
      action: 'CANCEL',
      toState: RNR_ALLOTMENT_STATES.CANCELLED,
      user: areaActor,
      justification: VALID_JUSTIFICATION,
    })
    expect(cancelRes.isSuccess).toBe(true)
    expect(state.allotments.get(id2)?.status).toBe('CANCELLED')
    expect(state.colonyPlots.get('COL-FULL:P-003')?.status).toBe('VACANT')
    expect(state.colonyPlots.get('COL-FULL:P-003')?.allotted_paf_id).toBeNull()
    expect(state.candidates.get('PAF-CANCEL-2')?.status).toBe('ELIGIBLE')
  })
})
