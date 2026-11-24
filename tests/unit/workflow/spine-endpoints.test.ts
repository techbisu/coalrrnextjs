/**
 * tests/unit/workflow/spine-endpoints.test.ts
 *
 * Unit tests for Derived Workflow Spine Endpoints & Clean Architecture Use Cases:
 * - GetProcessUseCase and /api/workflow/spine/process
 * - GetAvailableRoutesUseCase and /api/workflow/spine/route
 * - CheckReadinessUseCase and /api/workflow/spine/readiness
 * - ClaimProcessUseCase and /api/workflow/spine/claim
 * - GetWorkflowHistoryUseCase and /api/workflow/spine/history
 * - GetInboxUseCase and /api/workflow/spine/inbox
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  GetProcessUseCase,
  GetAvailableRoutesUseCase,
  CheckReadinessUseCase,
  ClaimProcessUseCase,
  GetWorkflowHistoryUseCase,
  GetInboxUseCase,
} from '@/application/use-cases/workflow/spine'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import * as authorizeModule from '@/core/authorization/middleware/authorize'

// Import Route Handlers
import * as ProcessRoute from '@/app/api/workflow/spine/process/route'
import * as RouteRoute from '@/app/api/workflow/spine/route/route'
import * as ReadinessRoute from '@/app/api/workflow/spine/readiness/route'
import * as InboxRoute from '@/app/api/workflow/spine/inbox/route'
import * as ClaimRoute from '@/app/api/workflow/spine/claim/route'
import * as HistoryRoute from '@/app/api/workflow/spine/history/route'

vi.mock('@/lib/db', () => ({
  db: {
    checklist_submission: { findMany: vi.fn(async () => []) },
    document_instance: { findMany: vi.fn(async () => []) },
    manual_milestone: { findMany: vi.fn(async () => [{ id: '1' }]) },
    plot_schedule: { findMany: vi.fn(async () => []) },
    process: {
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
    workflow_action: {
      create: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
    },
  },
}))


function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []
  const users: any[] = [
    { user_id: 101, full_name: 'John Doe', email: 'john@coal.in' },
    { user_id: 102, full_name: 'Jane Smith', email: 'jane@coal.in' },
  ]

  const client: any = {
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        const checkMatch = (p: any, cond: any) => {
          if (cond.entity_type && p.entity_type !== cond.entity_type) return false
          if (cond.entity_id && p.entity_id !== cond.entity_id) return false
          if (cond.flow_code && p.flow_code !== cond.flow_code) return false
          return true
        }
        for (const p of processes.values()) {
          if (where?.OR && Array.isArray(where.OR)) {
            if (where.OR.some((cond: any) => checkMatch(p, cond))) {
              return { ...p }
            }
          } else if (checkMatch(p, where || {})) {
            return { ...p }
          }
        }
        return null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const p = processes.get(where.id)
        return p ? { ...p } : null
      }),
      create: vi.fn(async ({ data }: any) => {
        const id = data.id ?? `proc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id,
          entity_type: data.entity_type,
          entity_id: data.entity_id,
          flow_code: data.flow_code,
          state: data.state,
          claimed_by: data.claimed_by ?? null,
          pending_review: data.pending_review ?? null,
          state_entered_at: new Date(),
          created_at: new Date(),
        }
        processes.set(id, record)
        return { ...record }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = processes.get(where.id)
        if (!p) throw new Error('Not found')
        const updated = {
          ...p,
          ...data,
        }
        processes.set(where.id, updated)
        return { ...updated }
      }),
      findMany: vi.fn(async ({ where, skip, take }: any) => {
        let list = Array.from(processes.values())
        if (where?.flow_code?.startsWith) {
          list = list.filter((p) => p.flow_code.startsWith(where.flow_code.startsWith))
        }
        if (where?.state) {
          list = list.filter((p) => p.state === where.state)
        }
        if (where?.claimed_by !== undefined) {
          list = list.filter((p) => p.claimed_by === where.claimed_by)
        }
        const s = skip ?? 0
        const t = take ?? list.length
        return list.slice(s, s + t)
      }),
      count: vi.fn(async () => processes.size),
    },
    workflow_action: {
      create: vi.fn(async ({ data }: any) => {
        const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id,
          process_id: data.process_id,
          action: data.action,
          from_state: data.from_state,
          to_state: data.to_state,
          actor_id: data.actor_id,
          justification: data.justification,
          recommendation: data.recommendation ?? null,
          in_reply_to: data.in_reply_to ?? null,
          meta: data.meta ?? {},
          created_at: new Date(),
        }
        actions.push(record)
        return { ...record }
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return actions.filter((a) => a.process_id === where.process_id)
      }),
    },
    user: {
      findMany: vi.fn(async ({ where }: any) => {
        if (where?.user_id?.in) {
          return users.filter((u) => where.user_id.in.includes(u.user_id))
        }
        return users
      }),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async () => []),
  }

  return { client, processes, actions }
}

describe('Workflow Spine Clean Architecture Use Cases', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
    })
  })

  it('GetProcessUseCase: gets or auto-creates a process instance', async () => {
    const useCase = new GetProcessUseCase(engine)

    // Initial creation via autoCreate
    const createRes = await useCase.execute({
      entityType: 'project',
      entityId: 'PRJ-101',
      flowCode: 'PROJECT_MASTER',
      autoCreate: true,
    })

    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) return
    expect(createRes.value.state).toBe('Draft')
    expect(createRes.value.flowCode).toBe('PROJECT_MASTER')

    // Fetch existing
    const fetchRes = await useCase.execute({
      entityType: 'project',
      entityId: 'PRJ-101',
      flowCode: 'PROJECT_MASTER',
    })

    expect(fetchRes.isSuccess).toBe(true)
    if (!fetchRes.isSuccess) return
    expect(fetchRes.value.id).toBe(createRes.value.id)
  })

  it('GetAvailableRoutesUseCase: computes allowed transitions and flags role blocks', async () => {
    const procRes = await engine.createProcess({
      entityType: 'possession_record',
      entityId: 'POSS-201',
      flowCode: 'POSSESSION',
    })
    expect(procRes.isSuccess).toBe(true)
    if (!procRes.isSuccess) return
    const procId = procRes.value.id

    const useCase = new GetAvailableRoutesUseCase(engine)

    // Actor with Surveyor role (authorized for SCHEDULE_SURVEY)
    const routesRes = await useCase.execute({
      processId: procId,
      actorRoles: ['Surveyor'],
    })

    expect(routesRes.isSuccess).toBe(true)
    if (!routesRes.isSuccess) return
    expect(routesRes.value.routes).toHaveLength(1)
    expect(routesRes.value.routes[0].action).toBe('SCHEDULE_SURVEY')
    expect(routesRes.value.routes[0].allowed).toBe(true)

    // Actor without Surveyor role (blocked)
    const blockedRes = await useCase.execute({
      processId: procId,
      actorRoles: ['Clerk'],
    })

    expect(blockedRes.isSuccess).toBe(true)
    if (!blockedRes.isSuccess) return
    expect(blockedRes.value.routes[0].allowed).toBe(false)
    expect(blockedRes.value.routes[0].blockedReason).toContain('lacks required role')
  })

  it('CheckReadinessUseCase: evaluates gate readiness for current state', async () => {
    const procRes = await engine.createProcess({
      entityType: 'compensation_payroll',
      entityId: 'PAY-301',
      flowCode: 'COMPENSATION_PAYROLL',
    })
    expect(procRes.isSuccess).toBe(true)
    if (!procRes.isSuccess) return

    const useCase = new CheckReadinessUseCase(engine)
    const readinessRes = await useCase.execute({
      processId: procRes.value.id,
      actorRoles: ['Surveyor'],
    })

    expect(readinessRes.isSuccess).toBe(true)
    if (!readinessRes.isSuccess) return
    expect(readinessRes.value.processId).toBe(procRes.value.id)
    expect(readinessRes.value.state).toBe('Drafting')
    expect(readinessRes.value.gates).toBeDefined()
    expect(Array.isArray(readinessRes.value.gates)).toBe(true)
  })

  it('ClaimProcessUseCase: pins process to desk and releases cleanly', async () => {
    const procRes = await engine.createProcess({
      entityType: 'form_i_claim',
      entityId: 'CLM-401',
      flowCode: 'FORM_I_CLAIM',
    })
    expect(procRes.isSuccess).toBe(true)
    if (!procRes.isSuccess) return
    const procId = procRes.value.id

    const useCase = new ClaimProcessUseCase(engine)

    // Claim
    const claimRes = await useCase.execute({
      processId: procId,
      userId: 101,
      action: 'CLAIM',
    })
    expect(claimRes.isSuccess).toBe(true)
    if (!claimRes.isSuccess) return
    expect(claimRes.value.claimedBy).toBe(101)

    // Release
    const releaseRes = await useCase.execute({
      processId: procId,
      userId: 101,
      action: 'RELEASE',
    })
    expect(releaseRes.isSuccess).toBe(true)
    if (!releaseRes.isSuccess) return
    expect(releaseRes.value.claimedBy).toBeNull()
  })

  it('GetWorkflowHistoryUseCase: retrieves ordered audit trail with user names', async () => {
    const procRes = await engine.createProcess({
      entityType: 'project',
      entityId: 'PRJ-501',
      flowCode: 'PROJECT_MASTER',
    })
    expect(procRes.isSuccess).toBe(true)
    if (!procRes.isSuccess) return
    const procId = procRes.value.id

    // Advance state
    await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'ReviewPending',
      actorId: 101,
      actorRoles: ['ProjectOfficer'],
      justification: 'Project baseline ready and reviewed for administrative clearance.',
    })

    const useCase = new GetWorkflowHistoryUseCase({
      prisma: mockPrisma.client,
      engine,
    })

    const historyRes = await useCase.execute({ processId: procId })
    expect(historyRes.isSuccess).toBe(true)
    if (!historyRes.isSuccess) return
    expect(historyRes.value).toHaveLength(1)
    expect(historyRes.value[0].action).toBe('FORWARD')
    expect(historyRes.value[0].fromState).toBe('Draft')
    expect(historyRes.value[0].toState).toBe('ReviewPending')
    expect(historyRes.value[0].actorId).toBe(101)
    expect(historyRes.value[0].actorName).toBe('John Doe')
  })

  it('GetWorkflowHistoryUseCase: auto-creates process and returns Ok([]) when process is missing for entity', async () => {
    const useCase = new GetWorkflowHistoryUseCase({
      prisma: mockPrisma.client,
      engine,
    })

    const historyRes = await useCase.execute({
      entityType: 'rnr_payroll',
      entityId: 'RNR-PR-NEW-0001',
      flowCode: 'RNR_PAYROLL',
    })

    expect(historyRes.isSuccess).toBe(true)
    if (!historyRes.isSuccess) return
    expect(historyRes.value).toEqual([])

    // Verify process was auto-created in spine engine
    const procRes = await engine.getProcessByEntity('rnr_payroll', 'RNR-PR-NEW-0001', 'RNR_PAYROLL')
    expect(procRes.isSuccess).toBe(true)
  })

  it('GetAvailableRoutesUseCase: auto-initializes missing process for entity and computes initial routes', async () => {
    const useCase = new GetAvailableRoutesUseCase(engine)
    const routesRes = await useCase.execute({
      entityType: 'rnr_payroll',
      entityId: 'RNR-PR-NEW-0002',
      flowCode: 'RNR_PAYROLL',
      actorRoles: ['Surveyor'],
    })

    expect(routesRes.isSuccess).toBe(true)
    if (!routesRes.isSuccess) return
    expect(routesRes.value.process.state).toBe('Drafting')
    expect(routesRes.value.routes.length).toBeGreaterThan(0)
    expect(routesRes.value.routes[0].action).toBe('submit_unit')
  })

  it('CheckReadinessUseCase: auto-initializes missing process for entity and evaluates readiness', async () => {
    const useCase = new CheckReadinessUseCase(engine)
    const readinessRes = await useCase.execute({
      entityType: 'rnr_payroll',
      entityId: 'RNR-PR-NEW-0003',
      flowCode: 'RNR_PAYROLL',
      actorRoles: ['Surveyor'],
    })

    expect(readinessRes.isSuccess).toBe(true)
    if (!readinessRes.isSuccess) return
    expect(readinessRes.value.flowCode).toBe('RNR_PAYROLL')
    expect(readinessRes.value.state).toBe('Drafting')
  })

  it('GetInboxUseCase: retrieves paged inbox items with role/scope filtering', async () => {
    await engine.createProcess({
      entityType: 'project',
      entityId: 'PRJ-601',
      flowCode: 'PROJECT_MASTER',
    })
    await engine.createProcess({
      entityType: 'possession_record',
      entityId: 'POSS-602',
      flowCode: 'POSSESSION',
    })

    const useCase = new GetInboxUseCase(mockPrisma.client)
    const inboxRes = await useCase.execute({
      page: 1,
      pageSize: 10,
    })

    expect(inboxRes.isSuccess).toBe(true)
    if (!inboxRes.isSuccess) return
    expect(inboxRes.value.items).toHaveLength(2)
    expect(inboxRes.value.total).toBe(2)
  })
})

describe('Derived Spine API Route Handlers (DEC-16)', () => {
  const mockUser = {
    id: '101',
    name: 'Authorized Officer',
    email: 'officer@coal.in',
    roles: ['ProjectOfficer', 'Surveyor'],
    permissions: ['workflow.view', 'workflow.transition', 'proposal.edit', '*'],
  }

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(authorizeModule, 'authorizeApi').mockResolvedValue({
      success: true,
      user: mockUser as any,
    })
  })

  it('GET /api/workflow/spine/process rejects unauthorized requests', async () => {
    vi.spyOn(authorizeModule, 'authorizeApi').mockResolvedValue({
      success: false,
      response: new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }) as any,
    })

    const req = new NextRequest('http://localhost:3000/api/workflow/spine/process?processId=foo')
    const res = await ProcessRoute.GET(req)
    expect(res.status).toBe(401)
  })

  it('POST /api/workflow/spine/route rejects short justification (<20 chars, BR-29)', async () => {
    const req = new NextRequest('http://localhost:3000/api/workflow/spine/route', {
      method: 'POST',
      body: JSON.stringify({
        processId: 'proc-123',
        action: 'FORWARD',
        toState: 'ReviewPending',
        justification: 'too short', // < 20 chars
      }),
    })

    const res = await RouteRoute.POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('validation.invalid_input')
  })

  it('GET /api/workflow/spine/inbox returns paged inbox for user', async () => {
    vi.spyOn(GetInboxUseCase.prototype, 'execute').mockResolvedValueOnce({
      isSuccess: true,
      isFailure: false,
      value: {
        items: [],
        total: 0,
        page: 1,
        pageSize: 10,
        totalPages: 1,
      },
    } as any)

    const req = new NextRequest('http://localhost:3000/api/workflow/spine/inbox?page=1&pageSize=10')
    const res = await InboxRoute.GET(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.ok).toBe(true)
    expect(json.data.page).toBe(1)
    expect(json.data.pageSize).toBe(10)
  })


  it('POST /api/workflow/spine/claim validates action enum', async () => {
    const req = new NextRequest('http://localhost:3000/api/workflow/spine/claim', {
      method: 'POST',
      body: JSON.stringify({
        processId: 'proc-123',
        action: 'INVALID_ACTION',
      }),
    })

    const res = await ClaimRoute.POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('validation.invalid_input')
  })

  it('GET /api/workflow/spine/history requires processId or entity identifier', async () => {
    const req = new NextRequest('http://localhost:3000/api/workflow/spine/history')
    const res = await HistoryRoute.GET(req)
    expect(res.status).toBe(400)
  })

  it('GET /api/workflow/spine/readiness requires processId or entity identifier', async () => {
    const req = new NextRequest('http://localhost:3000/api/workflow/spine/readiness')
    const res = await ReadinessRoute.GET(req)
    expect(res.status).toBe(400)
  })
})
