import { describe, it, expect, vi } from 'vitest'
import { SavePafDraftUseCase } from '@/application/use-cases/paf/SavePafDraftUseCase'
import { Ok } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

describe('PafDraftResumeWorkflow', () => {
  it('updates draft state correctly', async () => {
    const mockRepo = {
      saveDraft: vi.fn().mockResolvedValue(Ok(undefined))
    } as unknown as IPafFamilyRepository

    const useCase = new SavePafDraftUseCase(mockRepo)
    
    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      step1: { family_head_name: 'John Doe', category: 'LANDOWNER' }
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.saveDraft).toHaveBeenCalledWith(
      'PAF/TEST/0001',
      expect.objectContaining({ family_head_name: 'John Doe', category: 'LANDOWNER' })
    )
  })
})
