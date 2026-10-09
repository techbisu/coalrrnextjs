import { describe, it, expect, vi } from 'vitest'
import { ListPafFamiliesUseCase } from '@/application/use-cases/paf/ListPafFamiliesUseCase'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

describe('ListPafFamiliesUseCase', () => {
  it('lists families scoped by proposal_id when provided', async () => {
    const mockRepo = {
      listByProposal: vi.fn().mockResolvedValue({
        items: [
          {
            paf_id: 'PAF/001',
            proposal_id: '123e4567-e89b-42d3-a456-426614174000',
            proj_cd: 'PROJ-1',
            family_head_name: 'Head 1',
            pan_last4: '1234',
            pan_verified: true,
            category: 'TITLEHOLDER',
            census_state: 'DRAFT',
            entry_ts: BigInt(1000),
            asset_count: 1,
            member_count: 2,
          },
        ],
        total: 1,
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new ListPafFamiliesUseCase(mockRepo)
    const result = await useCase.execute({
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      page: 1,
      page_size: 10,
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.items).toHaveLength(1)
    expect(result.value?.total).toBe(1)
    expect(mockRepo.listByProposal).toHaveBeenCalledWith(
      '123e4567-e89b-42d3-a456-426614174000',
      1,
      10
    )
  })

  it('lists all families when proposal_id is omitted', async () => {
    const mockRepo = {
      listByProposal: vi.fn().mockResolvedValue({
        items: [],
        total: 0,
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new ListPafFamiliesUseCase(mockRepo)
    const result = await useCase.execute({})

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.listByProposal).toHaveBeenCalledWith(undefined, 1, 25)
  })

  it('passes census_state and search options to repository and returns stats', async () => {
    const mockStats = {
      total: 10,
      verified: 4,
      locked: 3,
      pending: 3,
    }

    const mockRepo = {
      listByProposal: vi.fn().mockResolvedValue({
        items: [
          {
            paf_id: 'PAF/001',
            proposal_id: '123e4567-e89b-42d3-a456-426614174000',
            proj_cd: 'PROJ-1',
            family_head_name: 'Head 1',
            pan_last4: '1234',
            pan_verified: true,
            category: 'LANDOWNER',
            census_state: 'VERIFIED',
            entry_ts: BigInt(1000),
            asset_count: 1,
            member_count: 2,
          },
        ],
        total: 1,
        stats: mockStats,
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new ListPafFamiliesUseCase(mockRepo)
    const result = await useCase.execute({
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      census_state: 'VERIFIED',
      search: 'Head 1',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.stats).toEqual(mockStats)
    expect(mockRepo.listByProposal).toHaveBeenCalledWith(
      '123e4567-e89b-42d3-a456-426614174000',
      1,
      25,
      { censusState: 'VERIFIED', search: 'Head 1' }
    )
  })
})

