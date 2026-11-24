import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NominateEmploymentUseCase } from '@/application/use-cases/employment/NominateEmploymentUseCase'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'

describe('NominateEmploymentUseCase', () => {
  let useCase: NominateEmploymentUseCase
  let mockRepo: Partial<INomineePoolRepository>

  beforeEach(() => {
    mockRepo = {
      nominateClaim: vi.fn(),
    }
    useCase = new NominateEmploymentUseCase(mockRepo as INomineePoolRepository)
  })

  it('fails if required fields are missing', async () => {
    const result = await useCase.execute({
      nominee_name: 'John Doe',
      claimId: 'claim-1',
      // missing nomineeHash and share_acres
    } as any)
    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('required')
  })

  it('fails if share_acres is <= 0', async () => {
    const result = await useCase.execute({
      nominee_pan_hash: 'HASH123',
      nominee_name: 'John Doe',
      claimId: 'claim-1',
      share_acres: '0',
    })
    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Share acres must be greater than 0')
  })

  it('nominates successfully when valid', async () => {
    const mockPool = { pool_id: 'pool-1', nominee_name: 'John Doe' }
    vi.mocked(mockRepo.nominateClaim!).mockResolvedValue(mockPool)

    const result = await useCase.execute({
      nominee_pan_hash: 'HASH123',
      nominee_name: 'John Doe',
      claimId: 'claim-1',
      share_acres: '2.5',
      relationship: 'SON',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual(mockPool)
    expect(mockRepo.nominateClaim).toHaveBeenCalled()
  })

  it('returns failure if repository throws', async () => {
    vi.mocked(mockRepo.nominateClaim!).mockRejectedValue(new Error('Pool contribution failed'))

    const result = await useCase.execute({
      nominee_pan_hash: 'HASH123',
      nominee_name: 'John Doe',
      claimId: 'claim-1',
      share_acres: '2.5',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Pool contribution failed')
  })
})
