import { describe, it, expect, vi } from 'vitest'
import { VerifyPafUseCase } from '@/application/use-cases/paf/VerifyPafUseCase'
import { LockPafCensusUseCase } from '@/application/use-cases/paf/LockPafCensusUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

vi.mock('@/modules/paf/services/PafWorkflowService', () => ({
  pafWorkflowService: {
    verifyPaf: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined }),
    lockPaf: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: undefined })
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
        census_state: 'VERIFICATION',
        assets: [] 
      }),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined))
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
