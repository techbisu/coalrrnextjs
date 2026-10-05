/**
 * Section 4.3 integration suite (M2 readiness mission, flexible forward/return).
 *
 * Drives the REAL /api/workflow/transition POST handler over an in-memory db:
 *   - deprecated free-form target_user_id is rejected outside override mode;
 *   - mode=suggest requires assignees WITHIN the router-computed set (400 on
 *     any pick outside it, naming the user);
 *   - mode=override requires the 'proposal.reassign' permission (403 on miss,
 *     reason mandatory, never silent);
 *   - assignment ≠ authority (CR1/BR-23): the router-computed assignee holds
 *     the task but WITHOUT the transition's required_permission the forward
 *     is a hard 403 — assignment and role proximity never substitute.
 *
 * Real code under test: zod schema, authorizeModuleApi mock passthrough, the
 * role gate, TransitionRouter, WorkflowTransitionAuthority, hasPermission/
 * isPrivileged guards. Only infra edges are mocked (db, EventBus, DI
 * container, timeline service).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/db', () => {
  const makeDb = () => ({
    acq_proposal: {
      findUnique: vi.fn(async ({ where, select }: any) => {
        if (where.proposal_id === 'p1') {
          const row = { proposal_id: 'p1', area_cd: '4101', mine_cd: '4103', cross_colliery_cds: [], acq_mode_id: 1, workflow_code: 'LAND_SCHEDULE_CBA' }
          return select ? Object.fromEntries(Object.keys(select).map(k => [k, (row as any)[k]])) : row
        }
        return null
      }),
    },
    workflow_states: {
      findFirst: vi.fn(async ({ where }: any) => ({ state_code: where.state_code })),
    },
    process_step_group: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async ({ where }: any) =>
        where.workflow_state_code === 'UnitSubmitted' ? [{ group_code: 'CBA_UNIT_VERIFICATION' }] : [],
      ),
    },
    process_step_definition: {
      findMany: vi.fn(async () => [{ required_role: 'Colliery Manager' }]),
    },
    mine: { findUnique: vi.fn(async () => null) },
    // Two-step usersForDesk contract (real-Prisma aligned): role holders from
    // the polymorphic model_has_role, then scope-filtered user rows.
    model_has_role: {
      findMany: vi.fn(async ({ where }: any) =>
        where.role?.name === 'Colliery Manager' ? [{ model_id: '7' }] : [],
      ),
    },
    user: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: number[] = where.user_id?.in ?? []
        if (!ids.includes(7)) return []
        return [{ user_id: 7, name: 'Colliery Manager 4103', email: 'manager@coalrr.gov.in' }]
      }),
    },
    timeline_event: { findMany: vi.fn(async () => []) },
    process_instance: {
      findFirst: vi.fn(async () => ({ id: 'inst-1', current_phase: 'Drafting', status: 'ACTIVE' })),
    },
    workflow_task: {
      findMany: vi.fn(async () => [{ assigned_role: 'Land Clerk' }]),
      findFirst: vi.fn(async () => null),
    },
    workflow_transitions: {
      findFirst: vi.fn(async ({ where }: any) => ({
        transition_name: 'submit_for_verification',
        from_state: where.from_state,
        to_state: where.to_state,
        required_permission: currentRequiredPermission,
      })),
    },
    $queryRawUnsafe: vi.fn(async () => [{ tier: 'tier.unit_office' }]),
  })
  const db = makeDb()
  // Mutable per-test FSM permission for the CR1 gate (BR-26 clause 2).
  ;(db as any).__setRequiredPermission = (p: string | null) => { currentRequiredPermission = p }
  let currentRequiredPermission: string | null = 'proposal.submit'
  return { db }
})

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  // authorizeModuleApi(module, action) passthrough — permission enforcement
  // under test happens in the route's own CR1 gate (hasPermission on the FSM
  // required_permission), which runs for REAL in this suite.
  authorizeModuleApi: vi.fn(async (_m: string, _a: string) => ({
    success: true,
    user: { ...currentUser },
  })),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  container: {},
}))

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  LandAcqWorkflowService: vi.fn().mockImplementation(() => ({
    forwardToPhase: vi.fn(async () => ({ isSuccess: true, value: {} })),
    spawnAdHocTask: vi.fn(async () => ({ isSuccess: true, value: {} })),
  })),
}))

vi.mock('@/core/workflow/services/TimelineService', () => ({
  timelineService: { recordEvent: vi.fn().mockResolvedValue({ id: 'evt-1' }) },
}))

import { POST } from '@/app/api/workflow/transition/route'
import { db } from '@/lib/db'
import { clearWorkflowAuthorityCaches } from '@/core/workflow/services/WorkflowTransitionAuthority'
import { timelineService } from '@/core/workflow/services/TimelineService'
import { EventBus } from '@/core/notifications/EventBus'

const ORIGINAL_ENV = { ...process.env }

/** The authenticated actor under test (mutated per scenario). */
let currentUser: { id: number; name: string; roles: string[]; permissions: string[] } = {
  id: 100,
  name: 'Unit Clerk',
  roles: ['Land Clerk'],
  // proposal.submit = the FSM row's required_permission (CR1 gate); the 403
  // scenario strips permissions explicitly to prove assignment ≠ authority.
  permissions: ['proposal.transition', 'proposal.submit'],
}

