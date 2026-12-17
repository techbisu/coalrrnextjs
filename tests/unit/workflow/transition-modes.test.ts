import { NextRequest } from 'next/server'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { POST } from '@/app/api/workflow/transition/route'
import { db } from '@/lib/db'
const clearWorkflowAuthorityCaches = () => {}
import { timelineService } from '@/core/workflow/services/TimelineService'
import { EventBus } from '@/core/notifications/EventBus'

let currentUser = { id: 1, name: 'Unit Surveyor', email: 'surveyor@example.com', roles: ['Land Clerk'], permissions: ['proposal.submit'] }
let currentRequiredPermission: string | null = 'proposal.submit'

function setActor(user: typeof currentUser) {
  currentUser = user
}

function setRequiredPermission(p: string | null) {
  currentRequiredPermission = p
}

// Reset actor + required permission before EVERY test: later describes depend
// on the default actor even after earlier tests mutate it via setActor.
beforeEach(() => {
  setActor({ id: 1, name: 'Unit Surveyor', email: 'surveyor@example.com', roles: ['Land Clerk'], permissions: ['proposal.submit'] })
  setRequiredPermission('proposal.submit')
})

// Minimal in-memory db mock reused by every test in this suite.
function makeDb() {
  return {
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
      // Every resolved target state maps to exactly one seeded step group in
      // this suite (the route resolves BASE.transition to a target state,
      // then TransitionRouter looks up ALL groups for that state).
      findMany: vi.fn(async () => [{ group_code: 'CBA_UNIT_VERIFICATION' }]),
    },
    process_step_definition: {
      findMany: vi.fn(async () => [{ required_role: 'Colliery Manager' }]),
    },
    entity_flag: { findMany: vi.fn(async () => []) },
    mine: { findUnique: vi.fn(async () => null) },
    // Active instance drives the phase-role gate, intra-phase routing, and
    // macro fromState — current_phase doubles as the FSM state via the
    // workflow_states echo mock below.
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.entity_id === 'missing-entity') return null
        return {
          id: 'proc-1',
          entity_type: 'acq_land_schedule',
          entity_id: 'p1',
          flow_code: 'LAND_SCHEDULE_CBA',
          state: 'DRAFTING',
        }
      }),
    },
    $transaction: vi.fn(async (cb: any) => cb(makeDb())),
    process_instance: {
      findFirst: vi.fn(async () => ({
        id: 'pi-1',
        entity_type: 'acq_land_schedule',
        entity_id: 'p1',
        current_phase: 'DRAFTING',
        status: 'ACTIVE',
      })),
    },
    // Phase-role gate (route) — the default actor's 'Land Clerk' role passes.
    workflow_task: {
      findMany: vi.fn(async () => [{ assigned_role: 'Land Clerk' }]),
    },
    workflow_tasks: {
      findMany: vi.fn(async () => [{ assigned_role: 'Land Clerk' }]),
    },
    // TransitionRouter.usersForDesk: role holders → scoped user rows.
    model_has_role: {
      findMany: vi.fn(async () => [{ model_id: '7' }]),
    },
    user: {
      findMany: vi.fn(async () => [{ user_id: 7, name: 'Colliery Desk', email: 'desk@example.com' }]),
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
  }
}

vi.mock('@/lib/db', () => ({
  db: makeDb(),
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeModuleApi: vi.fn(async (_m: string, _a: string) => ({
    success: true,
    user: { ...currentUser },
  })),
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    container: {},
  }
})

const { mockLandAcqWorkflowService } = vi.hoisted(() => {
  const mockInstance = {
    forwardToPhase: vi.fn(async () => ({ isSuccess: true, value: {} })),
    spawnAdHocTask: vi.fn(async () => ({ isSuccess: true, value: {} })),
    initProposalWorkflow: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false }),
    onPlotAdded: vi.fn().mockResolvedValue(undefined),
    onCostCalcSubmitted: vi.fn().mockResolvedValue(undefined),
    onAdjacentMinesSelected: vi.fn().mockResolvedValue(undefined),
    onMilestoneRecorded: vi.fn().mockResolvedValue(undefined),
    onChecklistSatisfied: vi.fn().mockResolvedValue(undefined),
  }
  return { mockLandAcqWorkflowService: mockInstance }
})

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  LandAcqWorkflowService: vi.fn().mockImplementation(() => mockLandAcqWorkflowService),
  landAcqWorkflowService: mockLandAcqWorkflowService,
}))

