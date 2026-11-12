import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LockPafCensusUseCase } from '@/application/use-cases/paf/LockPafCensusUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { EventBus } from '@/core/notifications/EventBus'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/modules/paf/services/PafWorkflowService', () => ({
  pafWorkflowService: {
    lockPaf: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
    onPhaseTransitioned: vi.fn().mockResolvedValue(undefined),
  },
}))

const VALID_PAF_ID = 'PAF/TEST/0001'
const PROPOSAL_ID = '123e4567-e89b-42d3-a456-426614174000'
const ACTOR_USER_ID = 'gm-user-1'

describe('LockPafCensusUseCase', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fails if family is not found', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue(null),
    } as unknown as IPafFamilyRepository

    const useCase = new LockPafCensusUseCase(mockRepo)
    const result = await useCase.execute({
      paf_id: 'PAF/NONEXISTENT/0001',
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.not_found')
  })

  it('fails if pan_verified is false or missing with paf.pan_verification_required', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({
        paf_id: VALID_PAF_ID,
        proposal_id: PROPOSAL_ID,
        proj_cd: 'TEST',
        census_state: 'VERIFICATION',
        pan_verified: false,
        assets: [],
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new LockPafCensusUseCase(mockRepo)
    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.pan_verification_required')
  })

  it('fails if any asset is FLAGGED without justification with paf.cannot_lock_with_unresolved_flagged_assets', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({
        paf_id: VALID_PAF_ID,
        proposal_id: PROPOSAL_ID,
        proj_cd: 'TEST',
        census_state: 'VERIFICATION',
        pan_verified: true,
        assets: [
          {
            asset_id: 'a1',
            asset_class: 'STRUCTURE',
            freeze_status: 'FLAGGED',
            justification: null, // No justification!
          },
        ],
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new LockPafCensusUseCase(mockRepo)
    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.cannot_lock_with_unresolved_flagged_assets')
  })

  it('fails if family is not in VERIFICATION state', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({
        paf_id: VALID_PAF_ID,
        proposal_id: PROPOSAL_ID,
        proj_cd: 'TEST',
        census_state: 'FIELDSURVEY', // Not in VERIFICATION!
        pan_verified: true,
        assets: [],
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new LockPafCensusUseCase(mockRepo)
    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.invalid_state_for_lock')
  })

  it('locks successfully when flagged asset has justification, generates FULL card, and publishes event', async () => {
    const familyDetail = {
      paf_id: VALID_PAF_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: 'TEST',
      family_head_name: 'Suresh Raina',
      pan_last4: '5678',
      census_state: 'VERIFICATION',
      pan_verified: true,
      assets: [
        {
          asset_id: 'a1',
          asset_class: 'STRUCTURE',
          freeze_status: 'FLAGGED',
          justification: 'Approved boundary shift signed by Area GM',
        },
      ],
      members: [],
    }

    const mockRepo = {
      findById: vi.fn().mockResolvedValue(familyDetail),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
      getActiveCard: vi.fn().mockResolvedValue(null),
      getActiveCardByPafId: vi.fn().mockResolvedValue(null),
      createCard: vi.fn().mockResolvedValue(
        Ok({
          card_id: 'card-uuid-full',
          paf_id: VALID_PAF_ID,
          card_no: 'PAF-CARD-TEST-0001-F-999',
        })
      ),
      supersedeCard: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const mockGenerateCardUseCase = {
      execute: vi.fn().mockResolvedValue(
        Ok({
          card_id: 'card-uuid-full',
          card_no: 'PAF-CARD-TEST-0001-F-999',
          version: 'FULL',
        })
      ),
    } as any

    const useCase = new LockPafCensusUseCase(mockRepo, mockGenerateCardUseCase)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: ACTOR_USER_ID,
      comments: 'All assets verified on ground and flags resolved',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.new_state).toBe('LOCKED')
    expect(result.value?.card_no).toBe('PAF-CARD-TEST-0001-F-999')

    // Verifications:
    expect(mockRepo.updateCensusState).toHaveBeenCalledWith(VALID_PAF_ID, 'LOCKED', ACTOR_USER_ID)
    expect(mockGenerateCardUseCase.execute).toHaveBeenCalledWith({
      paf_id: VALID_PAF_ID,
      version: 'FULL',
      actor_user_id: ACTOR_USER_ID,
    })
    expect(pafWorkflowService.lockPaf).toHaveBeenCalledWith(VALID_PAF_ID, ACTOR_USER_ID)
    expect(EventBus.publish).toHaveBeenCalledWith(
          expect.objectContaining({
            event_name: 'CENSUS_LOCKED',
            module: 'paf',
            entity_id: VALID_PAF_ID,
            user_id: ACTOR_USER_ID,
          })
        )
  })
})
