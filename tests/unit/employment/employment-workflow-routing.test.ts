import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ROLE_NAMES, TIER_PERMISSION_CODES, WILDCARD_PERMISSION } from '@/core/config/rbac.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { employmentFlow } from '@/core/workflow/flows/employment.flow'
import { employmentPlugin } from '@/modules/employment/workflow'

const { mockGetCurrentUser, mockUserRolesById, mockUserScopesById, mockUsers } = vi.hoisted(() => ({
  mockGetCurrentUser: vi.fn(),
  mockUsers: [
    { user_id: 1, name: 'Super Admin', email: 'admin@coalrr.gov.in', is_active: true },
    { user_id: 101, name: 'Unit Surveyor M1', email: 'surveyor.m1@coalrr.gov.in', is_active: true },
    { user_id: 102, name: 'Colliery Manager M1', email: 'cm.m1@coalrr.gov.in', is_active: true },
    { user_id: 201, name: 'Area Land Officer A1', email: 'alo.a1@coalrr.gov.in', is_active: true },
    { user_id: 301, name: 'HQ Land Officer LRE', email: 'lre.hq@coalrr.gov.in', is_active: true },
    { user_id: 302, name: 'HQ GM LRE', email: 'gm.lre@coalrr.gov.in', is_active: true },
  ],
  mockUserRolesById: {
    1: ['SUPER_ADMINISTRATOR'],
    101: ['UNIT_SURVEYOR'],
    102: ['COLLIERY_MANAGER'],
    201: ['AREA_LAND_OFFICER'],
    301: ['LAND_OFFICER_LRE'],
    302: ['GM_LRE'],
  } as Record<number, string[]>,
  mockUserScopesById: {
    1: [],
    101: [{ area_cd: 'A1', mine_cd: 'M1' }],
    102: [{ area_cd: 'A1', mine_cd: 'M1' }],
    201: [{ area_cd: 'A1', mine_cd: null }],
    301: [],
    302: [],
  } as Record<number, Array<{ area_cd: string | null; mine_cd: string | null }>>,
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: mockGetCurrentUser,
}))

vi.mock('@/lib/db', () => {
  const rolePermissions: Record<string, string[]> = {
    UNIT_SURVEYOR: [TIER_PERMISSION_CODES.UNIT_OFFICE],
    COLLIERY_MANAGER: [TIER_PERMISSION_CODES.UNIT_OFFICE],
    AREA_LAND_OFFICER: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE],
    LAND_OFFICER_LRE: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE],
    GM_LRE: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE],
    SUPER_ADMINISTRATOR: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE],
  }

  return {
    db: {
      process: {
        findFirst: vi.fn(async () => ({
          id: 'proc-emp-1',
          flow_code: MODULE_CODES.EMPLOYMENT_APP,
          state: 'FORM_V_SUBMITTED',
        })),
      },
      application: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.application_id === 'emp-no-mine') {
            return { proj_cd: 'PROJ-NO-MINE', pool_id: null, appointment_data: null }
          }
          return {
            proj_cd: 'PROJ-A1',
            pool_id: null,
            appointment_data: { unit_cd: 'M1' },
          }
        }),
      },
      mine: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.mine_cd === 'M1' ? { area_cd: 'A1', mine_cd: 'M1' } : null
        ),
      },
      project_mine: {
        findMany: vi.fn(async ({ where }: any) =>
          where.proj_cd === 'PROJ-A1' ? [{ mine: { area_cd: 'A1', mine_cd: 'M1' }, is_primary: true }] : []
        ),
        findFirst: vi.fn(async () => null),
      },
      role: {
        findMany: vi.fn(async ({ where }: any) => {
          const perm = where.role_has_permission?.some?.permission?.name
          return Object.entries(rolePermissions)
            .filter(([, perms]) => perms.includes(perm))
            .map(([name]) => ({ name }))
        }),
        findFirst: vi.fn(async () => null),
      },
      user_org_scope: {
        findFirst: vi.fn(async () => null),
      },
      model_has_role: {
        findMany: vi.fn(async ({ where }: any) => {
          const wanted = (where.role?.name?.in ?? []).map((r: string) => r.toUpperCase())
          const out: Array<{ model_id: string; role: { name: string } }> = []
          for (const [uid, roles] of Object.entries(mockUserRolesById)) {
            for (const r of roles) {
              if (wanted.includes(r.toUpperCase())) {
                out.push({ model_id: uid, role: { name: r } })
              }
            }
          }
          return out
        }),
      },
      user: {
        findMany: vi.fn(async ({ where }: any) => {
          const ids: number[] = where.user_id?.in ?? []
          const scopeFilter = where.user_org_scopes?.some
          return mockUsers.filter((u) => {
            if (!ids.includes(u.user_id)) return false
            if (!scopeFilter) return true
            const scopes = mockUserScopesById[u.user_id] ?? []
            if (scopeFilter.mine_cd) return scopes.some((s) => s.mine_cd === scopeFilter.mine_cd)
            if (scopeFilter.area_cd) return scopes.some((s) => s.area_cd === scopeFilter.area_cd)
            return true
          })
        }),
        findUnique: vi.fn(async ({ where }: any) =>
          mockUsers.find((u) => u.user_id === where.user_id) ?? null
        ),
      },
      timeline_event: {
        findMany: vi.fn(async () => []),
      },
    },
  }
})

