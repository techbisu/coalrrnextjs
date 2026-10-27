import { describe, it, expect, vi } from 'vitest'
import { ProjectSchema } from '@/shared/schemas/project.schema'
import { CreateProjectUseCase } from '@/application/use-cases/project/CreateProjectUseCase'
import { IProjectRepository } from '@/domain/entities/project'

describe('Project Quota Integer Overflow Guard', () => {
  it('should reject employment quota values exceeding 32-bit integer limit (2147483647) in schema', () => {
    const invalidInput = {
      proj_nm: 'Test Project',
      area_cd: 'AREA_01',
      sanctioned_employment_count: 4500000000,
    }

    const parseResult = ProjectSchema.safeParse(invalidInput)
    expect(parseResult.success).toBe(false)
    if (!parseResult.success) {
      const quotaIssue = parseResult.error.issues.find(
        (issue) => issue.path.includes('sanctioned_employment_count')
      )
      expect(quotaIssue).toBeDefined()
      expect(quotaIssue?.message).toBe('validation.project.employment_quota_max_limit')
    }
  })

  it('should reject employment quota exceeding 32-bit integer limit in CreateProjectUseCase', async () => {
    const mockRepo: IProjectRepository = {
      save: vi.fn(),
      findById: vi.fn(),
      findByName: vi.fn(),
      findByMineCode: vi.fn(),
      findAll: vi.fn(),
      delete: vi.fn(),
      exists: vi.fn(),
      updateProjectLocations: vi.fn(),
    } as any

    const useCase = new CreateProjectUseCase(mockRepo)
    const result = await useCase.execute({
      proj_nm: 'High Quota Project',
      area_cd: 'AREA_01',
      sanctioned_employment_count: 4500000000,
      user_id: 'usr_123',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('2,147,483,647')
    expect(mockRepo.save).not.toHaveBeenCalled()
  })

  it('should reject NaN, negative, and non-integer employment quota in CreateProjectUseCase', async () => {
    const mockRepo: IProjectRepository = {
      save: vi.fn(),
      findById: vi.fn(),
      findByName: vi.fn(),
      findByMineCode: vi.fn(),
      findAll: vi.fn(),
      delete: vi.fn(),
      exists: vi.fn(),
      updateProjectLocations: vi.fn(),
    } as any

    const useCase = new CreateProjectUseCase(mockRepo)

    // Negative quota
    const negResult = await useCase.execute({
      proj_nm: 'Negative Quota Project',
      area_cd: 'AREA_01',
      sanctioned_employment_count: -1,
      user_id: 'usr_123',
    })
    expect(negResult.isFailure).toBe(true)
    expect(String(negResult.error)).toContain('non-negative whole number of jobs')

    // Fractional quota
    const fracResult = await useCase.execute({
      proj_nm: 'Fractional Quota Project',
      area_cd: 'AREA_01',
      sanctioned_employment_count: 5.5,
      user_id: 'usr_123',
    })
    expect(fracResult.isFailure).toBe(true)
    expect(String(fracResult.error)).toContain('non-negative whole number of jobs')

    // NaN quota
    const nanResult = await useCase.execute({
      proj_nm: 'NaN Quota Project',
      area_cd: 'AREA_01',
      sanctioned_employment_count: 'invalid_number' as any,
      user_id: 'usr_123',
    })
    expect(nanResult.isFailure).toBe(true)
    expect(String(nanResult.error)).toContain('non-negative whole number of jobs')

    expect(mockRepo.save).not.toHaveBeenCalled()
  })
})