const { mockWorkflowSpineEngine } = vi.hoisted(() => ({
  mockWorkflowSpineEngine: {
    route: vi.fn(async (params: any) => {
      if (params.processId === 'proc-1') {
        if (params.toState === 'invalid_target') {
          return { isSuccess: false, isFailure: true, error: 'TRANSITION_NOT_ALLOWED: Target state is not reachable' }
        }
        return {
          isSuccess: true,
          isFailure: false,
          value: {
            id: 'wa-1',
            processId: params.processId,
            fromState: 'DRAFTING',
            toState: params.toState,
            action: params.action,
            actorId: params.actorId,
            actorRoles: params.actorRoles,
            justification: params.justification,
            meta: params.meta,
          },
        }
      }
      return { isSuccess: false, isFailure: true, error: `PROCESS_NOT_FOUND: Process with id "${params.processId}" not found` }
    }),
  },
}))

vi.mock('@/infrastructure/di/modules/workflow.di', async () => {
  const actual = await import('@/infrastructure/di/modules/workflow.di')
  return {
    ...actual,
    workflowSpineEngine: mockWorkflowSpineEngine,
  }
})

// Base request body shared by every test in this suite.
const BASE = {
  moduleCode: 'LAND_SCHEDULE',
  entityType: 'acq_land_schedule',
  entityId: 'p1',
  transition: 'UNIT_SUBMITTED',
  comments: 'Action justification for test of sufficient length',
  mode: 'auto' as const,
}

function postJson(body: Record<string, any>) {
  return {
    json: vi.fn().mockResolvedValue(body),
    headers: { get: () => null },
  } as unknown as NextRequest
}

describe('Section 4.3 transition modes & authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearWorkflowAuthorityCaches()
  })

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

  it('mode=override without proposal.reassign is a 403 (assignment never grants authority)', async () => {
    setRequiredPermission('proposal.submit')
    setActor({ id: 200, name: 'Land Clerk', email: 'clerk@example.com', roles: ['Land Clerk'], permissions: [] })
    const res = await POST(postJson({ ...BASE, mode: 'override', overrideTarget: { userId: 7, reason: 'Reassigning to expert' } }))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toMatch(/proposal\.reassign/)
  })

  it('mode=override with proposal.reassign routes successfully and passes override target', async () => {
    setRequiredPermission('proposal.submit')
    setActor({ id: 200, name: 'Super Admin', email: 'admin@example.com', roles: ['Land Clerk', 'Super Administrator'], permissions: ['proposal.reassign', 'proposal.submit'] })
    const res = await POST(postJson({ ...BASE, mode: 'override', overrideTarget: { userId: 7, reason: 'Reassigning to expert' } }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.mode).toBe('override')
    expect(body.routedAssignees).toEqual([7])
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        processId: 'proc-1',
        action: 'FORWARD',
        meta: expect.objectContaining({
          mode: 'override',
          overrideTarget: { userId: 7, reason: 'Reassigning to expert' },
        }),
      })
    )
  })

  it('mode=auto routes when the actor holds the permission', async () => {
    const res = await POST(postJson({ ...BASE, mode: 'auto' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.mode).toBe('auto')
    expect(body.routedAssignees).toEqual([1])
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalled()
  })

  it('apex executive roles (director, cmd, board) are rejected from direct digital transitions', async () => {
    setActor({ id: 300, name: 'Director Tech', email: 'director@coalrr.gov.in', roles: ['director'], permissions: ['proposal.submit'] })
    const res = await POST(postJson({ ...BASE }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/Apex executive roles/)
  })

  it('returns 400 when active workflow process is not found for entity', async () => {
    const res = await POST(postJson({ ...BASE, entityId: 'missing-entity' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/No active workflow process found/)
  })

  it('returns 400 when workflowSpineEngine.route returns a failure result', async () => {
    const res = await POST(postJson({ ...BASE, transition: 'invalid_target' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/TRANSITION_NOT_ALLOWED/)
  })
})

describe('workflow/transition route — comments required on every forward/return', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearWorkflowAuthorityCaches()
  })

  it('rejects a forward/return body without comments at parse time', async () => {
    const res = await POST(postJson({ ...BASE, comments: undefined }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/justification comment is required/)
  })

  it('rejects a forward/return body with only whitespace comments at parse time', async () => {
    const res = await POST(postJson({ ...BASE, comments: '   ' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/justification comment is required/)
  })

  it('accepts a forward/return body with a non-empty comment', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded with sufficient justification text' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
  })

  it('delegates to workflowSpineEngine.route with correct parameters, actorPermissions, and justification', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded with justification text for testing' }))
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        processId: 'proc-1',
        toState: 'UNIT_SUBMITTED',
        actorId: 1,
        actorPermissions: ['proposal.submit'],
        justification: 'Forwarded with justification text for testing',
      })
    )
  })

  it('forwards the optional supportingFileId into workflowSpineEngine.route meta when present', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded with supporting file attachment', supportingFileId: 'file-123' }))
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({
          supportingFileId: 'file-123',
        }),
      })
    )
  })

  it('does not pass supportingFileId in meta when absent', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded without any file attachment' }))
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({
          supportingFileId: undefined,
        }),
      })
    )
  })

  it('rejects comments shorter than 20 characters with BR-29 error and does not pad', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Too short note' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('BR-29: Justification must be at least 20 characters')
    expect(mockWorkflowSpineEngine.route).not.toHaveBeenCalled()
  })

  it('passes trimmed 20+ character comments directly without silent padding', async () => {
    const res = await POST(postJson({ ...BASE, comments: '  Verified all 20 chars!  ' }))
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        justification: 'Verified all 20 chars!',
      })
    )
  })
})

