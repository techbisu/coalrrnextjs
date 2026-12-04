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
          const roleNames = where.role?.in ? where.role.in : [where.role?.name].filter(Boolean)
          const isUnitMatch = roleNames.some((r: string) =>
            [
              ROLE_NAMES.UNIT_SURVEYOR,
              'Colliery Manager',
              'Project Agent',
              ROLE_NAMES.COLLIERY_MANAGER,
              'Unit Office',
              'Unit Officer',
              'AdjacentCollierySurveyor',
              ROLE_NAMES.UNIT_SURVEYOR,
              'Colliery Surveyor',
            ].includes(r)
          )
          if (isUnitMatch) {
            return [{ model_id: '1' }, { model_id: '3' }, { model_id: '4' }] // holders on both mines
          }
          if (roleNames.some((r: string) => r === ROLE_NAMES.AREA_LAND_OFFICER || r === 'Area Land Officer')) return [{ model_id: '2' }]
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
import { TransitionRouter, roleTier, usersForDesk } from '@/core/workflow/services/TransitionRouter'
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
    expect(route.desks.map(d => d.role).sort()).toEqual([ROLE_NAMES.COLLIERY_MANAGER])
    for (const desk of route.desks) {
      expect(desk.scope).toEqual({ level: 'UNIT', areaCd: '4101', mineCd: '4103' })
      expect(desk.scopeMode).toBe('SAME_TIER')
      expect(desk.assignees.map(a => a.userId)).toEqual([1, 3])
      expect(desk.vacant).toBe(false)
    }
    expect(route.assignees.map(a => a.userId)).toEqual([1, 3])
    expect(route.suggestions.length).toBeGreaterThan(0)
    // actorUserId 1 excluded from forward suggestions
    expect(route.suggestions.map(s => s.userId)).toEqual([3])
    expect(route.warnings).toEqual([])
  })

  it("level-up forward: area desks scope to the entity's area", async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
      targetStateOrPhase: 'AREA_VETTING',
      actorUserId: 2,
    })
    expect(route.desks).toHaveLength(1)
    expect(route.desks[0].role).toBe(ROLE_NAMES.AREA_LAND_OFFICER)
    expect(route.desks[0].scopeMode).toBe('LEVEL_UP')
    expect(route.desks[0].scope).toEqual({ level: 'AREA', areaCd: '4101', mineCd: null })
    expect(route.desks[0].assignees.map(a => a.userId)).toEqual([2])
    expect(route.assignees.map(a => a.userId)).toEqual([2])
  })

  it('MULTI_TARGET: unit desks re-scope to each adjacent mine in cross_colliery_cds', async () => {
    const routes = await router.resolveMultiTargetRoute({
      entityId: 'p1',
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 1,
    })
    expect(routes).toHaveLength(1)
    expect(routes[0].scopeMode).toBe('MULTI_TARGET')
    expect(routes[0].desks.length).toBeGreaterThan(0)
    expect(routes[0].desks.every(d => d.scope.mineCd === 'M999')).toBe(true)
    expect(routes[0].desks.every(d => d.scope.areaCd === '4999')).toBe(true)
    expect(routes[0].assignees.map(a => a.userId)).toEqual([4])
    expect(new Set(routes[0].assignees.map(a => a.userId))).toEqual(new Set([4]))
  })

  it('vacant desk on an adjacent mine: zero assignees + warning, never strands', async () => {
    const routes = await router.resolveMultiTargetRoute({
      entityId: 'p2', // cross_colliery_cds = ['MEMPTY'] — mock has no holder there
      targetStateOrPhase: 'UNIT_SUBMITTED',
      actorUserId: 1,
    })
    expect(routes[0].desks.every(d => d.vacant)).toBe(true)
    expect(routes[0].desks.every(d => d.assignees.length === 0)).toBe(true)
    expect(routes[0].warnings.join(' ')).toMatch(/Vacant desk/)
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
    expect(route.desks[0].role).toBe(ROLE_NAMES.UNIT_SURVEYOR)
    expect(route.desks[0].scope).toEqual({ level: 'UNIT', areaCd: '4999', mineCd: 'M999' })
    expect(route.desks[0].assignees.map(a => a.userId)).toEqual([4])
    expect(route.assignees.map(a => a.userId)).toEqual([4])
  })

  it('return from CrossCollieryVerification to AreaVetting routes to AreaLandOfficer on originating proposal area_cd', async () => {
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

  it('BR-21: proposal missing area/mine fails loud, never silently unscoped', async () => {
    await expect(
      router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'pnull',
        targetStateOrPhase: 'UNIT_SUBMITTED',
        actorUserId: 1,
      }),
    ).rejects.toThrow(/lacks area_cd\/mine_cd/)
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

  it('usersForDesk logs structured error and rethrows when db.role.findMany throws', async () => {
    const { db } = await import('@/lib/db')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    ;(db as any).role = {
      findMany: vi.fn().mockRejectedValueOnce(new Error('Prisma timeout')),
    }
    try {
      await expect(
        usersForDesk(ROLE_NAMES.UNIT_SURVEYOR, { level: 'UNIT', areaCd: '4101', mineCd: '4103' }),
      ).rejects.toThrow('Prisma timeout')
      expect(errorSpy).toHaveBeenCalledWith(
        'TransitionRouter: usersForDesk tier role lookup failed',
        expect.objectContaining({ role: ROLE_NAMES.UNIT_SURVEYOR }),
      )
    } finally {
      delete (db as any).role
      errorSpy.mockRestore()
    }
  })
})
