import { NextRequest } from 'next/server'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { POST } from '@/app/api/workflow/transition/route'
import { db } from '@/lib/db'
import { clearWorkflowAuthorityCaches } from '@/core/workflow/services/WorkflowTransitionAuthority'
import { timelineService } from '@/core/workflow/services/TimelineService'
import { EventBus } from '@/core/notifications/EventBus'
import { workflowActionHistoryService } from '@/core/workflow/services/WorkflowActionHistoryService'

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
    process_instance: {
      findFirst: vi.fn(async () => ({
        id: 'pi-1',
        entity_type: 'acq_land_schedule',
        entity_id: 'p1',
        current_phase: 'Drafting',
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

vi.mock('@/modules/land-acquisition/services/LandAcqWorkflowService', () => ({
  LandAcqWorkflowService: vi.fn().mockImplementation(() => ({
    forwardToPhase: vi.fn(async () => ({ isSuccess: true, value: {} })),
    spawnAdHocTask: vi.fn(async () => ({ isSuccess: true, value: {} })),
  })),
}))

vi.mock('@/core/workflow/services/TimelineService', () => ({
  timelineService: { recordEvent: vi.fn().mockResolvedValue({ id: 'evt-1' }) },
}))

vi.mock('@/core/workflow/services/WorkflowActionHistoryService', () => ({
  workflowActionHistoryService: {
    recordAction: vi.fn().mockResolvedValue('wah-1'),
  },
}))

// Base request body shared by every test in this suite.
// `comments` is now required on every forward/return action (schema-level),
// so every test must include it or the route 400s at parse time before any logic.
const BASE = {
  moduleCode: 'LAND_SCHEDULE',
  entityType: 'acq_land_schedule',
  entityId: 'p1',
  transition: 'submit_for_verification',
  comments: 'Action justification for test',
  mode: 'auto' as const,
}

function postJson(body: Record<string, any>) {
  return {
    json: vi.fn().mockResolvedValue(body),
    headers: { get: () => null },
  } as unknown as NextRequest
}

describe('Section 4.3 transition modes', () => {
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
    // Computed set for the mocked step_group returns CBA_UNIT_VERIFICATION -> resolveRoute
    // yields the mocked assignees; with suggest + a userId inside the set, the route
    // should accept and echo routedAssignees back.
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
    setRequiredPermission('proposal.submit')
    setActor({ id: 200, name: 'Land Clerk', email: 'clerk@example.com', roles: ['Land Clerk'], permissions: [] })
    const res = await POST(postJson({ ...BASE, mode: 'override', overrideTarget: { userId: 7, reason: 'Reassigning to expert' } }))
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toMatch(/proposal\.reassign/)
  })

  it('mode=override with proposal.reassign routes and is ALWAYS timeline-logged with the reason', async () => {
    setRequiredPermission('proposal.submit')
    setActor({ id: 200, name: 'Super Admin', email: 'admin@example.com', roles: ['Land Clerk', 'Super Administrator'], permissions: ['proposal.reassign', 'proposal.submit'] })
    const res = await POST(postJson({ ...BASE, mode: 'override', overrideTarget: { userId: 7, reason: 'Reassigning to expert' } }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.mode).toBe('override')
    expect(body.routedAssignees).toEqual([7])
    expect(timelineService.recordEvent).toHaveBeenCalled()
  })

  it('missing required_permission on the FSM row blocks the transition (BR-21, BR-26 cl.2)', async () => {
    setRequiredPermission(null)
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
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded with justification' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
  })

  it('forwards the non-empty comment into workflow_action_history.recordAction', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded with justification' }))
    expect(res.status).toBe(200)
    expect(workflowActionHistoryService.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        moduleCode: 'LAND_SCHEDULE',
        entityId: 'p1',
        action: 'forward',
        fromState: 'Drafting',
        toState: 'submit_for_verification',
        userId: 1,
        userEmail: 'surveyor@example.com',
        comments: 'Forwarded with justification',
      }),
    )
  })

  it('forwards the optional supportingFileId into workflow_action_history.recordAction when present', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded with file', supportingFileId: 'file-123' }))
    expect(res.status).toBe(200)
    expect(workflowActionHistoryService.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        fileAttachmentId: 'file-123',
      }),
    )
  })

  it('does not pass fileAttachmentId when absent', async () => {
    const res = await POST(postJson({ ...BASE, comments: 'Forwarded without file' }))
    expect(res.status).toBe(200)
    expect(workflowActionHistoryService.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        fileAttachmentId: undefined,
      }),
    )
  })
})

describe('workflow/transition route — intra-phase forward/return persists via recordAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearWorkflowAuthorityCaches()
  })

  it('intra-phase forward persists an action via workflow_action_history.recordAction', async () => {
    const res = await POST(postJson({ ...BASE, transition: 'intra_phase_forward', target_role: 'Colliery Manager', comments: 'Intra-phase forward with comment' }))
    expect(res.status).toBe(200)
    expect(workflowActionHistoryService.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        moduleCode: 'LAND_SCHEDULE',
        entityId: 'p1',
        action: 'intra_phase_forward',
        fromState: 'Drafting',
        toState: 'Drafting',
        userId: 1,
        userEmail: 'surveyor@example.com',
        targetRecipientLabel: 'Colliery Manager',
        comments: 'Intra-phase forward with comment',
      }),
    )
  })

  it('forward_for_signature persists an action via workflow_action_history.recordAction', async () => {
    const res = await POST(postJson({ ...BASE, transition: 'forward_for_signature', target_role: 'Colliery Manager', comments: 'Signature circulation with comment' }))
    expect(res.status).toBe(200)
    expect(workflowActionHistoryService.recordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        moduleCode: 'LAND_SCHEDULE',
        entityId: 'p1',
        action: 'forward_for_signature',
        fromState: 'Drafting',
        toState: 'Drafting',
        userId: 1,
        userEmail: 'surveyor@example.com',
        targetRecipientLabel: 'Colliery Manager',
        comments: 'Signature circulation with comment',
      }),
    )
  })
})