import { TransitionRouter } from '@/core/workflow/services/TransitionRouter'

describe('Employment workflow routing & spine transition fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('populates COLLIERY_MANAGER candidates on FORM_V_SUBMITTED -> ACCEPTED even when actor is SUPER_ADMINISTRATOR (wildcard) or AREA officer', async () => {
    const router = new TransitionRouter()

    // Case 1: Super Admin (WILDCARD_PERMISSION -> HQ tier)
    mockGetCurrentUser.mockResolvedValue({
      id: '1',
      roles: [ROLE_NAMES.SUPER_ADMINISTRATOR],
      permissions: [WILDCARD_PERMISSION],
      scope: { level: 'HQ', areaIds: [], unitsByArea: {} },
    })

    const adminRoute = await router.resolveRoute({
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'emp-1',
      targetStateOrPhase: 'ACCEPTED',
      actorUserId: 1,
      intent: 'forward',
    })

    expect(adminRoute.desks[0].role).toBe(ROLE_NAMES.COLLIERY_MANAGER)
    expect(adminRoute.desks[0].scope).toEqual({ level: 'UNIT', areaCd: 'A1', mineCd: 'M1' })
    // TIER_CLOSURE must not leak AREA/HQ officers into the UNIT desk
    expect(adminRoute.desks[0].assignees.some((a) => a.role === ROLE_NAMES.AREA_LAND_OFFICER)).toBe(false)
    expect(adminRoute.desks[0].assignees[0].role).toBe(ROLE_NAMES.COLLIERY_MANAGER)
    expect(adminRoute.assignees.some((a) => a.userId === 102)).toBe(true)

    // Case 2: AREA officer forwarding to ACCEPTED
    mockGetCurrentUser.mockResolvedValue({
      id: '201',
      roles: [ROLE_NAMES.AREA_LAND_OFFICER],
      permissions: [TIER_PERMISSION_CODES.AREA_OFFICE],
      scope: { level: 'AREA', areaIds: ['A1'], unitsByArea: {} },
    })

    const areaRoute = await router.resolveRoute({
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'emp-1',
      targetStateOrPhase: 'ACCEPTED',
      actorUserId: 201,
      intent: 'forward',
    })

    expect(areaRoute.assignees.some((a) => a.userId === 102 && a.role === ROLE_NAMES.COLLIERY_MANAGER)).toBe(true)
  }, 15000)

  it('populates candidates for all subsequent Part B2 Employment stages and falls back cleanly if project_mine is missing', async () => {
    const router = new TransitionRouter()
    mockGetCurrentUser.mockResolvedValue({
      id: '101',
      roles: [ROLE_NAMES.UNIT_SURVEYOR],
      permissions: [TIER_PERMISSION_CODES.UNIT_OFFICE],
      scope: { level: 'UNIT', areaIds: ['A1'], unitsByArea: { A1: ['M1'] } },
    })

    const stageAssertions: Array<{ targetState: string; expectedUserId: number; expectedRole: string }> = [
      { targetState: 'UNIT_VERIFICATION', expectedUserId: 101, expectedRole: ROLE_NAMES.UNIT_SURVEYOR },
      { targetState: 'PROPOSAL_DRAFTED', expectedUserId: 102, expectedRole: ROLE_NAMES.COLLIERY_MANAGER },
      { targetState: 'AREA_VERIFICATION', expectedUserId: 201, expectedRole: ROLE_NAMES.AREA_LAND_OFFICER },
      { targetState: 'HQ_SCREENING', expectedUserId: 301, expectedRole: ROLE_NAMES.LAND_OFFICER_LRE },
      { targetState: 'WEBSITE_PUBLICATION', expectedUserId: 302, expectedRole: ROLE_NAMES.GM_LRE },
      { targetState: 'APPOINTED', expectedUserId: 102, expectedRole: ROLE_NAMES.COLLIERY_MANAGER },
    ]

    for (const check of stageAssertions) {
      const route = await router.resolveRoute({
        entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entityId: 'emp-1',
        targetStateOrPhase: check.targetState,
        actorUserId: 999,
        intent: 'forward',
      })
      expect(
        route.assignees.some((a) => a.userId === check.expectedUserId && a.role === check.expectedRole),
        `Expected user ${check.expectedUserId} (${check.expectedRole}) for target state ${check.targetState}`
      ).toBe(true)
    }

    // Application with missing project_mine still resolves without throwing
    const fallbackRoute = await router.resolveRoute({
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'emp-no-mine',
      targetStateOrPhase: 'ACCEPTED',
      actorUserId: 101,
      intent: 'forward',
    })
    expect(fallbackRoute.assignees.some((a) => a.userId === 102 && a.role === ROLE_NAMES.COLLIERY_MANAGER)).toBe(true)
  }, 15000)

  it('routes EMPLOYMENT_APP Part B2 edges cleanly for both concrete actions and generic FORWARD, while preserving NO_EDGE on invalid targets', async () => {
    const passAll = vi.fn(async () => ({ passed: true }))
    const allFlowGuards = Array.from(
      new Set(employmentFlow.transitions.flatMap((t) => t.guards ?? []))
    )
    const testGuards = Object.fromEntries(
      allFlowGuards.flatMap((g) => [
        [g, passAll],
        [`${MODULE_CODES.EMPLOYMENT_APP}:${g}`, passAll],
      ])
    )

    let currentState = 'FORM_V_SUBMITTED'
    const procRecord = {
      id: 'proc-emp-spine-1',
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'emp-spine-1',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: currentState,
      claimed_by: null,
      pending_review: null,
      state_entered_at: new Date(),
      created_at: new Date(),
    }

    const prismaMock: any = {
      process: {
        findUnique: vi.fn(async () => ({ ...procRecord })),
        update: vi.fn(async ({ data }: any) => {
          procRecord.state = data.state
          currentState = data.state
          return { ...procRecord }
        }),
      },
      workflow_action: {
        create: vi.fn(async ({ data }: any) => ({ id: 'act-1', ...data })),
      },
      $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
    }

    const testFlow = { ...employmentFlow, hooks: {} }
    const engine = new WorkflowSpineEngine({
      prisma: prismaMock,
      flows: {
        [MODULE_CODES.EMPLOYMENT_APP]: testFlow,
      },
      guards: testGuards,
      eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
    })

    // 1. Generic FORWARD from FORM_V_SUBMITTED -> ACCEPTED resolves concrete ACCEPT edge
    const r1 = await engine.route({
      processId: procRecord.id,
      action: 'FORWARD',
      toState: 'ACCEPTED',
      actorId: 101,
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      justification: 'Form-V submitted and accepted via Approve & Forward dialog.',
    })
    expect(r1.isSuccess, r1.error ?? undefined).toBe(true)
    expect(currentState).toBe('ACCEPTED')

    // 2. Generic FORWARD from ACCEPTED -> UNIT_VERIFICATION resolves START_UNIT_VERIFICATION
    const r2 = await engine.route({
      processId: procRecord.id,
      action: 'FORWARD',
      toState: 'UNIT_VERIFICATION',
      actorId: 102,
      actorRoles: [ROLE_NAMES.COLLIERY_MANAGER],
      justification: 'Initiating unit verification after Colliery Manager acceptance.',
    })
    expect(r2.isSuccess, r2.error ?? undefined).toBe(true)
    expect(currentState).toBe('UNIT_VERIFICATION')

    // 3. Generic FORWARD to an invalid jump or REJECTED must still fail with NO_EDGE
    const invalidJump = await engine.route({
      processId: procRecord.id,
      action: 'FORWARD',
      toState: 'APPOINTED',
      actorId: 101,
      actorRoles: [ROLE_NAMES.SUPER_ADMINISTRATOR],
      justification: 'Attempting invalid direct skip to APPOINTED terminal state.',
    })
    expect(invalidJump.isFailure).toBe(true)
    expect(invalidJump.error).toContain('NO_EDGE')

    const rejectAsForward = await engine.route({
      processId: procRecord.id,
      action: 'FORWARD',
      toState: 'REJECTED',
      actorId: 102,
      actorRoles: [ROLE_NAMES.COLLIERY_MANAGER],
      justification: 'Attempting to reach REJECTED using FORWARD action.',
    })
    expect(rejectAsForward.isFailure).toBe(true)
    expect(rejectAsForward.error).toContain('NO_EDGE')
  }, 15000)

  it('requires screeningCommitteeCleared on HQ_SCREENING -> WEBSITE_PUBLICATION (not on PROPOSAL_DRAFTED -> AREA_VERIFICATION)', async () => {
    const draftToAreaEdge = employmentFlow.transitions.find(
      (t) => t.from === 'PROPOSAL_DRAFTED' && t.to === 'AREA_VERIFICATION' && t.action === 'FORWARD'
    )
    const hqToPublishEdge = employmentFlow.transitions.find(
      (t) => t.from === 'HQ_SCREENING' && t.to === 'WEBSITE_PUBLICATION' && t.action === 'PUBLISH_NOTICE'
    )

    expect(draftToAreaEdge?.guards).toEqual(['checklistComplete'])
    expect(hqToPublishEdge?.guards).toEqual([
      'checklistComplete',
      'screeningCommitteeCleared',
      'boardSanctionsCleared',
      'gazettePublished',
    ])

    let currentState = 'PROPOSAL_DRAFTED'
    const procRecord = {
      id: 'proc-emp-screen-1',
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'emp-screen-1',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: currentState,
      claimed_by: null,
      pending_review: null,
      state_entered_at: new Date(),
      created_at: new Date(),
    }

    const prismaMock: any = {
      process: {
        findUnique: vi.fn(async () => ({ ...procRecord })),
        update: vi.fn(async ({ data }: any) => {
          procRecord.state = data.state
          currentState = data.state
          return { ...procRecord }
        }),
      },
      workflow_action: {
        create: vi.fn(async ({ data }: any) => ({ id: 'act-1', ...data })),
      },
      $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
    }

    const pass = vi.fn(async () => ({ passed: true }))
    const failScreening = vi.fn(async () => ({
      passed: false,
      reason: 'Screening committee milestone pending',
    }))
    const allFlowGuards = Array.from(
      new Set(employmentFlow.transitions.flatMap((t) => t.guards ?? []))
    )
    const guardsMap = Object.fromEntries(
      allFlowGuards.map((g) => [g, g === 'screeningCommitteeCleared' ? failScreening : pass])
    )

    const engine = new WorkflowSpineEngine({
      prisma: prismaMock,
      flows: { [MODULE_CODES.EMPLOYMENT_APP]: employmentFlow },
      guards: guardsMap,
      eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
    })

    // 1. PROPOSAL_DRAFTED -> AREA_VERIFICATION succeeds even when screeningCommitteeCleared is not cleared
    const r1 = await engine.route({
      processId: procRecord.id,
      action: 'FORWARD',
      toState: 'AREA_VERIFICATION',
      actorId: 102,
      actorRoles: [ROLE_NAMES.COLLIERY_MANAGER],
      justification: 'Unit proposal drafted and verified for Area scrutiny.',
    })
    expect(r1.isSuccess, r1.error ?? undefined).toBe(true)
    expect(currentState).toBe('AREA_VERIFICATION')

    // 2. AREA_VERIFICATION -> HQ_SCREENING advances to HQ_SCREENING
    const r2 = await engine.route({
      processId: procRecord.id,
      action: 'FORWARD',
      toState: 'HQ_SCREENING',
      actorId: 201,
      actorRoles: [ROLE_NAMES.AREA_LAND_OFFICER],
      justification: 'Area scrutiny completed; forwarding to HQ Screening desk.',
    })
    expect(r2.isSuccess, r2.error ?? undefined).toBe(true)
    expect(currentState).toBe('HQ_SCREENING')

    // 3. HQ_SCREENING -> WEBSITE_PUBLICATION must be blocked when screeningCommitteeCleared fails
    const r3 = await engine.route({
      processId: procRecord.id,
      action: 'PUBLISH_NOTICE',
      toState: 'WEBSITE_PUBLICATION',
      actorId: 301,
      actorRoles: [ROLE_NAMES.LAND_OFFICER_LRE],
      justification: 'Attempting website publication before screening clearance.',
    })
    expect(r3.isFailure).toBe(true)
    expect(r3.error).toContain('GUARD_BLOCKED')
    expect(r3.error).toContain('screeningCommitteeCleared')
  }, 15000)

  it('resolveEntityScope on employmentPlugin resolves scope from nominee pool proposal and falls back cleanly', async () => {
    const missing = await employmentPlugin.resolveEntityScope?.('missing-app', {
      application: { findFirst: vi.fn(async () => null) },
    })
    expect(missing).toBeNull()

    const resolvedFromPool = await employmentPlugin.resolveEntityScope?.('app-1', {
      application: {
        findFirst: vi.fn(async () => ({
          application_id: 'app-1',
          proj_cd: 'PROJ-1',
          pool_id: 'pool-1',
          appointment_data: null,
          nominee_pool: {
            proj_cd: 'PROJ-1',
            nominee_pool_contribution: [
              { share_register: { proposal_id: 'prop-1', schedule_id: BigInt(10) } },
            ],
          },
        })),
      },
      acq_proposal: {
        findMany: vi.fn(async () => [
          { area_cd: 'AREA-07', mine_cd: 'MINE-03', cross_colliery_cds: ['MINE-04'] },
        ]),
      },
    })
    expect(resolvedFromPool).toEqual({
      area_cd: 'AREA-07',
      mine_cd: 'MINE-03',
      cross_colliery_cds: ['MINE-04'],
    })
  })
})
