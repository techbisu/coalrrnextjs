import { describe, it, expect, vi } from 'vitest'
import { VerifyPafUseCase } from '@/application/use-cases/paf/VerifyPafUseCase'
import { LockPafCensusUseCase } from '@/application/use-cases/paf/LockPafCensusUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/modules/paf/services/PafWorkflowService', () => ({
  pafWorkflowService: {
    verifyPaf: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
    lockPaf: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
    onPhaseTransitioned: vi.fn().mockResolvedValue(undefined)
  }
}))

describe('PafWorkflow', () => {
  it('VerifyPafUseCase updates census state to VERIFICATION', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({ 
        paf_id: 'PAF/TEST/0001', 
        census_state: 'FIELDSURVEY',
        pan_verified: true,
        assets: [] 
      }),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
      markPanVerified: vi.fn().mockResolvedValue(Ok(undefined))
    } as unknown as IPafFamilyRepository

    const useCase = new VerifyPafUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      pan_verified: true,
      comments: 'Looks good'
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.updateCensusState).toHaveBeenCalledWith('PAF/TEST/0001', 'VERIFICATION', '1')
  })

  it('LockPafCensusUseCase updates census state to LOCKED', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({ 
        paf_id: 'PAF/TEST/0001', 
        proposal_id: '123e4567-e89b-42d3-a456-426614174000',
        proj_cd: 'TEST',
        family_head_name: 'Test Head',
        pan_last4: '1234',
        census_state: 'VERIFICATION',
        pan_verified: true,
        assets: [] 
      }),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
      getActiveCard: vi.fn().mockResolvedValue(null),
      getActiveCardByPafId: vi.fn().mockResolvedValue(null),
      createCard: vi.fn().mockResolvedValue(Ok({ card_id: 'c1', card_no: 'PAF-CARD-1' })),
      supersedeCard: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new LockPafCensusUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      comments: 'Locking'
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.updateCensusState).toHaveBeenCalledWith('PAF/TEST/0001', 'LOCKED', '1')
  })
})
