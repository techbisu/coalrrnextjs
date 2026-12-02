// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Mocks ───────────────────────────────────────────────────────────────────
const mockAuthorizeApi = vi.fn()
vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: (...args: any[]) => mockAuthorizeApi(...args),
}))

const mockAuditLog = vi.fn().mockResolvedValue(undefined)
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: (...args: any[]) => mockAuditLog(...args),
  },
}))

const mockEventPublish = vi.fn().mockResolvedValue(undefined)
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: (...args: any[]) => mockEventPublish(...args),
  },
}))

// In-memory store backing mocked Prisma $queryRaw / models
interface StoreState {
  materializedFamilies: Array<{
    paf_id: string
    proposal_id: string
    proj_cd: string
    family_head_name: string
    category: string
    socioeconomic: unknown
    resettlement_option: string | null
    housing_option: string | null
    sc_st_obc?: string | null
    is_bpl?: boolean
    members_count?: number
  }>
  assets: Array<{
    paf_id: string
    asset_id: string
    asset_class: string
    asset_type: string
    description: string | null
    asset_state: string
  }>
  cashInLieuLines: Array<{ paf_id: string }>
  allotments: Array<{ paf_id: string }>
  candidates: Map<
    string,
    {
      candidate_id: string
      paf_id: string
      payroll_id: string
      proposal_id: string
      proj_cd: string
      award_no: string | null
      status: string
    }
  >
  colonies: Map<
    string,
    {
      colony_id: string
      colony_code: string
      colony_name: string
      proj_cd: string | null
      status: string
    }
  >
}

const store: StoreState = {
  materializedFamilies: [],
  assets: [],
  cashInLieuLines: [],
  allotments: [],
  candidates: new Map(),
  colonies: new Map(),
}

const mockQueryRaw = vi.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
  const sql = strings.join(' ')

  // 1. Materialized families query in populateFromPublishedAward
  if (sql.includes('FROM rnr.payroll_family_materialization')) {
    return store.materializedFamilies
  }

  // 2. Cash-in-lieu payroll line exclusion query
  if (sql.includes('FROM rnr.payroll_line pl') && sql.includes('HOUSE_CASH_IN_LIEU') && !sql.includes('FROM rnr.resettlement_candidate')) {
    return store.cashInLieuLines
  }

  // 3. Plot allotment exclusion query
  if (sql.includes('FROM rnr.plot_allotment') && !sql.includes('FROM rnr.resettlement_candidate')) {
    return store.allotments
  }

  // 4. Existing active candidates check
  if (sql.includes('SELECT paf_id, payroll_id, status') && sql.includes('FROM rnr.resettlement_candidate')) {
    return Array.from(store.candidates.values()).filter((c) => c.status !== 'CANCELLED')
  }

  // 5. Upsert into rnr.resettlement_candidate
  if (sql.includes('INSERT INTO rnr.resettlement_candidate')) {
    const [pafId, payrollId, proposalId, projCd, awardNo] = values
    const key = `${payrollId}::${pafId}`
    const existing = store.candidates.get(key)
    if (existing) {
      if (existing.status === 'ALLOTTED') return []
      existing.award_no = awardNo ?? existing.award_no
      return [{ inserted: false }]
    }
    store.candidates.set(key, {
      candidate_id: `cand-${store.candidates.size + 1}`,
      paf_id: pafId,
      payroll_id: payrollId,
      proposal_id: proposalId,
      proj_cd: projCd,
      award_no: awardNo ?? null,
      status: 'ELIGIBLE',
    })
    return [{ inserted: true }]
  }

  // 6. Query eligible candidates for colony project
  if (sql.includes('FROM rnr.resettlement_candidate rc')) {
    const projCd = values[0]
    const searchParam = values[1] as string | null
    const searchLower = searchParam ? searchParam.replace(/%/g, '').toLowerCase() : null

    const allotedSet = new Set(store.allotments.map((a) => a.paf_id))
    const cashSet = new Set(store.cashInLieuLines.map((c) => c.paf_id))
    const famMap = new Map(store.materializedFamilies.map((f) => [f.paf_id, f]))

    return Array.from(store.candidates.values())
      .filter((c) => c.proj_cd === projCd && c.status === 'ELIGIBLE')
      .filter((c) => !allotedSet.has(c.paf_id) && !cashSet.has(c.paf_id))
      .map((c) => {
        const fam = famMap.get(c.paf_id)
        return {
          candidate_id: c.candidate_id,
          paf_id: c.paf_id,
          family_head_name: fam?.family_head_name ?? 'Unknown',
          category: fam?.category ?? 'LANDOWNER',
          sc_st_obc: fam?.sc_st_obc ?? null,
          is_bpl: fam?.is_bpl ?? false,
          members_count: fam?.members_count ?? 0,
          proj_cd: c.proj_cd,
          proposal_id: c.proposal_id,
          award_no: c.award_no,
          resettlement_option: fam?.resettlement_option ?? 'PLOT',
        }
      })
      .filter((row) => {
        if (!searchLower) return true
        return (
          row.family_head_name.toLowerCase().includes(searchLower) ||
          row.paf_id.toLowerCase().includes(searchLower)
        )
      })
  }

  // 7. Allocate R&R award no
  if (sql.includes('rnr.allocate_rr_award_no')) {
    return [{ award_no: `RNR/${values[0]}/0001` }]
  }

  return []
})

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: (...args: any[]) => (mockQueryRaw as any)(...args),
    $executeRaw: vi.fn().mockResolvedValue(1),
    paf_asset: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.paf_id?.in ?? []
        return store.assets.filter((a) => ids.includes(a.paf_id) && a.asset_state === 'ACTIVE')
      }),
    },
    colony: {
      findUnique: vi.fn(async ({ where }: any) => {
        const code = String(where?.colony_code || '').toUpperCase()
        return store.colonies.get(code) ?? null
      }),
    },
    payroll: {
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({}),
    },
  },
}))