function setActor(overrides: Partial<typeof currentUser>) {
  currentUser = { ...currentUser, ...overrides }
}

function postJson(body: unknown): NextRequest {
  return new NextRequest(new Request('http://localhost/api/workflow/transition', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  }))
}

const BASE = {
  moduleCode: 'LAND_SCHEDULE',
  entityType: 'acq_land_schedule',
  entityId: 'p1',
  transition: 'UnitSubmitted',
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env = { ...ORIGINAL_ENV }
  ;(process.env as any).NODE_ENV = 'development'
  clearWorkflowAuthorityCaches()
  setActor({ id: 100, name: 'Unit Clerk', roles: ['Land Clerk'], permissions: ['proposal.transition', 'proposal.submit'] })
  ;(db as any).__setRequiredPermission('proposal.submit')
})

afterEach(() => {
  process.env = ORIGINAL_ENV
  vi.resetModules()
})

describe('Section 4.3 transition modes', () => {
  it('deprecated target_user_id outside override mode is a named 400', async () => {
    const res = await POST(postJson({ ...BASE, target_user_id: '7' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('target_user_id')
  })

  it('mode=suggest with an empty assignee list is a 400 pointing at route-preview', async () => {
    const res = await POST(postJson({ ...BASE, mode: 'suggest', assignees: [] }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/assignees/)
  })

  it('mode=suggest within the computed set routes exactly the picked users', async () => {
    const res = await POST(postJson({ ...BASE, mode: 'suggest', assignees: [7] }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.mode).toBe('suggest')
    expect(body.routedAssignees).toEqual([7])
  })

  it('mode=suggest OUTSIDE the computed set is a 400 naming the user and override as the escape hatch', async () => {
    const res = await POST(postJson({ ...BASE, mode: 'suggest', assignees: [999] }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('999')
    expect(body.error).toMatch(/override/)
  })

  it('mode=override without proposal.reassign is a 403 (assignment never grants authority)', async () => {
    const res = await POST(postJson({
      ...BASE,
      mode: 'override',
      overrideTarget: { userId: 999, reason: 'Officer on leave, route to standing deputy' },
    }))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toMatch(/proposal\.reassign/)
  })

  it('mode=override with proposal.reassign routes and is ALWAYS timeline-logged with the reason', async () => {
    // Layered reality: the phase-role gate runs first (Land Clerk passes it);
    // the override gate then grants via 'proposal.reassign' specifically —
    // no wildcard in the permission list, so the reassign grant is what is
    // proven here. (Production reassign-holders = Super Admin, who also
    // carries '*' and clears the role gate via isPrivileged.)
    setActor({ id: 200, name: 'Super Admin', roles: ['Land Clerk', 'Super Administrator'], permissions: ['proposal.reassign', 'proposal.submit'] })
    const res = await POST(postJson({
      ...BASE,
      mode: 'override',
      overrideTarget: { userId: 999, reason: 'Officer on leave, route to standing deputy' },
    }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.mode).toBe('override')
    expect(body.routedAssignees).toEqual([999])
    expect(timelineService.recordEvent).toHaveBeenCalledTimes(1)
    const evt = (timelineService.recordEvent as any).mock.calls[0][0]
    expect(evt.eventType).toBe('ROUTE_OVERRIDE')
    expect(evt.targetUserId).toBe(999)
    expect(evt.message).toContain('Officer on leave, route to standing deputy')
    expect(evt.metadataJson.override_reason).toBe('Officer on leave, route to standing deputy')
  })

  it('mode=override with the wildcard permission passes; missing reason is a 400', async () => {
    setActor({ id: 201, permissions: ['*'] })
    const missingReason = await POST(postJson({ ...BASE, mode: 'override', overrideTarget: { userId: 999 } as any }))
    expect(missingReason.status).toBe(400)
    const okRes = await POST(postJson({
      ...BASE,
      mode: 'override',
      overrideTarget: { userId: 999, reason: 'cmd directive' },
    }))
    expect(okRes.status).toBe(200)
  })

  it('assignment ≠ authority (CR1): the computed assignee actor WITHOUT required_permission 403s', async () => {
    // Actor holds the phase role (Land Clerk) and is even IN the computed
    // recipient set — but holds no 'proposal.submit' permission.
    setActor({ permissions: [] })
    const res = await POST(postJson({ ...BASE, mode: 'auto' }))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toMatch(/proposal\.submit/)
    expect(body.error).toMatch(/Assignment does not grant authority/)
  })

  it('missing required_permission on the FSM row blocks the transition (BR-21, BR-26 cl.2)', async () => {
    ;(db as any).__setRequiredPermission(null)
    const res = await POST(postJson({ ...BASE, mode: 'auto' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/no required_permission/)
  })

  it('mode=auto routes the full computed set when the actor holds the permission', async () => {
    const res = await POST(postJson({ ...BASE, mode: 'auto' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.mode).toBe('auto')
    expect(body.routedAssignees).toEqual([7])
    expect(EventBus.publish).toHaveBeenCalled()
  })
})
