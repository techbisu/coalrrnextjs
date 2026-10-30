/**
 * tests/unit/workflow/operational-spine-integration.test.ts
 *
 * Operational & Master Module Spine Integration Tests (Phase 7 Wave 3):
 * - Project Master (MODULE_CODES.PROJECT_MASTER): baseline validation & role/tier authorization.
 * - Possession (MODULE_CODES.POSSESSION): geodesic boundary closure tolerance (<= 0.50m, DEC-35/BR-45),
 *   GPS accuracy (<= 3.0m), dual Form-IV joint signatures, and zero active encroachments (BR-47).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AdvanceProjectWorkflowUseCase } from '@/application/use-cases/project/AdvanceProjectWorkflowUseCase'
import { AdvancePossessionWorkflowUseCase } from '@/application/use-cases/possession/AdvancePossessionWorkflowUseCase'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { PROJECT_MASTER_STATES } from '@/core/workflow/flows/projectMaster.flow'
import { POSSESSION_STATES } from '@/core/workflow/flows/possession.flow'
import type { PillarCoordinate } from '@/shared/schemas/possession.schema'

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
        if (!p) throw new Error('Process not found')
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

describe('AdvanceProjectWorkflowUseCase (Module 1 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('rejects justification shorter than 20 non-whitespace characters (BR-29)', async () => {
    const useCase = new AdvanceProjectWorkflowUseCase({ engine })
    const result = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.REVIEW_PENDING,
      user: { id: 101, roles: ['ProjectOfficer'] },
      justification: 'Short comment',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('JUSTIFICATION_TOO_SHORT')
  })

  it('blocks transition to Approved if user lacks General Manager role or tier permissions', async () => {
    const useCase = new AdvanceProjectWorkflowUseCase({ engine })
    // Seed process in ReviewPending
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'PROJECT_MASTER',
        entity_id: 'PRJ-TEST-001',
        flow_code: 'PROJECT_MASTER',
        state: PROJECT_MASTER_STATES.REVIEW_PENDING,
      },
    })

    const result = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.APPROVED,
      user: { id: 202, roles: ['Surveyor'], permissions: [] },
      justification: 'Attempting approval without proper general manager or tier permissions',
      meta: { isBaselineLocked: true },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('UNAUTHORIZED_ROLE')
  })

  it('blocks transition to Approved if baseline is not validated/locked', async () => {
    const mockRepo: any = {
      findById: vi.fn(async () => ({
        id: 'PRJ-TEST-001',
        isLocked: () => false, // Not baseline locked
      })),
    }

    const useCase = new AdvanceProjectWorkflowUseCase({
      engine,
      projectRepo: mockRepo,
    })

    // Seed process in ReviewPending
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'PROJECT_MASTER',
        entity_id: 'PRJ-TEST-001',
        flow_code: 'PROJECT_MASTER',
        state: PROJECT_MASTER_STATES.REVIEW_PENDING,
      },
    })

    const result = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.APPROVED,
      user: { id: 1, roles: ['GeneralManager'], permissions: ['tier.area_office'] },
      justification: 'Sanctioning project baseline approval following formal review',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('BASELINE_NOT_VALIDATED')
  })

  it('advances project through complete lifecycle with baseline lock and tier permissions', async () => {
    const mockRepo: any = {
      findById: vi.fn(async () => ({
        id: 'PRJ-TEST-001',
        isLocked: () => true, // Baseline locked
      })),
    }

    const useCase = new AdvanceProjectWorkflowUseCase({
      engine,
      projectRepo: mockRepo,
    })

    // 1. Draft -> ReviewPending
    const step1 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.REVIEW_PENDING,
      user: { id: 10, roles: ['ProjectOfficer'] },
      justification: 'Submitting finalized project boundary and estimate for Area GM review',
    })
    expect(step1.isSuccess).toBe(true)
    expect(step1.value!.toState).toBe(PROJECT_MASTER_STATES.REVIEW_PENDING)

    // 2. ReviewPending -> Approved (GM with tier.area_office)
    const step2 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.APPROVED,
      user: { id: 20, roles: ['GeneralManager'], permissions: ['tier.area_office'] },
      justification: 'Sanctioning project baseline approval following comprehensive review',
    })
    expect(step2.isSuccess).toBe(true)
    expect(step2.value!.toState).toBe(PROJECT_MASTER_STATES.APPROVED)

    // 3. Approved -> Active
    const step3 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.ACTIVE,
      user: { id: 10, roles: ['ProjectOfficer'] },
      justification: 'Activating operational mining boundary following administrative approval',
    })
    expect(step3.isSuccess).toBe(true)
    expect(step3.value!.toState).toBe(PROJECT_MASTER_STATES.ACTIVE)

    // 4. Active -> Closed
    const step4 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.CLOSED,
      user: { id: 20, roles: ['GeneralManager'] },
      justification: 'Project successfully completed and formally decommissioned and closed',
    })
    expect(step4.isSuccess).toBe(true)
    expect(step4.value!.toState).toBe(PROJECT_MASTER_STATES.CLOSED)
  })
})

describe('AdvancePossessionWorkflowUseCase (Module 5 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let engine: WorkflowSpineEngine

  // Valid closed boundary traverse: triangle with closure error ~ 0.00m
  const validClosedPillars: PillarCoordinate[] = [
    {
      pillar_id: 'P-01',
      sequence_no: 1,
      latitude: 23.751234,
      longitude: 86.951234,
      accuracy_meters: 1.2,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-02',
      sequence_no: 2,
      latitude: 23.755234,
      longitude: 86.951234,
      accuracy_meters: 1.5,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-03',
      sequence_no: 3,
      latitude: 23.755234,
      longitude: 86.956234,
      accuracy_meters: 2.0,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-04',
      sequence_no: 4,
      latitude: 23.751234,
      longitude: 86.951234, // Exactly closes to P-01
      accuracy_meters: 1.1,
      status: 'INSTALLED_INTACT',
    },
  ]

  // Pillars with excessive closure error (> 0.50m)
  const excessiveClosurePillars: PillarCoordinate[] = [
    {
      pillar_id: 'P-01',
      sequence_no: 1,
      latitude: 23.751234,
      longitude: 86.951234,
      accuracy_meters: 1.2,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-02',
      sequence_no: 2,
      latitude: 23.755234,
      longitude: 86.951234,
      accuracy_meters: 1.5,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-03',
      sequence_no: 3,
      latitude: 23.755234,
      longitude: 86.956234,
      accuracy_meters: 2.0,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-04',
      sequence_no: 4,
      latitude: 23.751300, // Misclosure distance > 7 meters from P-01
      longitude: 86.951300,
      accuracy_meters: 1.1,
      status: 'INSTALLED_INTACT',
    },
  ]

  // Pillars with poor GPS accuracy (> 3.0m)
  const poorAccuracyPillars: PillarCoordinate[] = [
    {
      pillar_id: 'P-01',
      sequence_no: 1,
      latitude: 23.751234,
      longitude: 86.951234,
      accuracy_meters: 4.5, // > 3.0m statutory limit
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-02',
      sequence_no: 2,
      latitude: 23.755234,
      longitude: 86.951234,
      accuracy_meters: 1.5,
      status: 'INSTALLED_INTACT',
    },
    {
      pillar_id: 'P-03',
      sequence_no: 3,
      latitude: 23.751234,
      longitude: 86.951234,
      accuracy_meters: 1.0,
      status: 'INSTALLED_INTACT',
    },
  ]

  let mockEventBus: { publish: any }

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('rejects GeodesicValidated if pillars array contains less than 3 points', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    // Seed process in PillarsErected
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.PILLARS_ERECTED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VALIDATE_GEODESIC',
      toState: POSSESSION_STATES.GEODESIC_VALIDATED,
      user: { id: 5, roles: ['Surveyor'] },
      justification: 'Validating boundary demarcation coordinates with insufficient pillar array',
      meta: { pillars: [validClosedPillars[0], validClosedPillars[1]] },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('NO_PILLARS_RECORDED')
  })

  it('rejects GeodesicValidated when closure error exceeds statutory 0.50m limit (DEC-35/BR-45)', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.PILLARS_ERECTED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VALIDATE_GEODESIC',
      toState: POSSESSION_STATES.GEODESIC_VALIDATED,
      user: { id: 5, roles: ['Surveyor'] },
      justification: 'Boundary traverse survey completed with substantial misclosure error',
      meta: { pillars: excessiveClosurePillars },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toMatch(/CLOSURE_ERROR_EXCEEDED|GEODESIC_VALIDATION_FAILED/)
  })

  it('rejects GeodesicValidated when GPS accuracy exceeds 3.0m threshold', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.PILLARS_ERECTED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VALIDATE_GEODESIC',
      toState: POSSESSION_STATES.GEODESIC_VALIDATED,
      user: { id: 5, roles: ['Surveyor'] },
      justification: 'Submitting boundary survey where pillar GPS accuracy exceeds 3 meters tolerance',
      meta: { pillars: poorAccuracyPillars },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('GEODESIC_VALIDATION_FAILED')
    expect(result.error).toContain('POOR_GPS_ACCURACY')
  })

  it('successfully transitions to GeodesicValidated when boundary closure <= 0.50m and accuracy <= 3.0m', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.PILLARS_ERECTED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VALIDATE_GEODESIC',
      toState: POSSESSION_STATES.GEODESIC_VALIDATED,
      user: { id: 5, roles: ['Surveyor'] },
      justification: 'Demarcation polygon verified with sub-50cm closure error and valid GPS precision',
      meta: { pillars: validClosedPillars },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(POSSESSION_STATES.GEODESIC_VALIDATED)
  })

  it('blocks SignedLocked if Form-IV dual statutory signatures are missing', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.SIGNED_PROJECT_OFFICER,
      },
    })

    // Collector not signed
    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'LOCK_POSSESSION',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: { id: 12, roles: ['ProjectOfficer'] },
      justification: 'Attempting to seal possession record without joint collector signature',
      meta: {
        manager_signed: true,
        collector_signed: false,
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('DUAL_SIGNATURES_REQUIRED')
  })

  it('blocks SignedLocked if active encroachments exist on parcel (BR-47)', async () => {
    const mockEncroachmentRepo: any = {
      findByProposalId: vi.fn(async () => [
        {
          encroachment_id: 'ENC-01',
          proposal_id: 'PROP-100',
          eviction_status: 'PP_ACT_NOTICE_1_SERVED', // Active encroachment!
        },
      ]),
    }

    const mockPossessionRepo: any = {
      findById: vi.fn(async () => ({
        possessionId: 'POSS-001',
        proposal_id: 'PROP-100',
        collector_signed: true,
        manager_signed: true,
      })),
    }

    const useCase = new AdvancePossessionWorkflowUseCase({
      engine,
      possessionRepo: mockPossessionRepo,
      encroachmentRepo: mockEncroachmentRepo,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.SIGNED_PROJECT_OFFICER,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'LOCK_POSSESSION',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: { id: 12, roles: ['ProjectOfficer'] },
      justification: 'Attempting possession lock while PP Act eviction proceedings are pending',
      meta: {
        collector_signed: true,
        manager_signed: true,
        proposalId: 'PROP-100',
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('ENCROACHMENT_ACTIVE_BLOCKER')
  })

  it('successfully locks possession when dual signatures present and zero active encroachments', async () => {
    const mockEncroachmentRepo: any = {
      findByProposalId: vi.fn(async () => [
        {
          encroachment_id: 'ENC-01',
          proposal_id: 'PROP-100',
          eviction_status: 'DEMOLISHED_VACATED', // Resolved!
        },
      ]),
    }

    const mockPossessionRepo: any = {
      findById: vi.fn(async () => ({
        possessionId: 'POSS-001',
        proposal_id: 'PROP-100',
        collector_signed: true,
        manager_signed: true,
      })),
    }

    const useCase = new AdvancePossessionWorkflowUseCase({
      engine,
      possessionRepo: mockPossessionRepo,
      encroachmentRepo: mockEncroachmentRepo,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.SIGNED_PROJECT_OFFICER,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'LOCK_POSSESSION',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: { id: 12, roles: ['ProjectOfficer'] },
      justification: 'Joint inspection signed by Collector and PO; parcel verified clear of encroachments',
      meta: {
        collector_signed: true,
        manager_signed: true,
        proposalId: 'PROP-100',
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(POSSESSION_STATES.SIGNED_LOCKED)
  })
})
