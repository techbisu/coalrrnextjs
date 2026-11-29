/**
 * tests/unit/workflow/claim-exclusivity-and-reforward.test.ts
 *
 * Unit tests validating:
 * 1. Claim Exclusivity: Only claimant (or admin with '*') can get/execute forward, return, review.
 * 2. Non-claimants are blocked from routing when proposal is claimed by another officer.
 * 3. Previous Forwarder Recall / Re-Forward: Before receiving desk claims an unclaimed process,
 *    the previous forwarder can recall/re-forward back to their desk.
 * 4. Once claimed by target desk, previous forwarder can no longer recall.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { GetAvailableRoutesUseCase } from '@/application/use-cases/workflow/spine/GetAvailableRoutesUseCase'
import type { FlowDefinition } from '@/core/workflow/spine/types'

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
      findFirst: vi.fn(async ({ where, orderBy }: any) => {
        const filtered = actions.filter((a) => a.process_id === where.process_id)
        if (orderBy?.created_at === 'desc') {
          filtered.sort((x, y) => y.created_at.getTime() - x.created_at.getTime())
        }
        return filtered[0] ? { ...filtered[0] } : null
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return actions.filter((a) => a.process_id === where.process_id).map((a) => ({ ...a }))
      }),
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
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async () => []),
  }

  return { client, processes, actions }
}

const testFlow: FlowDefinition = {
  flowCode: 'TEST_PROPOSAL_FLOW',
  moduleCode: 'LAND_ACQUISITION',
  initialState: 'Drafting',
  states: {
    Drafting: { code: 'Drafting', label: 'Unit Drafting Desk', assignedRole: 'Surveyor' },
    Submitted_To_Manager: {
      code: 'Submitted_To_Manager',
      label: 'Colliery Manager Review',
      assignedRole: 'Colliery Manager',
    },
    Area_Review: { code: 'Area_Review', label: 'Area Desk Review', assignedRole: 'Area Reviewer' },
  },
  transitions: [
    {
      from: 'Drafting',
      to: 'Submitted_To_Manager',
      action: 'FORWARD',
      requiredRoles: ['Surveyor'],
    },
    {
      from: 'Submitted_To_Manager',
      to: 'Drafting',
      action: 'RETURN',
      requiredRoles: ['Colliery Manager'],
    },
    {
      from: 'Submitted_To_Manager',
      to: 'Area_Review',
      action: 'FORWARD',
      requiredRoles: ['Colliery Manager'],
    },
  ],
}

describe('Workflow Claim Exclusivity & Previous Actor Recall', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: { [testFlow.flowCode]: testFlow },
      guards: {},
      eventBus: mockEventBus,
    })
  })

  describe('Part 1: Claim Exclusivity', () => {
    it('blocks non-claimant when proposal is claimed by another user', async () => {
      // Create process claimed by Officer 101 (Surveyor)
      const proc = await mockPrisma.client.process.create({
        data: {
          id: 'proc-claim-1',
          entity_type: 'proposal',
          entity_id: 'prop-101',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      // Officer 102 (Surveyor) attempts to route
      const result = await engine.route({
        processId: proc.id,
        toState: 'Submitted_To_Manager',
        action: 'FORWARD',
        actorId: 102,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'This is a valid 20-character justification for forwarding proposal.',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('PROCESS_CLAIMED_BY_ANOTHER')
      expect(result.error).toContain('101')
    })

    it('allows claimant to route their claimed proposal', async () => {
      // Process claimed by Officer 101
      const proc = await mockPrisma.client.process.create({
        data: {
          id: 'proc-claim-2',
          entity_type: 'proposal',
          entity_id: 'prop-102',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      // Claimant 101 routes the proposal
      const result = await engine.route({
        processId: proc.id,
        toState: 'Submitted_To_Manager',
        action: 'FORWARD',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Claimant 101 submitting proposal forward to colliery manager.',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value?.toState).toBe('Submitted_To_Manager')
    })

    it('allows privileged admin (*) to bypass claim exclusivity', async () => {
      // Process claimed by Officer 101
      const proc = await mockPrisma.client.process.create({
        data: {
          id: 'proc-claim-3',
          entity_type: 'proposal',
          entity_id: 'prop-103',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      // Admin 999 with '*' permission routes
      const result = await engine.route({
        processId: proc.id,
        toState: 'Submitted_To_Manager',
        action: 'FORWARD',
        actorId: 999,
        actorRoles: ['Admin'],
        actorPermissions: ['*'],
        justification: 'Administrative emergency override dispatch to manager stage.',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value?.toState).toBe('Submitted_To_Manager')
    })

    it('GetAvailableRoutesUseCase marks routes blocked for non-claimants', async () => {
      // Process claimed by Officer 101
      await mockPrisma.client.process.create({
        data: {
          id: 'proc-claim-4',
          entity_type: 'proposal',
          entity_id: 'prop-104',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      const useCase = new GetAvailableRoutesUseCase(engine)

      // Query as Officer 102 (non-claimant)
      const resNonClaimant = await useCase.execute({
        processId: 'proc-claim-4',
        actorId: 102,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.view'],
      })

      expect(resNonClaimant.isSuccess).toBe(true)
      const routesNonClaimant = resNonClaimant.value?.routes || []
      expect(routesNonClaimant.length).toBeGreaterThan(0)
      expect(routesNonClaimant.every((r) => r.allowed === false)).toBe(true)
      expect(routesNonClaimant[0].blockedReason).toContain('claimed by officer #101')

      // Query as Officer 101 (claimant)
      const resClaimant = await useCase.execute({
        processId: 'proc-claim-4',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.view'],
      })

      expect(resClaimant.isSuccess).toBe(true)
      const routesClaimant = resClaimant.value?.routes || []
      expect(routesClaimant.some((r) => r.allowed === true)).toBe(true)
    })
  })

  describe('Part 2: Previous Actor Recall & Re-Forward before target claim', () => {
    it('allows previous forwarder to recall before anyone in receiving desk claims it', async () => {
      // 1. User 101 (Surveyor) claims and forwards to Submitted_To_Manager
      const proc = await mockPrisma.client.process.create({
        data: {
          id: 'proc-recall-1',
          entity_type: 'proposal',
          entity_id: 'prop-201',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      const forwardRes = await engine.route({
        processId: proc.id,
        toState: 'Submitted_To_Manager',
        action: 'FORWARD',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Forwarding proposal to manager for verification and vetting.',
      })

      expect(forwardRes.isSuccess).toBe(true)

      // In the new state 'Submitted_To_Manager', claimed_by is null (unassigned pool)
      const updatedProc = await mockPrisma.client.process.findUnique({ where: { id: proc.id } })
      expect(updatedProc.state).toBe('Submitted_To_Manager')
      expect(updatedProc.claimed_by).toBeNull()

      // 2. Before anyone in Colliery Manager role claims it:
      // User 101 (Surveyor, who does NOT hold Colliery Manager role) recalls it back to Drafting!
      const recallRes = await engine.route({
        processId: proc.id,
        toState: 'Drafting',
        action: 'RETURN',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Recalling proposal back to drafting desk to attach missing map document.',
        meta: { isRecall: true },
      })

      expect(recallRes.isSuccess).toBe(true)
      expect(recallRes.value?.toState).toBe('Drafting')

      // Check that the process state returned to Drafting and is immediately re-pinned to User 101
      const recalledProc = await mockPrisma.client.process.findUnique({ where: { id: proc.id } })
      expect(recalledProc.state).toBe('Drafting')
      expect(recalledProc.claimed_by).toBe(101)
    })

    it('prohibits previous forwarder from recalling once an officer in target desk claims it', async () => {
      // 1. User 101 forwards to Submitted_To_Manager
      const proc = await mockPrisma.client.process.create({
        data: {
          id: 'proc-recall-2',
          entity_type: 'proposal',
          entity_id: 'prop-202',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      await engine.route({
        processId: proc.id,
        toState: 'Submitted_To_Manager',
        action: 'FORWARD',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Forwarding proposal to manager for verification and vetting.',
      })

      // 2. Officer 202 (Colliery Manager) claims the process
      await engine.claim(proc.id, 202)

      const claimedProc = await mockPrisma.client.process.findUnique({ where: { id: proc.id } })
      expect(claimedProc.claimed_by).toBe(202)

      // 3. User 101 now attempts to recall: MUST BE BLOCKED!
      const recallRes = await engine.route({
        processId: proc.id,
        toState: 'Drafting',
        action: 'RETURN',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Attempting to recall proposal after manager has already claimed desk.',
        meta: { isRecall: true },
      })

      expect(recallRes.isFailure).toBe(true)
      expect(recallRes.error).toContain('PROCESS_CLAIMED_BY_ANOTHER')
      expect(recallRes.error).toContain('202')

      // 4. Officer 202 (the claimant) can now forward to Area_Review
      const managerForwardRes = await engine.route({
        processId: proc.id,
        toState: 'Area_Review',
        action: 'FORWARD',
        actorId: 202,
        actorRoles: ['Colliery Manager'],
        actorPermissions: ['workflow.transition'],
        justification: 'Colliery Manager vetted proposal, forwarding to Area Review desk.',
      })

      expect(managerForwardRes.isSuccess).toBe(true)
      expect(managerForwardRes.value?.toState).toBe('Area_Review')
    })

    it('does not allow caller-supplied meta.isRecall to bypass requiredRoles for non-recall transitions (A11)', async () => {
      const proc = await mockPrisma.client.process.create({
        data: {
          id: 'proc-recall-spoof',
          entity_type: 'proposal',
          entity_id: 'prop-203',
          flow_code: testFlow.flowCode,
          state: 'Drafting',
          claimed_by: 101,
        },
      })

      const forwardRes = await engine.route({
        processId: proc.id,
        toState: 'Submitted_To_Manager',
        action: 'FORWARD',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Forwarding proposal to manager for verification and vetting.',
      })
      expect(forwardRes.isSuccess).toBe(true)

      // Previous actor tries to advance forward to Area_Review (requiring Colliery Manager)
      // by spoofing meta.isRecall = true — must be rejected with UNAUTHORIZED_ROLE.
      const spoofRes = await engine.route({
        processId: proc.id,
        toState: 'Area_Review',
        action: 'FORWARD',
        actorId: 101,
        actorRoles: ['Surveyor'],
        actorPermissions: ['workflow.transition'],
        justification: 'Attempting unauthorized forward to Area_Review using spoofed meta.isRecall flag.',
        meta: { isRecall: true },
      })

      expect(spoofRes.isFailure).toBe(true)
      expect(spoofRes.error).toContain('UNAUTHORIZED_ROLE')
    })
  })
})
