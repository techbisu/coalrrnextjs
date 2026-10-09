import { describe, it, expect, vi } from 'vitest'
import { AddPafAssetUseCase } from '@/application/use-cases/paf/AddPafAssetUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

describe('PafAssets', () => {
  it('adds an asset row to a family', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({ 
        paf_id: 'PAF/TEST/0001', 
        census_state: 'INTAKE',
        assets: [] 
      }),
      addAsset: vi.fn().mockResolvedValue(Ok(undefined))
    } as unknown as IPafFamilyRepository

    const useCase = new AddPafAssetUseCase(mockRepo)
    
    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      asset_class: 'STRUCTURE',
      asset_type: 'PUCCA',
      schedule_id: 1,
      plot_no: '101/A',
      quantity: 1,
      unit: 'SQFT',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.addAsset).toHaveBeenCalled()
  })

  it('fails if family is locked', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({ 
        paf_id: 'PAF/TEST/0001', 
        census_state: 'LOCKED',
        assets: [] 
      }),
      addAsset: vi.fn().mockResolvedValue(Ok(undefined))
    } as unknown as IPafFamilyRepository

    const useCase = new AddPafAssetUseCase(mockRepo)
    
    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      asset_class: 'STRUCTURE',
      asset_type: 'PUCCA',
      schedule_id: 1,
      plot_no: '101/A',
      quantity: 1,
      unit: 'SQFT',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('paf.locked_no_edit')
  })

  it('fails if asset_type is OTHER and description is empty', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({ 
        paf_id: 'PAF/TEST/0001', 
        census_state: 'INTAKE',
        assets: [] 
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new AddPafAssetUseCase(mockRepo)
    
    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      asset_class: 'STRUCTURE',
      asset_type: 'OTHER',
      schedule_id: 1,
      plot_no: '101/A',
      quantity: 1,
      unit: 'EACH',
      description: '', // Empty
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('validation.description_required')
  })

  it('allows common type with empty description', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({ 
        paf_id: 'PAF/TEST/0001', 
        census_state: 'INTAKE',
        assets: [] 
      }),
      addAsset: vi.fn().mockResolvedValue(Ok(undefined))
    } as unknown as IPafFamilyRepository

    const useCase = new AddPafAssetUseCase(mockRepo)
    
    const result = await useCase.execute({
      paf_id: 'PAF/TEST/0001',
      actor_user_id: '1',
      asset_class: 'STRUCTURE',
      asset_type: 'PUCCA',
      schedule_id: 1,
      plot_no: '101/A',
      quantity: 1,
      unit: 'EACH',
      description: '', // Empty
    })

    expect(result.isSuccess).toBe(true)
  })
})
