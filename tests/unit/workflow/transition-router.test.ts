/**
 * Section 4.1 unit suite (M2 readiness mission, flexible forward/return).
 *
 * Pins the TransitionRouter contract against an in-memory projection of the
 * tables it reads: scope modes (same-tier unit / level-up area / adjacent-mine
 * MULTI_TARGET / RETURN), vacant desks (never strand), and BR-21 fail-loud
 * behaviour (missing scope facts / unresolvable target state).
 *
 * Only `@/lib/db` is mocked. The real WorkflowTransitionAuthority resolvers
 * run against the same mock db, so the machine/state resolution path is
 * exercised end to end (workflow_code → states → group mapping).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => {
  const users = [
    { user_id: 1, name: 'Unit Clerk 4103', email: 'landclerk@coalrr.gov.in' },
    { user_id: 2, name: 'Area LO 4101', email: 'area@coalrr.gov.in' },
    { user_id: 3, name: 'Unit Officer 4103', email: 'unitofficer@coalrr.gov.in' },
    { user_id: 4, name: 'Adjacent Clerk M999', email: 'adj.landclerk@coalrr.gov.in' },
  ]
  return {
    db: {
      acq_proposal: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.proposal_id === 'p1') {
            return { area_cd: '4101', mine_cd: '4103', cross_colliery_cds: ['M999'], workflow_code: 'LAND_SCHEDULE_CBA' }
          }
          if (where.proposal_id === 'p2') {
            return { area_cd: '4101', mine_cd: '4103', cross_colliery_cds: ['MEMPTY'], workflow_code: 'LAND_SCHEDULE_CBA' }
          }
          if (where.proposal_id === 'pnull') {
            return { area_cd: null, mine_cd: null, cross_colliery_cds: [], workflow_code: 'LAND_SCHEDULE_CBA' }
          }
          return null
        }),
      },
      process: {
        findFirst: vi.fn(async ({ where }: any) => {
          if (where.entity_id === 'p1') return { id: 'proc-1', flow_code: 'LAND_SCHEDULE_CBA', state: 'DRAFTING' }
          if (where.entity_id === 'pempty') return { id: 'proc-2', flow_code: 'LAND_SCHEDULE_CBA', state: 'DRAFTING' }
          if (where.entity_id === 'pnull') return { id: 'proc-3', flow_code: 'LAND_SCHEDULE_CBA', state: 'DRAFTING' }
          return null
        }),
      },
      workflow_states: {
        findFirst: vi.fn(async ({ where }: any) => ({ state_code: where.state_code })),
      },
      process_step_group: {
        findFirst: vi.fn(async () => null),
        findMany: vi.fn(async ({ where }: any) => {
          if (where.workflow_state_code === 'UNIT_SUBMITTED') return [{ group_code: 'CBA_UNIT_VERIFICATION' }]
          if (where.workflow_state_code === 'AREA_VETTING') return [{ group_code: 'CBA_AREA_VERIFICATION' }]
          return []
        }),
      },
      process_step_definition: {
        findMany: vi.fn(async ({ where }: any) => {
          const group = where.process_step_group?.group_code
          if (group === 'CBA_UNIT_VERIFICATION') {
            return [{ required_role: 'Colliery Manager' }, { required_role: 'Project Agent' }]
          }
          if (group === 'CBA_AREA_VERIFICATION') return [{ required_role: 'Area Land Officer' }]
          return []
        }),
      },
      mine: {
        findUnique: vi.fn(async ({ where }: any) => ({ mine_cd: where.mine_cd, area_cd: '4999' })),
      },
      model_has_role: {
        findMany: vi.fn(async ({ where }: any) => {
          const roleNames: string[] = Array.isArray(where.role?.name?.in)
            ? where.role.name.in
            : Array.isArray(where.role?.in)
              ? where.role.in
              : typeof where.role?.name === 'string'
                ? [where.role.name]
                : []
          const isUnitMatch = roleNames.some((r: string) =>
            [
              ROLE_NAMES.UNIT_SURVEYOR,
              'Colliery Manager',
              'Project Agent',
              ROLE_NAMES.COLLIERY_MANAGER,
              'Unit Office',
              'Unit Officer',
              'AdjacentCollierySurveyor',
              'Colliery Surveyor',
            ].includes(r)
          )
          if (isUnitMatch) {
            return [
              { model_id: '1', role: { name: ROLE_NAMES.COLLIERY_MANAGER } },
              { model_id: '3', role: { name: ROLE_NAMES.UNIT_SURVEYOR } },
              { model_id: '4', role: { name: ROLE_NAMES.UNIT_SURVEYOR } },
            ] // holders on both mines
          }
          if (roleNames.some((r: string) => r === ROLE_NAMES.AREA_LAND_OFFICER || r === 'Area Land Officer')) {
            return [{ model_id: '2', role: { name: ROLE_NAMES.AREA_LAND_OFFICER } }]
          }
          return []
        }),
      },
      user: {
        findMany: vi.fn(async ({ where }: any) => {
          const ids: number[] = where.user_id?.in ?? []
          const scope = where.user_org_scopes?.some ?? null
          return users.filter(u => {
            if (!ids.includes(u.user_id)) return false
            if (!scope) return true // HQ: unscoped
            if (scope.mine_cd === '4103') return u.user_id === 1 || u.user_id === 3
            if (scope.mine_cd === 'M999') return u.user_id === 4
            if (scope.area_cd === '4101') return u.user_id === 2
            return false
          })
        }),
        findUnique: vi.fn(async ({ where }: any) => users.find(u => u.user_id === where.user_id) ?? null),
      },
      timeline_event: { findMany: vi.fn(async () => []) },
      process_instance: { findFirst: vi.fn(async () => ({ id: 'inst-1' })) },
      $queryRawUnsafe: vi.fn(async (_sql: string, role: string) => {
        if (role === ROLE_NAMES.AREA_LAND_OFFICER || role === 'Area Land Officer') return [{ tier: 'tier.area_office' }]
        return [{ tier: 'tier.unit_office' }]
      }),
    },
  }
})

import { ROLE_NAMES } from '@/core/config/rbac.config';
import { TransitionRouter, roleTier } from '@/core/workflow/services/TransitionRouter'
const clearWorkflowAuthorityCaches = () => { }

describe('TransitionRouter (Section 4.1)', { timeout: 20000 }, () => {
  let router: TransitionRouter

  beforeEach(() => {
    vi.clearAllMocks()
    clearWorkflowAuthorityCaches()
    router = new TransitionRouter()
  })

  it("same-tier forward: unit desks scope to the entity's own mine", async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 1,
    })
    expect(route.machineCode).toBe('LAND_SCHEDULE_CBA')
    expect(route.targetGroups).toEqual(['UNIT_SUBMITTED'])
    const unitDesk = route.desks.find(d => d.scope.level === 'UNIT')!
    expect(unitDesk).toBeDefined()
    expect(unitDesk.role).toBe(ROLE_NAMES.COLLIERY_MANAGER)
    expect(unitDesk.scope).toEqual({ level: 'UNIT', areaCd: '4101', mineCd: '4103' })
    expect(unitDesk.scopeMode).toBe('SAME_TIER')
    expect(unitDesk.assignees.map(a => a.userId)).toEqual([1, 3])
    expect(unitDesk.vacant).toBe(false)
    expect(route.assignees.map(a => a.userId)).toEqual(expect.arrayContaining([1, 3]))
    expect(route.suggestions.length).toBeGreaterThan(0)
    // actorUserId 1 excluded from forward suggestions
    expect(route.suggestions.map(s => s.userId)).not.toContain(1)
    expect(route.warnings).toEqual([])
  })

  it("level-up forward: area desks scope to the entity's area", async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
      targetStateOrPhase: 'AREA_VETTING',
      actorUserId: 2,
    })
    const areaDesk = route.desks.find(d => d.scope.level === 'AREA')!
    expect(areaDesk).toBeDefined()
    expect(areaDesk.role).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
    expect(areaDesk.scope).toEqual({ level: 'AREA', areaCd: '4101', mineCd: null })
    expect(areaDesk.assignees.map(a => a.userId)).toEqual([2])
    expect(route.assignees.map(a => a.userId)).toEqual(expect.arrayContaining([2]))
  })

  it('MULTI_TARGET: unit desks re-scope to each adjacent mine in cross_colliery_cds', async () => {
    const routes = await router.resolveMultiTargetRoute({
      entityId: 'p1',
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 1,
    })
    expect(routes).toHaveLength(1)
    expect(routes[0].scopeMode).toBe('MULTI_TARGET')
    const unitDesks = routes[0].desks.filter(d => d.scope.level === 'UNIT')
    expect(unitDesks.length).toBeGreaterThan(0)
    expect(unitDesks.every(d => d.scope.mineCd === 'M999')).toBe(true)
    expect(unitDesks.every(d => d.scope.areaCd === '4999')).toBe(true)
    expect(routes[0].assignees.map(a => a.userId)).toContain(4)
  })

  it('vacant desk on an adjacent mine: zero assignees + warning when no role holders exist, never strands', async () => {
    const { db } = await import('@/lib/db')
    const mockFn = db.model_has_role.findMany as any
    const prevImpl = mockFn.getMockImplementation()
    mockFn.mockResolvedValue([])
    try {
      const routes = await router.resolveMultiTargetRoute({
        entityId: 'p2', // cross_colliery_cds = ['MEMPTY']
        targetStateOrPhase: 'UNIT_SUBMITTED',
        actorUserId: 1,
      })
      const unitDesks = routes[0].desks.filter(d => d.scope.level === 'UNIT')
      expect(unitDesks.length).toBeGreaterThan(0)
      expect(unitDesks.every(d => d.vacant)).toBe(true)
      expect(unitDesks.every(d => d.assignees.length === 0)).toBe(true)
      expect(routes[0].warnings.join(' ')).toMatch(/Vacant desk/)
    } finally {
      mockFn.mockImplementation(prevImpl)
    }
  })

  it('RETURN: last forward-INTO actor is pinned as the top suggestion', async () => {
    const { db } = await import('@/lib/db')
      ; (db.timeline_event.findMany as any).mockResolvedValueOnce([
        { to_phase: 'AREA_VETTING', actor_user_id: 2, actor_role: ROLE_NAMES.AREA_LAND_OFFICER },
      ])
    const route = await router.resolveReturnRoute({
      entityId: 'p1',
      targetStateOrPhase: 'AREA_VETTING',
      actorUserId: 3,
    })
    expect(route.scopeMode).toBe('RETURN')
    expect(route.suggestions[0]).toEqual({ userId: 2, name: 'Area LO 4101', role: ROLE_NAMES.AREA_LAND_OFFICER })
    // Full computed desk set stays intact — the pin is display parity only.
    expect(route.desks).toHaveLength(1)
    expect(route.desks[0].role).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
  })

  it('dispatch from AreaVetting to CrossCollieryVerification resolves as MULTI_TARGET to adjacent colliery surveyor(s)', async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
      targetStateOrPhase: 'CROSS_COLLIERY_VERIFICATION',
      actorUserId: 2, // Area Land Officer
    })
    expect(route.targetState).toBe('CROSS_COLLIERY_VERIFICATION')
    expect(route.scopeMode).toBe('MULTI_TARGET')
    const adjUnitDesk = route.desks.find(d => d.scope.level === 'UNIT' && d.scope.mineCd === 'M999')!
    expect(adjUnitDesk).toBeDefined()
    expect(adjUnitDesk.role).toBe(ROLE_NAMES.UNIT_SURVEYOR)
    expect(adjUnitDesk.scope).toEqual({ level: 'UNIT', areaCd: '4999', mineCd: 'M999' })
    expect(adjUnitDesk.assignees.map(a => a.userId)).toEqual([4])
    expect(route.assignees.map(a => a.userId)).toContain(4)
  })

  it('return from CrossCollieryVerification to AreaVetting routes to AreaLandOfficer on originating proposal area_cd', async () => {
    const { db } = await import('@/lib/db')
    ;(db.timeline_event.findMany as any).mockResolvedValueOnce([
      { to_phase: 'AREA_VETTING', actor_user_id: 2, actor_role: ROLE_NAMES.AREA_LAND_OFFICER },
    ])
    const route = await router.resolveReturnRoute({
      entityId: 'p1',
      targetStateOrPhase: 'AREA_VETTING',
      actorUserId: 4, // Adjacent Colliery Surveyor
    })
    expect(route.targetState).toBe('AREA_VETTING')
    expect(route.scopeMode).toBe('RETURN')
    expect(route.desks).toHaveLength(1)
    expect(route.desks[0].role).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
    expect(route.desks[0].scope).toEqual({ level: 'AREA', areaCd: '4101', mineCd: null })
    expect(route.desks[0].assignees.map(a => a.userId)).toEqual([2])
  })

  it('BR-21: proposal missing area/mine keeps null org scope on desks and never fabricates mineCd/areaCd', async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'pnull',
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 1,
    })
    expect(route.desks.every(d => d.scope.areaCd === null && d.scope.mineCd === null)).toBe(true)
  })

  it('BR-21: target state unresolvable on the machine fails loud', async () => {
    await expect(
      router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'p1',
        targetStateOrPhase: 'NotARealState',
        actorUserId: 1,
      }),
    ).rejects.toThrow(/no workflow state/)
  })

  it('BR-21: unknown proposal id fails loud (authority resolver gate)', async () => {
    // resolveWorkflowCodeForInstance throws first on the missing row (seed
    // invariant); the router's own loadEntityScope throw is the DB-defect
    // variant covered by the missing-scope test above. Either way: loud.
    await expect(
      router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'missing',
        targetStateOrPhase: 'UNIT_SUBMITTED',
        actorUserId: 1,
      }),
    ).rejects.toThrow(/Workflow code unresolved|not found/)
  })

  it('roleTier returns null when db.role is absent and logs + rethrows on genuine DB error', async () => {
    expect(await roleTier('UnmappedCustomRole')).toBeNull()

    const { db } = await import('@/lib/db')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    ;(db as any).role = {
      findFirst: vi.fn().mockRejectedValueOnce(new Error('DB connection lost')),
    }
    try {
      await expect(roleTier('UnmappedCustomRole')).rejects.toThrow('DB connection lost')
      expect(errorSpy).toHaveBeenCalledWith(
        'TransitionRouter: roleTier lookup failed',
        expect.objectContaining({ role: 'UnmappedCustomRole' }),
      )
    } finally {
      delete (db as any).role
      errorSpy.mockRestore()
    }
  })

  it('resolveDeskForRole rethrows when db.role.findMany throws during tier role lookup', async () => {
    const { db } = await import('@/lib/db')
    ;(db as any).role = {
      findMany: vi.fn().mockRejectedValueOnce(new Error('Prisma timeout')),
    }
    try {
      await expect(
        router.resolveDeskForRole({ role: ROLE_NAMES.UNIT_SURVEYOR, entityId: 'p1' }),
      ).rejects.toThrow('Prisma timeout')
    } finally {
      delete (db as any).role
    }
  })
})
