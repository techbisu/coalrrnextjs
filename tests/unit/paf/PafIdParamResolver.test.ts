import { describe, it, expect, vi, beforeEach } from 'vitest'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'
import { Ok, Fail } from '@/core/result/Result'
import { GetPafFamilyUseCase } from '@/application/use-cases/paf/GetPafFamilyUseCase'
import { RemovePafMemberUseCase } from '@/application/use-cases/paf/RemovePafMemberUseCase'
import { UpdatePafMemberUseCase } from '@/application/use-cases/paf/UpdatePafMemberUseCase'
import { RemovePafAssetUseCase } from '@/application/use-cases/paf/RemovePafAssetUseCase'
import { UpdatePafAssetUseCase } from '@/application/use-cases/paf/UpdatePafAssetUseCase'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

describe('PafIdParamResolver & Post-Submission Member/Asset Editing (BR-36, DEC-11)', () => {
  const mockGetUseCase = {
    execute: vi.fn(),
  } as unknown as GetPafFamilyUseCase

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('resolvePafParam', () => {
    it('resolves valid 16-digit PAF ID with valid Verhoeff checksum without querying DB', async () => {
      const validId = '4101847293051640'
      const result = await resolvePafParam(validId, mockGetUseCase)

      expect(result.isSuccess).toBe(true)
      expect(result.value).toBe(validId)
      // Fast path: zero DB calls
      expect(mockGetUseCase.execute).not.toHaveBeenCalled()
    })

    it('strips spaces and hyphens from valid 16-digit PAF ID', async () => {
      const spaced = '4101 8472 9305 1640'
      const result = await resolvePafParam(spaced, mockGetUseCase)

      expect(result.isSuccess).toBe(true)
      expect(result.value).toBe('4101847293051640')
      expect(mockGetUseCase.execute).not.toHaveBeenCalled()
    })

    it('resolves 16-digit numeric PAF ID (such as seeded 4101847293051645) for route lookups', async () => {
      const seededId = '4101847293051645'
      const result = await resolvePafParam(seededId)

      expect(result.isSuccess).toBe(true)
      expect(result.value).toBe(seededId)
    })

    it('rejects invalid format strings (less or more than 16 digits, non-UUID)', async () => {
      const invalidId = '4101847293051'
      const result = await resolvePafParam(invalidId)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.paf_code_format')
    })

    it('rejects legacy slash format with unsupported format message', async () => {
      const legacyId = 'PAF/ECL/0001'
      const result = await resolvePafParam(legacyId, mockGetUseCase)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.paf_code_unsupported_format')
    })

    it('rejects empty or non-numeric input', async () => {
      const result = await resolvePafParam('', mockGetUseCase)
      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.paf_code_format')
    })
  })

  describe('RemovePafMemberUseCase', () => {
    const mockRepo: Partial<IPafFamilyRepository> = {
      findById: vi.fn(),
      removeMember: vi.fn(),
    }
    const useCase = new RemovePafMemberUseCase(mockRepo as IPafFamilyRepository)

    it('successfully removes an existing member when census state is FIELDSURVEY', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'FIELDSURVEY',
        members: [{ member_id: 'MEM-01', member_name: 'Savitri Sahoo' }],
      } as any)
      vi.mocked(mockRepo.removeMember!).mockResolvedValueOnce(Ok(undefined))

      const result = await useCase.execute({
        paf_id: '4101847293051640',
        member_id: 'MEM-01',
        actor_user_id: 'usr-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.removeMember).toHaveBeenCalledWith('MEM-01', 'usr-1')
    })

    it('rejects member removal when family is LOCKED', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'LOCKED',
        members: [{ member_id: 'MEM-01', member_name: 'Savitri Sahoo' }],
      } as any)

      const result = await useCase.execute({
        paf_id: '4101847293051640',
        member_id: 'MEM-01',
        actor_user_id: 'usr-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('paf.locked_no_edit')
      expect(mockRepo.removeMember).not.toHaveBeenCalled()
    })

    it('returns paf.member_not_found if member is not part of family', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'FIELDSURVEY',
        members: [{ member_id: 'MEM-01', member_name: 'Savitri Sahoo' }],
      } as any)

      const result = await useCase.execute({
        paf_id: '4101847293051640',
        member_id: 'MEM-99',
        actor_user_id: 'usr-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('paf.member_not_found')
    })
  })

  describe('UpdatePafMemberUseCase', () => {
    const mockRepo: Partial<IPafFamilyRepository> = {
      findById: vi.fn(),
      updateMember: vi.fn(),
    }
    const useCase = new UpdatePafMemberUseCase(mockRepo as IPafFamilyRepository)

    it('successfully updates an existing member before census lock', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'FIELDSURVEY',
        members: [{ member_id: 'MEM-01', member_name: 'Savitri Sahoo', relation: 'SPOUSE' }],
      } as any)
      vi.mocked(mockRepo.updateMember!).mockResolvedValueOnce(
        Ok({ member_id: 'MEM-01', member_name: 'Savitri Devi Sahoo' } as any)
      )

      const result = await useCase.execute({
        paf_id: '4101847293051640',
        member_id: 'MEM-01',
        patch: { member_name: 'Savitri Devi Sahoo' },
        actor_user_id: 'usr-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.updateMember).toHaveBeenCalledWith(
        'MEM-01',
        expect.objectContaining({ member_name: 'Savitri Devi Sahoo' })
      )
    })

    it('rejects member update when family is LOCKED', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'LOCKED',
        members: [{ member_id: 'MEM-01', member_name: 'Savitri Sahoo' }],
      } as any)

      const result = await useCase.execute({
        paf_id: '4101847293051640',
        member_id: 'MEM-01',
        patch: { member_name: 'Savitri Devi' },
        actor_user_id: 'usr-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('paf.locked_no_edit')
    })
  })

  describe('RemovePafAssetUseCase & UpdatePafAssetUseCase lifecycle', () => {
    const mockRepo: Partial<IPafFamilyRepository> = {
      findById: vi.fn(),
      removeAsset: vi.fn(),
      updateAsset: vi.fn(),
    }
    const removeUseCase = new RemovePafAssetUseCase(mockRepo as IPafFamilyRepository)
    const updateUseCase = new UpdatePafAssetUseCase(mockRepo as IPafFamilyRepository)

    it('removes asset successfully when census is in FIELDSURVEY', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'FIELDSURVEY',
        assets: [{ asset_id: 'AST-01', freeze_status: 'MATCH' }],
      } as any)
      vi.mocked(mockRepo.removeAsset!).mockResolvedValueOnce(Ok(undefined))

      const result = await removeUseCase.execute({
        paf_id: '4101847293051640',
        asset_id: 'AST-01',
        actor_user_id: 'usr-1',
        reason: 'Demolished',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.removeAsset).toHaveBeenCalled()
    })

    it('rejects asset removal when family is LOCKED', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'LOCKED',
        assets: [{ asset_id: 'AST-01', freeze_status: 'MATCH' }],
      } as any)

      const result = await removeUseCase.execute({
        paf_id: '4101847293051640',
        asset_id: 'AST-01',
        actor_user_id: 'usr-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('paf.locked_no_edit')
    })

    it('updates asset details successfully when census is in SUBMITTED', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        census_state: 'SUBMITTED',
        assets: [{ asset_id: 'AST-01', asset_class: 'STRUCTURE', quantity: 500, unit: 'SQFT' }],
      } as any)
      vi.mocked(mockRepo.updateAsset!).mockResolvedValueOnce(
        Ok({ asset_id: 'AST-01', description: 'Updated dwelling' } as any)
      )

      const result = await updateUseCase.execute({
        paf_id: '4101847293051640',
        asset_id: 'AST-01',
        patch: { description: 'Updated dwelling' },
        actor_user_id: 'usr-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.updateAsset).toHaveBeenCalledWith(
        'AST-01',
        expect.objectContaining({ description: 'Updated dwelling' })
      )
    })
  })

  describe('GetPafFamilyUseCase R&R Displaced Status Calculation (BR-46)', () => {
    const mockRepo: Partial<IPafFamilyRepository> = {
      findById: vi.fn(),
    }
    const getUseCase = new GetPafFamilyUseCase(mockRepo as IPafFamilyRepository)

    it('flags family as is_displaced = true when active residential structure is present', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        family_head_name: 'Ramesh Sahoo',
        pan_last4: '1234',
        pan_hash: 'secret-pan',
        assets: [
          {
            asset_id: 'AST-01',
            asset_class: 'STRUCTURE',
            asset_type: 'RESIDENTIAL',
            asset_state: 'ACTIVE',
          },
        ],
        members: [],
      } as any)

      const result = await getUseCase.execute({ paf_id: '4101847293051640' })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.is_displaced).toBe(true)
        expect((result.value as any).pan_hash).toBeUndefined()
      }
    })

    it('flags family as is_displaced = false when only agricultural land / trees are present', async () => {
      vi.mocked(mockRepo.findById!).mockResolvedValueOnce({
        paf_id: '4101847293051640',
        family_head_name: 'Kalyan Sen',
        pan_last4: '5678',
        pan_hash: 'secret-pan',
        assets: [
          {
            asset_id: 'AST-02',
            asset_class: 'TREE',
            asset_type: 'TIMBER',
            asset_state: 'ACTIVE',
          },
        ],
        members: [],
      } as any)

      const result = await getUseCase.execute({ paf_id: '4101847293051640' })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.is_displaced).toBe(false)
      }
    })
  })
})