describe('workflow/transition route — Wave 2 action resolution & strict actor auth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearWorkflowAuthorityCaches()
  })

  it('forwards explicit action=RETURN with explicit target state to workflowSpineEngine.route', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValueOnce({
      id: 'proc-1',
      entity_type: 'acq_land_schedule',
      entity_id: 'p1',
      flow_code: 'LAND_SCHEDULE_CBA',
      state: 'UNIT_SUBMITTED',
    } as any)

    const res = await POST(
      postJson({
        ...BASE,
        transition: 'DRAFTING',
        action: 'RETURN',
        comments: 'Returning proposal to drafting for plot correction',
      })
    )
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        processId: 'proc-1',
        action: 'RETURN',
        toState: 'DRAFTING',
        justification: 'Returning proposal to drafting for plot correction',
      })
    )
  })

  it('resolves symbolic transition=return_to_previous from FLOWS[proc.flow_code] and sets action=RETURN', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValueOnce({
      id: 'proc-1',
      entity_type: 'acq_land_schedule',
      entity_id: 'p1',
      flow_code: 'LAND_SCHEDULE_CBA',
      state: 'UNIT_SUBMITTED',
    } as any)

    const res = await POST(
      postJson({
        ...BASE,
        transition: 'return_to_previous',
        comments: 'Returning to previous state due to missing Form VII',
      })
    )
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        processId: 'proc-1',
        action: 'RETURN',
        toState: 'DRAFTING',
      })
    )
  })

  it('resolves symbolic transition=forward from FLOWS[proc.flow_code]', async () => {
    const res = await POST(
      postJson({
        ...BASE,
        transition: 'forward',
        comments: 'Submitting proposal from Drafting to Unit office',
      })
    )
    expect(res.status).toBe(200)
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        processId: 'proc-1',
        action: 'FORWARD',
        toState: 'UNIT_SUBMITTED',
      })
    )
  })

  it('returns 401 Unauthorized actor when auth.user.id is missing or invalid', async () => {
    setActor({ id: undefined as any, name: 'No Id', email: 'noid@example.com', roles: ['Land Clerk'], permissions: ['proposal.submit'] })
    const resMissing = await POST(postJson({ ...BASE }))
    expect(resMissing.status).toBe(401)
    const bodyMissing = await resMissing.json()
    expect(bodyMissing.error).toBe('Unauthorized actor')

    setActor({ id: 'not-a-number' as any, name: 'Bad Id', email: 'badid@example.com', roles: ['Land Clerk'], permissions: ['proposal.submit'] })
    const resNaN = await POST(postJson({ ...BASE }))
    expect(resNaN.status).toBe(401)
    const bodyNaN = await resNaN.json()
    expect(bodyNaN.error).toBe('Unauthorized actor')
  })

  it('uses actual numeric actor id in routedAssignees without || 1 fallback', async () => {
    setActor({ id: 42, name: 'Surveyor 42', email: 's42@example.com', roles: ['Land Clerk'], permissions: ['proposal.submit'] })
    const res = await POST(postJson({ ...BASE, mode: 'auto' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.routedAssignees).toEqual([42])
    expect(mockWorkflowSpineEngine.route).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 42,
      })
    )
  })
})
