import { describe, it, expect, vi } from 'vitest'
import { Step3Schema, StructureAssetSchema, PafAssetSchema } from '@/shared/schemas/paf.schema'
import { SavePafDraftUseCase } from '@/application/use-cases/paf/SavePafDraftUseCase'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { Ok } from '@/core/result/Result'

describe('PAF Structure Photo & Asset Document Persistence', () => {
  it('validates StructureAssetSchema with photo_file_id and dimensions', () => {
    const input = {
      asset_id: 'ast-uuid-1',
      asset_class: 'STRUCTURE' as const,
      asset_type: 'RESIDENTIAL',
      schedule_id: 101,
      plot_no: '45/B',
      quantity: 1,
      unit: 'SQFT',
      photo_file_id: 'file-uuid-structure-photo-456',
      dimensions: {
        length_ft: 30,
        width_ft: 20,
        plinth_area_sqft: 600,
        photo_file_id: 'file-uuid-structure-photo-456',
      },
    }

    const result = StructureAssetSchema.safeParse(input)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.photo_file_id).toBe('file-uuid-structure-photo-456')
      expect(result.data.dimensions?.photo_file_id).toBe('file-uuid-structure-photo-456')
    }
  })

  it('validates Step3Schema containing multiple assets with photo uploads', () => {
    const input = {
      assets: [
        {
          asset_id: 'ast-1',
          asset_class: 'STRUCTURE' as const,
          asset_type: 'PUCCA_HOUSE',
          schedule_id: 201,
          plot_no: '102',
          quantity: 1,
          unit: 'SQFT',
          photo_file_id: 'photo-file-id-1',
          dimensions: {
            length_ft: 25,
            width_ft: 15,
            plinth_area_sqft: 375,
            photo_file_id: 'photo-file-id-1',
          },
        },
        {
          asset_id: 'ast-2',
          asset_class: 'TREE' as const,
          asset_type: 'MANGO',
          schedule_id: 201,
          plot_no: '102',
          quantity: 5,
          unit: 'EACH',
          photo_file_id: 'photo-file-id-2',
        },
      ],
    }

    const result = Step3Schema.safeParse(input)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.assets).toHaveLength(2)
      expect(result.data.assets[0].photo_file_id).toBe('photo-file-id-1')
      expect(result.data.assets[1].photo_file_id).toBe('photo-file-id-2')
    }
  })

  it('SavePafDraftUseCase maps photo_file_id into dimensions and persists assets', async () => {
    const savedAssets: any[] = []
    const mockRepo: Partial<IPafFamilyRepository> = {
      saveAssets: vi.fn().mockImplementation(async (_pafId, assets) => {
        savedAssets.push(...assets)
        return Ok(undefined)
      }),
      saveDraft: vi.fn().mockResolvedValue(Ok(undefined)),
      findById: vi.fn().mockResolvedValue({
        paf_id: 'PAF/TEST/001',
        socioeconomic: {},
        assets: [],
      } as any),
    }

    const useCase = new SavePafDraftUseCase(mockRepo as IPafFamilyRepository)

    const result = await useCase.execute({
      paf_id: 'PAF/TEST/001',
      actor_user_id: 'usr-officer-99',
      step3: {
        assets: [
          {
            asset_id: 'ast-uuid-structure-1',
            asset_class: 'STRUCTURE',
            asset_type: 'RESIDENTIAL_HOUSE',
            schedule_id: 501,
            plot_no: '88/A',
            quantity: 1,
            unit: 'SQFT',
            photo_file_id: 'file-photo-struct-99',
            dimensions: {
              length_ft: 40,
              width_ft: 25,
              plinth_area_sqft: 1000,
            },
          },
        ],
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.saveAssets).toHaveBeenCalledTimes(1)
    expect(savedAssets).toHaveLength(1)
    expect(savedAssets[0].asset_id).toBe('ast-uuid-structure-1')
    expect(savedAssets[0].dimensions?.photo_file_id).toBe('file-photo-struct-99')
  })
})