import { domainEventRegistry } from '@/core/jobs/handlers/processDomainEvent.job'
import { RnrEntitlementCalculationService } from '@/domain/services/rnr/RnrEntitlementCalculationService'
import { rnrPayrollPlugin } from '@/modules/rnr-payrolls/workflow'
import { RNR_PAYROLL_STATES } from '@/core/workflow/flows/rnr.flow'
import { GET as getEligiblePafsRoute } from '@/app/api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs/route'

const PROPOSAL_UUID = '11111111-1111-4111-8111-111111111111'
const PAYROLL_ID = 'rnr-payroll-001'
const PROJ_CD = 'PRJ_ALPHA'

describe('Resettlement Colony Candidate Pipeline (Wave 1 Step 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store.materializedFamilies = []
    store.assets = []
    store.cashInLieuLines = []
    store.allotments = []
    store.candidates.clear()
    store.colonies.clear()

    store.colonies.set('COL_ALPHA', {
      colony_id: 'col-uuid-1',
      colony_code: 'COL_ALPHA',
      colony_name: 'Alpha Resettlement Colony',
      proj_cd: PROJ_CD,
      status: 'ACTIVE',
    })

    mockAuthorizeApi.mockResolvedValue({
      success: true,
      user: { id: '42', roles: ['Land Officer LRE'], permissions: ['rnr.view'] },
    })
  })

  it('normalizes resettlement_option / housing_option consistently', () => {
    expect(RnrEntitlementCalculationService.normalizeResettlementOption('PLOT')).toBe('PLOT')
    expect(RnrEntitlementCalculationService.normalizeResettlementOption('LUMP_SUM')).toBe(
      'CASH_IN_LIEU'
    )
    expect(RnrEntitlementCalculationService.normalizeResettlementOption('CASH_IN_LIEU')).toBe(
      'CASH_IN_LIEU'
    )
    expect(RnrEntitlementCalculationService.normalizeResettlementOption('UNDECIDED')).toBe(
      'UNDECIDED'
    )
    expect(
      RnrEntitlementCalculationService.resolveHousingOption(null, null, {
        resettlement_option: 'plot',
      })
    ).toBe('PLOT')
    expect(RnrEntitlementCalculationService.resolveHousingOption('UNDECIDED')).toBe(
      'CASH_IN_LIEU'
    )
  })

  it('RNR_AWARD_PUBLISHED populates only displaced PLOT PAFs without cash-in-lieu or active allotment, and is idempotent', async () => {
    store.materializedFamilies = [
      {
        paf_id: 'PAF-PLOT-01',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Birsa Munda',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
        sc_st_obc: 'ST',
        is_bpl: true,
        members_count: 4,
      },
      {
        paf_id: 'PAF-NON-DISPLACED-02',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Somra Oraon',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
      },
      {
        paf_id: 'PAF-CASH-OPT-03',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Ramesh Mahato',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'CASH_IN_LIEU',
        housing_option: null,
      },
      {
        paf_id: 'PAF-LUMP-OPT-04',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Sita Devi',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: null,
        housing_option: 'LUMP_SUM',
      },
      {
        paf_id: 'PAF-CASH-LINE-05',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Karim Ansari',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
      },
      {
        paf_id: 'PAF-ALLOTTED-06',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Lakshmi Baskey',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
      },
    ]

    store.assets = [
      {
        paf_id: 'PAF-PLOT-01',
        asset_id: 'AST-1',
        asset_class: 'STRUCTURE',
        asset_type: 'HOMESTEAD',
        description: 'Residential homestead',
        asset_state: 'ACTIVE',
      },
      {
        paf_id: 'PAF-NON-DISPLACED-02',
        asset_id: 'AST-2',
        asset_class: 'LAND',
        asset_type: 'AGRICULTURAL_LAND',
        description: 'Paddy field only',
        asset_state: 'ACTIVE',
      },
      {
        paf_id: 'PAF-CASH-OPT-03',
        asset_id: 'AST-3',
        asset_class: 'STRUCTURE',
        asset_type: 'HOMESTEAD',
        description: 'Residential house',
        asset_state: 'ACTIVE',
      },
      {
        paf_id: 'PAF-LUMP-OPT-04',
        asset_id: 'AST-4',
        asset_class: 'STRUCTURE',
        asset_type: 'HOMESTEAD',
        description: 'Residential house',
        asset_state: 'ACTIVE',
      },
      {
        paf_id: 'PAF-CASH-LINE-05',
        asset_id: 'AST-5',
        asset_class: 'STRUCTURE',
        asset_type: 'HOMESTEAD',
        description: 'Residential house',
        asset_state: 'ACTIVE',
      },
      {
        paf_id: 'PAF-ALLOTTED-06',
        asset_id: 'AST-6',
        asset_class: 'STRUCTURE',
        asset_type: 'HOMESTEAD',
        description: 'Residential house',
        asset_state: 'ACTIVE',
      },
    ]

    store.cashInLieuLines = [{ paf_id: 'PAF-CASH-LINE-05' }]
    store.allotments = [{ paf_id: 'PAF-ALLOTTED-06' }]

    const handler = domainEventRegistry.RNR_AWARD_PUBLISHED
    const res1 = await handler({
      event_name: 'RNR_AWARD_PUBLISHED',
      entity_id: PAYROLL_ID,
      user_id: '42',
      data: {
        payroll_id: PAYROLL_ID,
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        award_no: 'RNR/PRJ_ALPHA/0001',
      },
    })

    expect(res1.handled).toBe(true)
    expect(res1.action).toBe('RNR_AWARD_PUBLISHED_CANDIDATES_POPULATED')
    expect(res1.details?.inserted_count).toBe(1)
    expect(res1.details?.skipped_count).toBe(5)
    expect(res1.details?.candidate_paf_ids).toEqual(['PAF-PLOT-01'])

    // Replay / re-delivery must be idempotent (0 new inserts, 1 update)
    const res2 = await handler({
      event_name: 'RNR_AWARD_PUBLISHED',
      entity_id: PAYROLL_ID,
      user_id: '42',
      data: {
        payroll_id: PAYROLL_ID,
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        award_no: 'RNR/PRJ_ALPHA/0001',
      },
    })
    expect(res2.details?.inserted_count).toBe(0)
    expect(res2.details?.updated_count).toBe(1)
    expect(store.candidates.size).toBe(1)
  })

  it('rnrPayrollPlugin.onTransition emits RNR_AWARD_PUBLISHED when reaching RNR_AWARD_APPROVED', async () => {
    const fakeTx = {
      payroll: {
        findUnique: vi.fn().mockResolvedValue({
          id: PAYROLL_ID,
          payroll_code: 'RNR-2026-01',
          proposal_id: PROPOSAL_UUID,
          rr_award_no: null,
          total_award: '450000.00',
          acq_proposal: { proj_cd: PROJ_CD },
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      $queryRaw: mockQueryRaw,
    }

    await rnrPayrollPlugin.onTransition?.(
      {
        id: 'act-1',
        processId: 'proc-1',
        entityId: PAYROLL_ID,
        entityType: 'RNR_PAYROLL',
        action: 'APPROVE_AWARD',
        fromState: RNR_PAYROLL_STATES.CMD_SANCTION,
        toState: RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
        actorId: 42,
        justification: 'CMD administrative sanction recorded for R&R award',
        createdAt: new Date(),
      } as any,
      fakeTx
    )

    expect(mockEventPublish).toHaveBeenCalledTimes(1)
    expect(mockEventPublish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'RNR_AWARD_PUBLISHED',
        entity_id: PAYROLL_ID,
        data: expect.objectContaining({
          payroll_id: PAYROLL_ID,
          proposal_id: PROPOSAL_UUID,
          proj_cd: PROJ_CD,
          award_no: 'RNR/PRJ_ALPHA/0001',
        }),
      }),
      fakeTx
    )
  })

  it('GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs returns [] when no R&R award is published', async () => {
    // Even with families present in paf_family, none are in rnr.resettlement_candidate yet
    store.materializedFamilies = [
      {
        paf_id: 'PAF-UNPUBLISHED-01',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Unpublished Award Family',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
      },
    ]

    const req = new Request('http://localhost/api/rnr-payrolls/colonies/COL_ALPHA/eligible-pafs')
    const res = await getEligiblePafsRoute(req as any, {
      params: Promise.resolve({ colonyCode: 'COL_ALPHA' }),
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json).toEqual([])
  })

  it('GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs returns only candidate rows for the colony project', async () => {
    store.materializedFamilies = [
      {
        paf_id: 'PAF-PLOT-01',
        proposal_id: PROPOSAL_UUID,
        proj_cd: PROJ_CD,
        family_head_name: 'Birsa Munda',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
        sc_st_obc: 'ST',
        is_bpl: true,
        members_count: 5,
      },
      {
        paf_id: 'PAF-OTHER-PROJ-02',
        proposal_id: PROPOSAL_UUID,
        proj_cd: 'PRJ_BETA',
        family_head_name: 'Other Project Head',
        category: 'LANDOWNER',
        socioeconomic: {},
        resettlement_option: 'PLOT',
        housing_option: null,
      },
    ]

    store.candidates.set(`${PAYROLL_ID}::PAF-PLOT-01`, {
      candidate_id: 'cand-1',
      paf_id: 'PAF-PLOT-01',
      payroll_id: PAYROLL_ID,
      proposal_id: PROPOSAL_UUID,
      proj_cd: PROJ_CD,
      award_no: 'RNR/PRJ_ALPHA/0001',
      status: 'ELIGIBLE',
    })
    store.candidates.set(`rnr-other::PAF-OTHER-PROJ-02`, {
      candidate_id: 'cand-2',
      paf_id: 'PAF-OTHER-PROJ-02',
      payroll_id: 'rnr-other',
      proposal_id: PROPOSAL_UUID,
      proj_cd: 'PRJ_BETA',
      award_no: 'RNR/PRJ_BETA/0001',
      status: 'ELIGIBLE',
    })

    const req = new Request(
      'http://localhost/api/rnr-payrolls/colonies/COL_ALPHA/eligible-pafs?search=Birsa'
    )
    const res = await getEligiblePafsRoute(req as any, {
      params: Promise.resolve({ colonyCode: 'COL_ALPHA' }),
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json).toHaveLength(1)
    expect(json[0]).toMatchObject({
      paf_id: 'PAF-PLOT-01',
      family_head_name: 'Birsa Munda',
      proj_cd: PROJ_CD,
      award_no: 'RNR/PRJ_ALPHA/0001',
      members_count: 5,
    })
  })

  it('GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs returns 404 when colony does not exist and 401 when unauthorized', async () => {
    const missingReq = new Request(
      'http://localhost/api/rnr-payrolls/colonies/COL_UNKNOWN/eligible-pafs'
    )
    const missingRes = await getEligiblePafsRoute(missingReq as any, {
      params: Promise.resolve({ colonyCode: 'COL_UNKNOWN' }),
    })
    expect(missingRes.status).toBe(404)

    mockAuthorizeApi.mockResolvedValueOnce({
      success: false,
      response: new Response(null, { status: 401 }),
    })
    const unauthReq = new Request(
      'http://localhost/api/rnr-payrolls/colonies/COL_ALPHA/eligible-pafs'
    )
    const unauthRes = await getEligiblePafsRoute(unauthReq as any, {
      params: Promise.resolve({ colonyCode: 'COL_ALPHA' }),
    })
    expect(unauthRes.status).toBe(401)
  })
})
