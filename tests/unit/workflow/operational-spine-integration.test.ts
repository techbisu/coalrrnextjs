/**
 * tests/unit/workflow/operational-spine-integration.test.ts
 *
 * Operational & Master Module Spine Integration Tests (Phase 7 Wave 3 + Plan 14.03):
 * - Project Master (MODULE_CODES.PROJECT_MASTER): baseline validation & role/tier authorization.
 * - Possession (MODULE_CODES.POSSESSION): canonical 7-state SOP §9 lifecycle
 *   (AWAITING_DISPATCH -> DISPATCHED -> CAPTURED -> GEOTAG_VERIFIED -> SIGNED_LOCKED
 *    + INCOMPLETE / REJECTED exception branches), geodesic boundary closure tolerance
 *   (<= 0.50m, DEC-35/BR-45), GPS accuracy (<= 3.0m), dual Form-IV joint signatures,
 *   and zero active encroachments via possession.record & possession.encroachment (BR-47).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ROLE_NAMES } from '@/core/config/rbac.config';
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
  const possessionRecords = new Map<string, any>()
  const encroachments: any[] = []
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
    record: {
      findUnique: vi.fn(async ({ where }: any) => {
        const rec = possessionRecords.get(where.possession_id)
        return rec ? { ...rec } : null
      }),
    },
    encroachment: {
      count: vi.fn(async ({ where }: any) => {
        return encroachments.filter((e) => {
          if (where?.proposal_id && e.proposal_id !== where.proposal_id) return false
          if (where?.eviction_status?.notIn && where.eviction_status.notIn.includes(e.eviction_status)) {
            return false
          }
          if (Array.isArray(where?.OR)) {
            const matchesOr = where.OR.some((clause: any) => {
              if (clause.schedule_id === null) return e.schedule_id == null
              if (Array.isArray(clause.schedule_id?.in)) {
                return clause.schedule_id.in.includes(e.schedule_id)
              }
              return false
            })
            if (!matchesOr) return false
          }
          return true
        }).length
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

  return { client, processes, possessionRecords, encroachments, actions }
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
      user: { id: 101, roles: [ROLE_NAMES.PROJECT_AGENT] },
      justification: 'Short comment',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('JUSTIFICATION_TOO_SHORT')
  })

  it('blocks transition to Approved if user lacks General Manager role or tier permissions', async () => {
    const useCase = new AdvanceProjectWorkflowUseCase({ engine })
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
        isLocked: () => false,
      })),
    }

    const useCase = new AdvanceProjectWorkflowUseCase({
      engine,
      projectRepo: mockRepo,
    })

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
      user: { id: 1, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER], permissions: ['tier.area_office'] },
      justification: 'Sanctioning project baseline approval following formal review',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('BASELINE_NOT_VALIDATED')
  })

  it('advances project through complete lifecycle with baseline lock and tier permissions', async () => {
    const mockRepo: any = {
      findById: vi.fn(async () => ({
        id: 'PRJ-TEST-001',
        isLocked: () => true,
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
      user: { id: 10, roles: [ROLE_NAMES.PROJECT_AGENT] },
      justification: 'Submitting finalized project boundary and estimate for Area GM review',
    })
    expect(step1.isSuccess).toBe(true)
    expect(step1.value!.toState).toBe(PROJECT_MASTER_STATES.REVIEW_PENDING)

    // 2. ReviewPending -> Approved (GM with tier.area_office)
    const step2 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.APPROVED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER], permissions: ['tier.area_office'] },
      justification: 'Sanctioning project baseline approval following comprehensive review',
    })
    expect(step2.isSuccess).toBe(true)
    expect(step2.value!.toState).toBe(PROJECT_MASTER_STATES.APPROVED)

    // 3. Approved -> Active
    const step3 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.ACTIVE,
      user: { id: 10, roles: [ROLE_NAMES.PROJECT_AGENT] },
      justification: 'Activating operational mining boundary following administrative approval',
    })
    expect(step3.isSuccess).toBe(true)
    expect(step3.value!.toState).toBe(PROJECT_MASTER_STATES.ACTIVE)

    // 4. Active -> Closed
    const step4 = await useCase.execute({
      projectId: 'PRJ-TEST-001',
      action: 'FORWARD',
      toState: PROJECT_MASTER_STATES.CLOSED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Project successfully completed and formally decommissioned and closed',
    })
    expect(step4.isSuccess).toBe(true)
    expect(step4.value!.toState).toBe(PROJECT_MASTER_STATES.CLOSED)
  })
})

describe('AdvancePossessionWorkflowUseCase (Module 5 Integration — 7-State SOP §9)', () => {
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

  it('rejects retired 9-state PascalCase states explicitly (SOP §9 7-state invariant)', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'SCHEDULE_SURVEY',
      toState: 'PendingSurvey',
      user: { id: 5, roles: ['Colliery Surveyor'], permissions: ['possession.dispatch'] },
      justification: 'Attempting deprecated 9-state transition which must be rejected',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('INVALID_POSSESSION_STATE')
  })

  it('rejects GEOTAG_VERIFIED if pillars array contains less than 3 points', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.CAPTURED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VERIFY_GEOTAG',
      toState: POSSESSION_STATES.GEOTAG_VERIFIED,
      user: {
        id: 5,
        roles: ['Colliery Surveyor'],
        permissions: ['possession.verify_geotag'],
      },
      justification: 'Validating boundary demarcation coordinates with insufficient pillar array',
      meta: { pillars: [validClosedPillars[0], validClosedPillars[1]] },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('NO_PILLARS_RECORDED')
  })

  it('rejects GEOTAG_VERIFIED when closure error exceeds statutory 0.50m limit (DEC-35/BR-45)', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.CAPTURED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VERIFY_GEOTAG',
      toState: POSSESSION_STATES.GEOTAG_VERIFIED,
      user: {
        id: 5,
        roles: ['Colliery Surveyor'],
        permissions: ['possession.verify_geotag'],
      },
      justification: 'Boundary traverse survey completed with substantial misclosure error',
      meta: { pillars: excessiveClosurePillars },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toMatch(/CLOSURE_ERROR_EXCEEDED|GEODESIC_VALIDATION_FAILED/)
  })

  it('rejects GEOTAG_VERIFIED when GPS accuracy exceeds 3.0m threshold', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.CAPTURED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VERIFY_GEOTAG',
      toState: POSSESSION_STATES.GEOTAG_VERIFIED,
      user: {
        id: 5,
        roles: ['Colliery Surveyor'],
        permissions: ['possession.verify_geotag'],
      },
      justification: 'Submitting boundary survey where pillar GPS accuracy exceeds 3 meters tolerance',
      meta: { pillars: poorAccuracyPillars },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('GEODESIC_VALIDATION_FAILED')
    expect(result.error).toContain('POOR_GPS_ACCURACY')
  })

  it('successfully transitions CAPTURED -> GEOTAG_VERIFIED when boundary closure <= 0.50m and accuracy <= 3.0m', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.CAPTURED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'VERIFY_GEOTAG',
      toState: POSSESSION_STATES.GEOTAG_VERIFIED,
      user: {
        id: 5,
        roles: ['Colliery Surveyor'],
        permissions: ['possession.verify_geotag'],
      },
      justification: 'Demarcation polygon verified with sub-50cm closure error and valid GPS precision',
      meta: { pillars: validClosedPillars },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(POSSESSION_STATES.GEOTAG_VERIFIED)
  })

  it('reads client.record (pillars, gps_trace, closure_error_meters, geofence_valid) cleanly in geodesicValidated guard', async () => {
    // Seed possession.record directly in mockPrisma (empty meta -> must query client.record.findUnique)
    mockPrisma.possessionRecords.set('POSS-DB-01', {
      possession_id: 'POSS-DB-01',
      proposal_id: 'PROP-DB-01',
      schedule_ids: [BigInt(11)],
      pillars: validClosedPillars,
      gps_trace: [],
      closure_error_meters: 0.0,
      geofence_valid: true,
    })

    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-DB-01',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.CAPTURED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-DB-01',
      action: 'VERIFY_GEOTAG',
      toState: POSSESSION_STATES.GEOTAG_VERIFIED,
      user: {
        id: 5,
        roles: ['Colliery Surveyor'],
        permissions: ['possession.verify_geotag'],
      },
      justification: 'Verifying geodesic coordinates directly from persisted possession.record pillars',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockPrisma.client.record.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { possession_id: 'POSS-DB-01' },
        select: expect.objectContaining({
          pillars: true,
          gps_trace: true,
          closure_error_meters: true,
          geofence_valid: true,
        }),
      })
    )
  })

  it('blocks SIGNED_LOCKED if Form-IV dual statutory signatures are missing', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-001',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.GEOTAG_VERIFIED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'SIGN_AND_LOCK',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: {
        id: 12,
        roles: ['Mine Manager'],
        permissions: ['possession.sign_manager'],
      },
      justification: 'Attempting to seal possession record without joint collector signature',
      meta: {
        manager_signed: true,
        collector_signed: false,
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('DUAL_SIGNATURES_REQUIRED')
  })

  it('blocks SIGNED_LOCKED if active encroachments exist on parcel in DB (BR-47)', async () => {
    mockPrisma.possessionRecords.set('POSS-ENC-DB', {
      possession_id: 'POSS-ENC-DB',
      proposal_id: 'PROP-ENC-100',
      schedule_ids: [BigInt(42)],
      pillars: validClosedPillars,
      gps_trace: [],
      closure_error_meters: 0.0,
      geofence_valid: true,
      collector_signed: true,
      manager_signed: true,
    })
    mockPrisma.encroachments.push({
      encroachment_id: 'ENC-DB-01',
      proposal_id: 'PROP-ENC-100',
      schedule_id: BigInt(42),
      eviction_status: 'PP_ACT_NOTICE_1_SERVED',
    })

    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-ENC-DB',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.GEOTAG_VERIFIED,
      },
    })

    // Empty meta encroachment flag -> zeroEncroachments guard MUST catch DB encroachment via client.encroachment.count
    const result = await useCase.execute({
      possessionId: 'POSS-ENC-DB',
      action: 'SIGN_AND_LOCK',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: {
        id: 12,
        roles: ['Mine Manager'],
        permissions: ['possession.sign_manager'],
      },
      justification: 'Attempting possession lock while DB PP Act eviction proceeding remains active',
      meta: {
        collector_signed: true,
        manager_signed: true,
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('BR-47')
    expect(mockPrisma.client.encroachment.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          proposal_id: 'PROP-ENC-100',
        }),
      })
    )
  })

  it('blocks SIGNED_LOCKED if active encroachments exist via repository (BR-47)', async () => {
    const mockEncroachmentRepo: any = {
      findByProposalId: vi.fn(async () => [
        {
          encroachment_id: 'ENC-01',
          proposal_id: 'PROP-100',
          eviction_status: 'PP_ACT_NOTICE_1_SERVED',
        },
      ]),
    }

    const mockPossessionRepo: any = {
      findById: vi.fn(async () => ({
        possession_id: 'POSS-001',
        proposal_id: 'PROP-100',
        pillars: validClosedPillars,
        geofence_valid: true,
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
        state: POSSESSION_STATES.GEOTAG_VERIFIED,
      },
    })

    const result = await useCase.execute({
      possessionId: 'POSS-001',
      action: 'SIGN_AND_LOCK',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: {
        id: 12,
        roles: ['Mine Manager'],
        permissions: ['possession.sign_manager'],
      },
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

  it('successfully executes full 7-state spine AWAITING_DISPATCH -> DISPATCHED -> CAPTURED -> GEOTAG_VERIFIED -> SIGNED_LOCKED', async () => {
    const mockEncroachmentRepo: any = {
      findByProposalId: vi.fn(async () => [
        {
          encroachment_id: 'ENC-01',
          proposal_id: 'PROP-100',
          eviction_status: 'DEMOLISHED_VACATED',
        },
      ]),
    }

    const mockPossessionRepo: any = {
      findById: vi.fn(async () => ({
        possession_id: 'POSS-FULL-01',
        proposal_id: 'PROP-100',
        pillars: validClosedPillars,
        geofence_valid: true,
        collector_signed: true,
        manager_signed: true,
      })),
    }

    const useCase = new AdvancePossessionWorkflowUseCase({
      engine,
      possessionRepo: mockPossessionRepo,
      encroachmentRepo: mockEncroachmentRepo,
    })

    // 1. AWAITING_DISPATCH -> DISPATCHED
    const s1 = await useCase.execute({
      possessionId: 'POSS-FULL-01',
      action: 'DISPATCH_TEAM',
      toState: POSSESSION_STATES.DISPATCHED,
      user: { id: 5, roles: ['Colliery Surveyor'], permissions: ['possession.dispatch'] },
      justification: 'Dispatching colliery demarcation survey team after unlock gate clearance',
    })
    expect(s1.isSuccess).toBe(true)
    expect(s1.value!.toState).toBe(POSSESSION_STATES.DISPATCHED)

    // 2. DISPATCHED -> CAPTURED
    const s2 = await useCase.execute({
      possessionId: 'POSS-FULL-01',
      action: 'SUBMIT_FIELD_CAPTURE',
      toState: POSSESSION_STATES.CAPTURED,
      user: { id: 8, roles: ['Field Officer'], permissions: ['possession.capture'] },
      justification: 'Field inspection completed with GPS trace, photographs, and demolished structure check',
    })
    expect(s2.isSuccess).toBe(true)
    expect(s2.value!.toState).toBe(POSSESSION_STATES.CAPTURED)

    // 3. CAPTURED -> GEOTAG_VERIFIED
    const s3 = await useCase.execute({
      possessionId: 'POSS-FULL-01',
      action: 'VERIFY_GEOTAG',
      toState: POSSESSION_STATES.GEOTAG_VERIFIED,
      user: { id: 5, roles: ['Colliery Surveyor'], permissions: ['possession.verify_geotag'] },
      justification: 'Boundary pillars verified within 0.50m closure tolerance and zero encroachments',
    })
    expect(s3.isSuccess).toBe(true)
    expect(s3.value!.toState).toBe(POSSESSION_STATES.GEOTAG_VERIFIED)

    // 4. GEOTAG_VERIFIED -> SIGNED_LOCKED
    const s4 = await useCase.execute({
      possessionId: 'POSS-FULL-01',
      action: 'SIGN_AND_LOCK',
      toState: POSSESSION_STATES.SIGNED_LOCKED,
      user: { id: 12, roles: ['Mine Manager'], permissions: ['possession.sign_manager'] },
      justification: 'Joint inspection signed by Collector and Mine Manager; parcel verified clear of encroachments',
      meta: {
        collector_signed: true,
        manager_signed: true,
        proposalId: 'PROP-100',
      },
    })
    expect(s4.isSuccess).toBe(true)
    expect(s4.value!.toState).toBe(POSSESSION_STATES.SIGNED_LOCKED)
  })

  it('supports SOP §9 INCOMPLETE and REJECTED exception branches and re-capture recovery loops', async () => {
    const useCase = new AdvancePossessionWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'POSSESSION',
        entity_id: 'POSS-BRANCH-01',
        flow_code: 'POSSESSION',
        state: POSSESSION_STATES.DISPATCHED,
      },
    })

    // DISPATCHED -> INCOMPLETE (standing structure)
    const incRes = await useCase.execute({
      possessionId: 'POSS-BRANCH-01',
      action: 'FLAG_INCOMPLETE',
      toState: POSSESSION_STATES.INCOMPLETE,
      user: { id: 8, roles: ['Field Officer'], permissions: ['possession.capture'] },
      justification: 'Dwelling structure still standing on parcel; family vacating within 14 days',
    })
    expect(incRes.isSuccess).toBe(true)
    expect(incRes.value!.toState).toBe(POSSESSION_STATES.INCOMPLETE)

    // INCOMPLETE -> CAPTURED (obstruction resolved)
    const recapIncRes = await useCase.execute({
      possessionId: 'POSS-BRANCH-01',
      action: 'RE_CAPTURE_FROM_INCOMPLETE',
      toState: POSSESSION_STATES.CAPTURED,
      user: { id: 8, roles: ['Field Officer'], permissions: ['possession.capture'] },
      justification: 'Standing dwelling demolished and fresh GPS capture uploaded for verification',
    })
    expect(recapIncRes.isSuccess).toBe(true)
    expect(recapIncRes.value!.toState).toBe(POSSESSION_STATES.CAPTURED)

    // CAPTURED -> REJECTED (geodesic closure failure)
    const rejRes = await useCase.execute({
      possessionId: 'POSS-BRANCH-01',
      action: 'REJECT_GEOTAG',
      toState: POSSESSION_STATES.REJECTED,
      user: { id: 5, roles: ['Colliery Surveyor'], permissions: ['possession.verify_geotag'] },
      justification: 'Geodesic misclosure exceeded 0.50m tolerance; returning for pillar re-survey',
    })
    expect(rejRes.isSuccess).toBe(true)
    expect(rejRes.value!.toState).toBe(POSSESSION_STATES.REJECTED)

    // REJECTED -> DISPATCHED (re-dispatch for full re-survey)
    const redispRes = await useCase.execute({
      possessionId: 'POSS-BRANCH-01',
      action: 'RE_CAPTURE_FROM_REJECTED',
      toState: POSSESSION_STATES.DISPATCHED,
      user: { id: 5, roles: ['Colliery Surveyor'], permissions: ['possession.dispatch'] },
      justification: 'Re-dispatching survey team with calibrated DGPS rover for boundary re-survey',
    })
    expect(redispRes.isSuccess).toBe(true)
    expect(redispRes.value!.toState).toBe(POSSESSION_STATES.DISPATCHED)
  })
})
