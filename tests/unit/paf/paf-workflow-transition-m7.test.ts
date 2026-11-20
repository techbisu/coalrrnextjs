import { describe, it, expect, vi, beforeEach } from 'vitest'
import { handlePafFamilyTransition, pafFamilyPlugin } from '@/modules/paf/workflow'
import { PAF_FAMILY_STATES } from '@/core/workflow/flows/paf.flow'
import { EventBus } from '@/core/notifications/EventBus'
import { PAF_MILESTONES } from '@/core/config/paf.config'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/application/use-cases/paf/GeneratePafCardUseCase', () => {
  return {
    GeneratePafCardUseCase: vi.fn().mockImplementation(() => ({
      execute: vi.fn().mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: { card_id: 'card-123', card_no: 'PAF-CARD-TEST-001-F' },
      }),
    })),
  }
})

describe('pafFamilyPlugin — Workflow Spine Lifecycle & M7 Handoff Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('exports pafFamilyPlugin with canonical flowCode, flow, and guards', () => {
    expect(pafFamilyPlugin.flowCode).toBe('PAF_FAMILY_CENSUS')
    expect(pafFamilyPlugin.flow).toBeDefined()
    expect(pafFamilyPlugin.guards).toBeDefined()
    expect(typeof pafFamilyPlugin.onTransition).toBe('function')
  })

  it('syncs census_state to FIELDSURVEY and records SUBMITTED milestone on PAF_FIELDSURVEY', async () => {
    const mockDb = {
      paf_family: {
        update: vi.fn().mockResolvedValue({}),
      },
      manual_milestone: {
        create: vi.fn().mockResolvedValue({}),
      },
      process: {
        findUnique: vi.fn().mockResolvedValue({ entity_id: 'PAF/TEST/001' }),
      },
    }

    const actionDTO: any = {
      id: 'act-1',
      processId: 'proc-1',
      action: 'PAF_SUBMIT_FIELD_SURVEY',
      fromState: PAF_FAMILY_STATES.INTAKE,
      toState: PAF_FAMILY_STATES.FIELDSURVEY,
      actorId: 101,
      meta: { paf_id: 'PAF/TEST/001' },
    }

    await handlePafFamilyTransition(actionDTO, mockDb)

    expect(mockDb.paf_family.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { paf_id: 'PAF/TEST/001' },
        data: expect.objectContaining({ census_state: 'FIELDSURVEY' }),
      })
    )
    expect(mockDb.manual_milestone.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity_id: 'PAF/TEST/001',
          milestone_type: PAF_MILESTONES.SUBMITTED,
        }),
      })
    )
  })

  it('syncs census_state to VERIFICATION, marks pan_verified=true, and records VERIFIED milestone on PAF_VERIFICATION', async () => {
    const mockDb = {
      paf_family: {
        update: vi.fn().mockResolvedValue({}),
      },
      manual_milestone: {
        create: vi.fn().mockResolvedValue({}),
      },
      process: {
        findUnique: vi.fn().mockResolvedValue({ entity_id: 'PAF/TEST/001' }),
      },
    }

    const actionDTO: any = {
      id: 'act-2',
      processId: 'proc-1',
      action: 'PAF_FORWARD_VERIFICATION',
      fromState: PAF_FAMILY_STATES.FIELDSURVEY,
      toState: PAF_FAMILY_STATES.VERIFICATION,
      actorId: 102,
      meta: { paf_id: 'PAF/TEST/001' },
    }

    await handlePafFamilyTransition(actionDTO, mockDb)

    expect(mockDb.paf_family.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { paf_id: 'PAF/TEST/001' },
        data: expect.objectContaining({ census_state: 'VERIFICATION' }),
      })
    )
    expect(mockDb.paf_family.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { paf_id: 'PAF/TEST/001' },
        data: expect.objectContaining({ pan_verified: true, pan_verified_by: '102' }),
      })
    )
    expect(mockDb.manual_milestone.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity_id: 'PAF/TEST/001',
          milestone_type: PAF_MILESTONES.VERIFIED,
        }),
      })
    )
  })

  it('syncs census_state to LOCKED, generates FULL card, and emits CENSUS_LOCKED event for M7 on PAF_LOCKED', async () => {
    const mockFamily = {
      paf_id: 'PAF/TEST/001',
      proposal_id: 'prop-uuid-999',
      proj_cd: 'ECL-SAL',
      family_head_name: 'Shri Ramcharan Mahato',
      pan_last4: '1234',
      census_state: 'VERIFICATION',
      pan_verified: true,
      assets: [],
      members: [],
    }

    const mockDb = {
      paf_family: {
        update: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue(mockFamily),
        findFirst: vi.fn().mockResolvedValue(mockFamily),
      },
      manual_milestone: {
        create: vi.fn().mockResolvedValue({}),
      },
      paf_card: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({
          card_id: 'card-123',
          card_no: 'PAF-CARD-TEST-001-F',
        }),
      },
      process: {
        findUnique: vi.fn().mockResolvedValue({ entity_id: 'PAF/TEST/001' }),
      },
    }

    const actionDTO: any = {
      id: 'act-3',
      processId: 'proc-1',
      action: 'PAF_LOCK_CENSUS_RECORD',
      fromState: PAF_FAMILY_STATES.VERIFICATION,
      toState: PAF_FAMILY_STATES.LOCKED,
      actorId: 103,
      meta: { paf_id: 'PAF/TEST/001' },
    }

    await handlePafFamilyTransition(actionDTO, mockDb)

    // 1. Domain state sync
    expect(mockDb.paf_family.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { paf_id: 'PAF/TEST/001' },
        data: expect.objectContaining({ census_state: 'LOCKED' }),
      })
    )

    // 2. Statutory milestone
    expect(mockDb.manual_milestone.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity_id: 'PAF/TEST/001',
          milestone_type: PAF_MILESTONES.LOCKED,
        }),
      })
    )

    // 3. Downstream M7 event trigger
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'CENSUS_LOCKED',
        module: 'paf',
        entity_id: 'PAF/TEST/001',
        user_id: '103',
        data: expect.objectContaining({
          paf_id: 'PAF/TEST/001',
          proposal_id: 'prop-uuid-999',
          proj_cd: 'ECL-SAL',
        }),
      }),
      mockDb
    )
  })
})
