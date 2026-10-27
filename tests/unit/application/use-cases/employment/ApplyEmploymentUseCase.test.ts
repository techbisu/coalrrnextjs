import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApplyEmploymentUseCase } from '@/application/use-cases/employment/ApplyEmploymentUseCase'
import { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'

describe('ApplyEmploymentUseCase', () => {
  let useCase: ApplyEmploymentUseCase
  let mockRepo: Partial<IEmploymentRepository>

  beforeEach(() => {
    mockRepo = {
      createApplicationForPool: vi.fn(),
    }
    useCase = new ApplyEmploymentUseCase(mockRepo as IEmploymentRepository)
  })

  it('fails if pool_id is missing', async () => {
    const result = await useCase.execute({ pool_id: '', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('pool_id is required')
  })

  it('creates employment application successfully', async () => {
    const mockApp = {
      application_id: 'app-1',
      application_code: 'APP-101',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pool_id: 'pool-1',
      project_id: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'John Doe',
      state: 'SUBMITTED',
      entry_by: 'user-1',
    }
    vi.mocked(mockRepo.createApplicationForPool!).mockResolvedValue(mockApp)

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual(mockApp)
    expect(mockRepo.createApplicationForPool).toHaveBeenCalledWith('pool-1', 'user-1')
  })

  it('returns failure if repository throws', async () => {
    vi.mocked(mockRepo.createApplicationForPool!).mockRejectedValue(new Error('Pool not found'))

    const result = await useCase.execute({ pool_id: 'pool-1', actor_id: 'user-1' })
    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Pool not found')
  })
})
