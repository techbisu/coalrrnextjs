/**
 * tests/unit/workflow/spine-engine.test.ts
 *
 * Unit tests for WorkflowSpineEngine:
 * - Successful forward transition under single-writer mutex
 * - Invalid edge rejection (NO_EDGE)
 * - BR-29 comment validation (< 20 characters rejection)
 * - Prerequisite guard blocking (fail-closed)
 * - Working claim & release (BR-30)
 * - Boot-time guard registration validation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { validateGuardsRegistered, registerGuard, GUARDS } from '@/core/workflow/spine/guards'
import type { FlowDefinition, GuardFn } from '@/core/workflow/spine/types'

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []

  const client: any = {
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of processes.values()) {
          let match = true
          if (where.entity_type && p.entity_type !== where.entity_type) match = false
          if (where.entity_id && p.entity_id !== where.entity_id) match = false
          if (where.flow_code && p.flow_code !== where.flow_code) match = false
          if (match) return { ...p }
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
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async () => []),
  }

  return { client, processes, actions }
}

const sampleFlow: FlowDefinition = {
  flowCode: 'ACQ_PROPOSAL_CBA',
  moduleCode: 'LAND_SCHEDULE',
  initialState: 'DRAFT',
  states: {
    DRAFT: { code: 'DRAFT', label: 'Draft' },
    SUBMITTED: { code: 'SUBMITTED', label: 'Submitted for Verification' },
    APPROVED: { code: 'APPROVED', label: 'Sanction Approved', isTerminal: true },
    RETURNED: { code: 'RETURNED', label: 'Returned for Rectification' },
  },
  transitions: [
    {
      action: 'FORWARD',
      from: 'DRAFT',
      to: 'SUBMITTED',
      requiredRoles: ['Surveyor', 'Officer'],
      guards: ['sampleGuardPass'],
    },
    {
      action: 'FORWARD',
      from: 'SUBMITTED',
      to: 'APPROVED',
      requiredRoles: ['GM'],
      guards: ['sampleGuardFail'],
    },
    {
      action: 'RETURN',
      from: 'SUBMITTED',
      to: 'RETURNED',
      requiredRoles: ['GM'],
    },
  ],
}

describe('WorkflowSpineEngine (Wave 1 Core Engine)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  const customGuards: Record<string, GuardFn> = {
    ...GUARDS,
    sampleGuardPass: vi.fn().mockResolvedValue({ passed: true }),
    sampleGuardFail: vi.fn().mockResolvedValue({
      passed: false,
      reason: 'Mandatory spatial boundary not closed',
    }),
  }

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }

    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: { [sampleFlow.flowCode]: sampleFlow },
      guards: customGuards,
      eventBus: mockEventBus,
    })
  })

  it('atomically creates a new process in its initial state', async () => {
    const res = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-001',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })

    expect(res.isSuccess).toBe(true)
    if (!res.isSuccess) return

    expect(res.value.entityType).toBe('acq_proposal')
    expect(res.value.entityId).toBe('PROP-001')
    expect(res.value.flowCode).toBe('ACQ_PROPOSAL_CBA')
    expect(res.value.state).toBe('DRAFT')
    expect(res.value.claimedBy).toBeNull()
  })

  it('executes a valid forward transition under row lock and emits event', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-002',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) throw new Error('Failed to create process')
    const procId = createRes.value.id

    // Route from DRAFT to SUBMITTED with valid 20+ char justification
    const routeRes = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'SUBMITTED',
      actorId: 42,
      actorRoles: ['Surveyor'],
      justification: 'Survey and plot verification completed in field thoroughly.',
    })

    expect(routeRes.isSuccess).toBe(true)
    if (!routeRes.isSuccess) return

    expect(routeRes.value.processId).toBe(procId)
    expect(routeRes.value.fromState).toBe('DRAFT')
    expect(routeRes.value.toState).toBe('SUBMITTED')
    expect(routeRes.value.actorId).toBe(42)

    // Verify process updated in store
    const updatedProc = mockPrisma.processes.get(procId)
    expect(updatedProc.state).toBe('SUBMITTED')
    expect(updatedProc.claimed_by).toBeNull()

    // Verify event bus published
    expect(mockEventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'WORKFLOW_ROUTE_CHANGED',
        from_state: 'DRAFT',
        to_state: 'SUBMITTED',
        action: 'FORWARD',
        actor_id: 42,
      }),
      expect.anything()
    )
  })

  it('rejects an invalid transition edge with NO_EDGE error', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-003',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess) throw new Error('Failed to create process')
    const procId = createRes.value.id

    // Attempt invalid jump from DRAFT directly to APPROVED
    const routeRes = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'APPROVED',
      actorId: 42,
      actorRoles: ['Surveyor'],
      justification: 'Attempting invalid jump directly to final approved state.',
    })

    expect(routeRes.isFailure).toBe(true)
    expect(routeRes.error).toContain('NO_EDGE')
  })

  it('rejects justification with less than 20 characters per BR-29', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-004',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess || !createRes.value) throw new Error('Failed to create process')
    const procId = createRes.value.id

    // Short justification (< 20 characters)
    const routeRes = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'SUBMITTED',
      actorId: 42,
      actorRoles: ['Surveyor'],
      justification: 'looks good', // 10 chars
    })

    expect(routeRes.isFailure).toBe(true)
    expect(routeRes.error).toContain('JUSTIFICATION_TOO_SHORT')
  })

  it('rejects transition when a prerequisite guard fails (fail-closed)', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-005',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess || !createRes.value) throw new Error('Failed to create process')
    const procId = createRes.value.id

    // Move to SUBMITTED first
    await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'SUBMITTED',
      actorId: 42,
      actorRoles: ['Surveyor'],
      justification: 'Initial submission of land acquisition proposal package.',
    })

    // Now attempt SUBMITTED -> APPROVED (has sampleGuardFail)
    const routeRes = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'APPROVED',
      actorId: 99,
      actorRoles: ['GM'],
      justification: 'Sanction proposal verified by General Manager for approval.',
    })

    expect(routeRes.isFailure).toBe(true)
    expect(routeRes.error).toContain('GUARD_BLOCKED')
    expect(routeRes.error).toContain('Mandatory spatial boundary not closed')

    // Verify state did not change
    const proc = mockPrisma.processes.get(procId)
    expect(proc.state).toBe('SUBMITTED')
  })

  it('rejects transition when actor lacks required roles', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-006',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess || !createRes.value) throw new Error('Failed to create process')
    const procId = createRes.value.id

    const routeRes = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'SUBMITTED',
      actorId: 5,
      actorRoles: ['Clerk'], // Surveyor or Officer required
      justification: 'Clerk attempting unauthorized forward of proposal draft.',
    })

    expect(routeRes.isFailure).toBe(true)
    expect(routeRes.error).toContain('UNAUTHORIZED_ROLE')
  })

  it('handles pin-to-desk working claim and release (BR-30)', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-007',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess || !createRes.value) throw new Error('Failed to create process')
    const procId = createRes.value.id

    // Claim process by user 101
    const claimRes = await engine.claim(procId, 101)
    expect(claimRes.isSuccess).toBe(true)
    if (!claimRes.isSuccess || !claimRes.value) throw new Error('Failed to claim')
    expect(claimRes.value.claimedBy).toBe(101)

    // Attempt claim by different user 102 (should be rejected)
    const conflictRes = await engine.claim(procId, 102)
    expect(conflictRes.isFailure).toBe(true)
    expect(conflictRes.error).toContain('ALREADY_CLAIMED')

    // Release claim by non-owner user 102 (should be rejected)
    const badReleaseRes = await engine.releaseClaim(procId, 102)
    expect(badReleaseRes.isFailure).toBe(true)
    expect(badReleaseRes.error).toContain('NOT_CLAIMED_BY_USER')

    // Release claim by owner user 101 (should succeed)
    const releaseRes = await engine.releaseClaim(procId, 101)
    expect(releaseRes.isSuccess).toBe(true)
    if (!releaseRes.isSuccess || !releaseRes.value) throw new Error('Failed to release')
    expect(releaseRes.value.claimedBy).toBeNull()
  })

  it('auto-releases working claim on state hop per BR-30', async () => {
    const createRes = await engine.createProcess({
      entityType: 'acq_proposal',
      entityId: 'PROP-008',
      flowCode: 'ACQ_PROPOSAL_CBA',
    })
    expect(createRes.isSuccess).toBe(true)
    if (!createRes.isSuccess || !createRes.value) throw new Error('Failed to create process')
    const procId = createRes.value.id

    // Claim the item first
    await engine.claim(procId, 42)
    const beforeHop = mockPrisma.processes.get(procId)
    expect(beforeHop.claimed_by).toBe(42)

    // Forward the item
    const routeRes = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'SUBMITTED',
      actorId: 42,
      actorRoles: ['Surveyor'],
      justification: 'Forwarding proposal with working claim active to next desk.',
    })

    expect(routeRes.isSuccess).toBe(true)

    // Claim MUST be automatically released (null) for next desk officer
    const afterHop = mockPrisma.processes.get(procId)
    expect(afterHop.claimed_by).toBeNull()
  })

  it('boot-time validator throws if a flow references an unregistered guard', () => {
    const badFlow: FlowDefinition = {
      flowCode: 'BAD_FLOW',
      moduleCode: 'TEST',
      initialState: 'DRAFT',
      states: {
        DRAFT: { code: 'DRAFT', label: 'Draft' },
        DONE: { code: 'DONE', label: 'Done' },
      },
      transitions: [
        {
          action: 'FORWARD',
          from: 'DRAFT',
          to: 'DONE',
          guards: ['nonExistentGuard_xyz'],
        },
      ],
    }

    expect(() => validateGuardsRegistered([badFlow])).toThrowError(
      /Boot-time guard registration validation failed/
    )
  })
})
