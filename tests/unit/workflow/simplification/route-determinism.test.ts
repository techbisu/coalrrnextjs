import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => {
  const users = [
    { user_id: 1, name: 'Unit Clerk 4103', email: 'landclerk@coalrr.gov.in' },
    { user_id: 2, name: 'Area LO 4101', email: 'area@coalrr.gov.in' },
    { user_id: 3, name: 'HQ Officer', email: 'hq@coalrr.gov.in' },
    { user_id: 4, name: 'Adjacent Clerk M999', email: 'adj.landclerk@coalrr.gov.in' },
  ]
  return {
    db: {
      acq_proposal: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.proposal_id === 'prop-det-1') {
            return { area_cd: '4101', mine_cd: '4103', cross_colliery_cds: ['M999'], workflow_code: 'LAND_SCHEDULE_CBA' }
          }
          return null
        }),
      },
      workflow_states: {
        findFirst: vi.fn(async ({ where }: any) => ({ state_code: where.state_code })),
      },
      process_step_group: {
        findFirst: vi.fn(async () => null),
        findMany: vi.fn(async ({ where }: any) => {
          if (where.workflow_state_code === 'UnitSubmitted') return [{ group_code: 'CBA_UNIT_VERIFICATION' }]
          if (where.workflow_state_code === 'AreaVetting') return [{ group_code: 'CBA_AREA_VERIFICATION' }]
          if (where.workflow_state_code === 'HqVetting') return [{ group_code: 'CBA_HQ_VERIFICATION' }]
          return []
        }),
      },
      process_step_definition: {
        findMany: vi.fn(async ({ where }: any) => {
          const group = where.process_step_group?.group_code
          if (group === 'CBA_UNIT_VERIFICATION') return [{ required_role: 'Colliery Manager' }]
          if (group === 'CBA_AREA_VERIFICATION') return [{ required_role: 'Area Land Officer' }]
          if (group === 'CBA_HQ_VERIFICATION') return [{ required_role: 'General Manager' }]
          return []
        }),
      },
      mine: {
        findUnique: vi.fn(async ({ where }: any) => ({ mine_cd: where.mine_cd, area_cd: '4101' })),
      },
      model_has_role: {
        findMany: vi.fn(async ({ where }: any) => {
          const role = where.role?.name
          if (role === 'Colliery Manager') return [{ model_id: '1' }, { model_id: '4' }]
          if (role === 'Area Land Officer') return [{ model_id: '2' }]
          if (role === 'General Manager') return [{ model_id: '3' }]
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
            if (scope.mine_cd === '4103') return u.user_id === 1
            if (scope.mine_cd === 'M999') return u.user_id === 4
            if (scope.area_cd === '4101') return u.user_id === 2
            return false
          })
        }),
      },
      timeline_event: { findMany: vi.fn(async () => []) },
      process_instance: { findFirst: vi.fn(async () => ({ id: 'inst-det-1' })) },
      $queryRawUnsafe: vi.fn(async (_sql: string, role: string) => {
        if (role === 'General Manager') return [{ tier: 'tier.hq_office' }]
        if (role === 'Area Land Officer') return [{ tier: 'tier.area_office' }]
        return [{ tier: 'tier.unit_office' }]
      }),
    },
  }
})

import { TransitionRouter } from '@/core/workflow/services/TransitionRouter'
import { clearWorkflowAuthorityCaches } from '@/core/workflow/services/WorkflowTransitionAuthority'

/**
 * CI Guard Test 5: Route Determinism Invariant (Phase 8)
 *
 * Invariant:
 * Assignees for any hop are deterministically computed as:
 *   assignees = computed desk (role) ∧ entity scope (tier / area / mine).
 * Never ad-hoc, never hardcoded, never stranding proposals.
 */
describe('CI Guard: Route Determinism (assignees = computed desk ∧ scope per hop)', () => {
  let router: TransitionRouter

  beforeEach(() => {
    vi.clearAllMocks()
    clearWorkflowAuthorityCaches()
    router = new TransitionRouter()
  })

  it('determines UnitSubmitted assignees strictly intersecting role AND unit mine scope', async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'prop-det-1',
      targetStateOrPhase: 'UnitSubmitted',
      actorUserId: 1,
    })

    expect(route.desks).toHaveLength(1)
    const desk = route.desks[0]
    expect(desk.role).toBe('Colliery Manager')
    expect(desk.scope).toEqual({ level: 'UNIT', areaCd: '4101', mineCd: '4103' })
    expect(desk.assignees.map(a => a.userId)).toEqual([1])
    expect(desk.vacant).toBe(false)
  })

  it('determines AreaVetting assignees strictly intersecting role AND area scope', async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'prop-det-1',
      targetStateOrPhase: 'AreaVetting',
      actorUserId: 1,
    })

    expect(route.desks).toHaveLength(1)
    const desk = route.desks[0]
    expect(desk.role).toBe('Area Land Officer')
    expect(desk.scopeMode).toBe('LEVEL_UP')
    expect(desk.scope).toEqual({ level: 'AREA', areaCd: '4101', mineCd: null })
    expect(desk.assignees.map(a => a.userId)).toEqual([2])
    expect(desk.vacant).toBe(false)
  })

  it('determines HqVetting assignees strictly intersecting role without local unit/area constraints', async () => {
    const route = await router.resolveRoute({
      entityType: 'acq_land_schedule',
      entityId: 'prop-det-1',
      targetStateOrPhase: 'HqVetting',
      actorUserId: 2,
    })

    expect(route.desks).toHaveLength(1)
    const desk = route.desks[0]
    expect(desk.role).toBe('General Manager')
    expect(desk.scopeMode).toBe('LEVEL_UP')
    expect(desk.scope).toEqual({ level: 'HQ', areaCd: null, mineCd: null })
    expect(desk.assignees.map(a => a.userId)).toEqual([3])
    expect(desk.vacant).toBe(false)
  })
})
