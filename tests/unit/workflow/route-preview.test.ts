import { NextRequest } from 'next/server'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { GET } from '@/app/api/workflow/route-preview/[moduleCode]/[entityType]/[entityId]/route'
import { db } from '@/lib/db'

const { mockResolveRoute, mockResolveReturnRoute } = vi.hoisted(() => ({
  mockResolveRoute: vi.fn(),
  mockResolveReturnRoute: vi.fn(),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(async () => ({
    success: true,
    user: { id: 12, name: 'Area Land Officer', roles: ['AreaLandOfficer'], permissions: ['proposal.view'] },
  })),
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    acqProposalRepository: {
      getProposalById: vi.fn(async (id: string) =>
        id === 'p1' ? { proposal_id: 'p1', area_cd: '4101', mine_cd: '4103' } : null
      ),
    },
    userOrgScopeRepositoryExport: {
      getScopeHistory: vi.fn(async () => [{ area_cd: '4101', mine_cd: null, scope_level: 'AREA' }]),
    },
  }
})

vi.mock('@/core/authorization/services/UserScopeService', () => ({
  UserScopeService: {
    buildEffectiveScope: vi.fn(() => ({
      level: 'AREA',
      areaIds: ['4101'],
      unitsByArea: {},
    })),
  },
}))

vi.mock('@/core/workflow/services/TransitionRouter', () => ({
  TransitionRouter: vi.fn().mockImplementation(() => ({
    resolveRoute: mockResolveRoute,
    resolveReturnRoute: mockResolveReturnRoute,
  })),
}))

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(async () => ({
        id: 'proc-1',
        entity_type: 'acq_land_schedule',
        entity_id: 'p1',
        flow_code: 'LAND_SCHEDULE_CBA',
        state: 'AREA_VETTING',
      })),
    },
  },
}))

function makeRequest(query: string) {
  return {
    nextUrl: new URL(`http://localhost/api/workflow/route-preview/LAND_SCHEDULE/acq_land_schedule/p1${query}`),
  } as unknown as NextRequest
}

const sampleReturnRoute = {
  machineCode: 'LAND_SCHEDULE_CBA',
  targetState: 'UNIT_SUBMITTED',
  targetGroups: ['CBA_UNIT_VERIFICATION'],
  scopeMode: 'UNIT',
  desks: [
    {
      role: 'UnitOffice',
      scope: { level: 'UNIT', areaCd: '4101', mineCd: '4103' },
      scopeMode: 'UNIT',
      assignees: [{ userId: 7, name: 'Unit Desk', email: 'unit@coalrr.gov.in' }],
      vacant: false,
    },
  ],
  assignees: [{ userId: 7, name: 'Unit Desk', email: 'unit@coalrr.gov.in', role: 'UnitOffice' }],
  suggestions: [{ userId: 7, name: 'Unit Desk', role: 'UnitOffice' }],
  warnings: [],
  isAuto: false,
}

describe('GET /api/workflow/route-preview — return intent & explicit target support', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockResolveReturnRoute.mockResolvedValue(sampleReturnRoute)
    mockResolveRoute.mockResolvedValue({
      ...sampleReturnRoute,
      targetState: 'HQ_VETTING',
      scopeMode: 'HQ',
    })
  })

  it('calls resolveReturnRoute when intent=return even if transition names an explicit target state', async () => {
    const res = await GET(makeRequest('?transition=UNIT_SUBMITTED&intent=return'), {
      params: Promise.resolve({
        moduleCode: 'LAND_SCHEDULE',
        entityType: 'acq_land_schedule',
        entityId: 'p1',
      }),
    })

    expect(res.status).toBe(200)
    expect(mockResolveReturnRoute).toHaveBeenCalledWith({
      entityId: 'p1',
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 12,
      entityType: 'acq_land_schedule',
    })
    expect(mockResolveRoute).not.toHaveBeenCalled()

    const body = await res.json()
    expect(body.success).toBe(true)
    expect(body.route.desks).toEqual(sampleReturnRoute.desks)
    expect(body.route.desks[0].vacant).toBe(false)
    expect(body.route.desks[0].scope).toEqual({ level: 'UNIT', areaCd: '4101', mineCd: '4103' })
    expect(body.route.suggestions).toEqual([{ userId: 7, name: 'Unit Desk', role: 'UnitOffice' }])
  })

  it('resolves symbolic transition=return_to_previous via FLOWS[proc.flow_code] and calls resolveReturnRoute', async () => {
    const res = await GET(makeRequest('?transition=return_to_previous'), {
      params: Promise.resolve({
        moduleCode: 'LAND_SCHEDULE',
        entityType: 'acq_land_schedule',
        entityId: 'p1',
      }),
    })

    expect(res.status).toBe(200)
    expect(mockResolveReturnRoute).toHaveBeenCalledWith({
      entityId: 'p1',
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 12,
      entityType: 'acq_land_schedule',
    })
    expect(db.process.findFirst).toHaveBeenCalled()
  })

  it('resolves symbolic transition=forward to primary forward state (HQ_VETTING from AREA_VETTING)', async () => {
    const res = await GET(makeRequest('?transition=forward&intent=forward'), {
      params: Promise.resolve({
        moduleCode: 'LAND_SCHEDULE',
        entityType: 'acq_land_schedule',
        entityId: 'p1',
      }),
    })

    expect(res.status).toBe(200)
    expect(mockResolveRoute).toHaveBeenCalledWith({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
      targetStateOrPhase: 'HQ_VETTING',
      actorUserId: 12,
      intent: 'forward',
    })
  })

  it('resolves EMPLOYMENT_APPLICATION transition=forward from application workflow_state fallback and allows privileged wildcard scope', async () => {
    const { authorizeApi } = await import('@/core/authorization/middleware/authorize')
    const { UserScopeService } = await import('@/core/authorization/services/UserScopeService')
    vi.mocked(authorizeApi).mockResolvedValueOnce({
      success: true,
      user: { id: '1', name: 'Super Admin', roles: ['SUPER_ADMINISTRATOR'], permissions: ['*'] },
    } as any)
    vi.mocked(UserScopeService.buildEffectiveScope).mockReturnValueOnce({
      level: 'UNIT',
      areaIds: [],
      unitsByArea: {},
    } as any)
    vi.mocked(db.process.findFirst).mockResolvedValueOnce(null)
    ;(db as any).application = {
      findUnique: vi.fn(async () => ({
        proj_cd: 'PROJ-1',
        pool_id: null,
        appointment_data: { unit_cd: '4999-M1' },
        state: 'FORM_V_SUBMITTED',
      })),
    }
    ;(db as any).mine = {
      findUnique: vi.fn(async () => ({ area_cd: '4999', mine_cd: '4999-M1' })),
    }

    const res = await GET(
      {
        nextUrl: new URL(
          'http://localhost/api/workflow/route-preview/EMPLOYMENT_APP/employment_application/app-1?transition=forward'
        ),
      } as unknown as NextRequest,
      {
        params: Promise.resolve({
          moduleCode: 'EMPLOYMENT_APP',
          entityType: 'employment_application',
          entityId: 'app-1',
        }),
      }
    )

    expect(res.status).toBe(200)
    expect(mockResolveRoute).toHaveBeenCalledWith({
      entityType: 'employment_application',
      entityId: 'app-1',
      targetStateOrPhase: 'ACCEPTED',
      actorUserId: 1,
      intent: 'forward',
    })
  })
})
