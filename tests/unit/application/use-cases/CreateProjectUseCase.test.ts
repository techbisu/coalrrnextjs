/**
 * Create Project Use Case Tests - Application layer unit tests.
 * Tests orchestration logic, atomic code allocation, duplicate guards, and persistence.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CreateProjectUseCase } from '@/application/use-cases/project/CreateProjectUseCase'
import { IProjectRepository, DuplicateProjectException } from '@/domain/entities/project'

// Mock EventBus and AuditQueue
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(),
  }
}))
vi.mock('@/core/audit/services/AuditQueue', () => ({
  AuditQueue: {
    push: vi.fn(),
  }
}))
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  }
}))

// Mock repository
class MockProjectRepository implements IProjectRepository {
  findById = vi.fn()
  findByEclProjCd = vi.fn().mockResolvedValue(null)
  findAll = vi.fn()
  findByName = vi.fn()
  findByMineCode = vi.fn()
  previewProjectCodes = vi.fn().mockResolvedValue({
    proj_cd: '19410141030001',
    ecl_proj_cd: 'ECL/4101/4103/0001',
    state_lgd: 19,
    serial: '0001',
  })
  generateEclProjCd = vi.fn().mockResolvedValue('ECL/TEST/0001')
  generateProjectCodes = vi.fn().mockResolvedValue({
    proj_cd: '19410141030001',
    ecl_proj_cd: 'ECL/4101/4103/0001',
    state_lgd: 19,
    serial: '0001',
  })
  create = vi.fn().mockResolvedValue(undefined)
  save = vi.fn()
  delete = vi.fn()
  exists = vi.fn().mockResolvedValue(false)
  lock = vi.fn()
  updateProjectLocations = vi.fn()
  syncProjectDocuments = vi.fn()
  approveFormXXII = vi.fn()
  updateBoundary = vi.fn()
}

describe('CreateProjectUseCase', () => {
  let useCase: CreateProjectUseCase
  let mockRepository: MockProjectRepository

  beforeEach(() => {
    mockRepository = new MockProjectRepository()
    useCase = new CreateProjectUseCase(mockRepository)
  })

  it('should create a valid project via create() and not save()', async () => {
    const request = {
      name: 'Test Colliery Project',
      area_cd: '4101',
      mine_cds: ['4103'],
      total_land_limit_acres: 1000,
      land_budget: 2500000,
      rr_budget: 2500000,
      total_budget_ceiling: 5000000,
      total_employment_quota: 100,
      user_id: 'user-123',
    }

    const result = await useCase.execute(request)

    expect(result.isSuccess).toBe(true)
    expect(result.value?.name).toBe('Test Colliery Project')
    expect(result.value?.ecl_proj_cd).toBe('ECL/4101/4103/0001')
    expect(result.value?.message).toContain('created successfully')
    expect(mockRepository.create).toHaveBeenCalledTimes(1)
    expect(mockRepository.save).not.toHaveBeenCalled()
  })

  it('should fail with validation errors without burning sequences', async () => {
    const request = {
      name: '', // Invalid
      mine_cds: ['TCL001'],
      total_land_limit_acres: -100, // Invalid
      land_budget: 2500000,
      rr_budget: 2500000,
      total_budget_ceiling: 5000000,
      total_employment_quota: 100,
      user_id: 'user-123',
    }

    const result = await useCase.execute(request)

    expect(result.isFailure).toBe(true)
    expect(result.error).toBeTruthy()
    expect(mockRepository.generateProjectCodes).not.toHaveBeenCalled()
    expect(mockRepository.create).not.toHaveBeenCalled()
    expect(mockRepository.save).not.toHaveBeenCalled()
  })

  it('should persist the project through repository create() with generated sequential codes', async () => {
    mockRepository.generateProjectCodes.mockResolvedValueOnce({
      proj_cd: '19410141030002',
      ecl_proj_cd: 'ECL/4101/4103/0002',
      state_lgd: 19,
      serial: '0002',
    })

    const request = {
      name: 'Test Project 2',
      area_cd: '4101',
      mine_cds: ['4103'],
      total_land_limit_acres: 1000,
      land_budget: 2500000,
      rr_budget: 2500000,
      total_budget_ceiling: 5000000,
      total_employment_quota: 100,
      user_id: 'user-123',
    }

    const result = await useCase.execute(request)

    expect(result.isSuccess).toBe(true)
    expect(mockRepository.generateProjectCodes).toHaveBeenCalledWith('4101', '4103', undefined)
    expect(mockRepository.create).toHaveBeenCalledTimes(1)
    expect(mockRepository.save).not.toHaveBeenCalled()
    const createdProject = mockRepository.create.mock.calls[0][0]
    expect(createdProject.id).toBe('19410141030002')
    expect(createdProject.eclProjCd).toBe('ECL/4101/4103/0002')
    expect(createdProject.name).toBe('Test Project 2')
    expect(createdProject.mineCds).toEqual(['4103'])
  })

  it('should reject duplicate explicit proj_cd without overwriting existing project', async () => {
    mockRepository.exists.mockResolvedValueOnce(true)

    const result = await useCase.execute({
      proj_cd: '19410141030001',
      ecl_proj_cd: 'ECL/4101/4103/0001',
      proj_nm: 'Duplicate Project',
      area_cd: '4101',
      mine_cd: '4103',
      total_land_limit_acres: 100,
      user_id: 'user-123',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBeInstanceOf(DuplicateProjectException)
    expect((result.error as DuplicateProjectException).code).toBe('DUPLICATE_PROJECT_CODE')
    expect(mockRepository.create).not.toHaveBeenCalled()
    expect(mockRepository.save).not.toHaveBeenCalled()
  })

  it('should reject duplicate explicit ecl_proj_cd without overwriting existing project', async () => {
    mockRepository.exists.mockResolvedValueOnce(false)
    mockRepository.findByEclProjCd.mockResolvedValueOnce({ id: '19410141030001' } as any)

    const result = await useCase.execute({
      proj_cd: '19410141030099',
      ecl_proj_cd: 'ECL/4101/4103/0001',
      proj_nm: 'Duplicate ECL Code Project',
      area_cd: '4101',
      mine_cd: '4103',
      total_land_limit_acres: 100,
      user_id: 'user-123',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBeInstanceOf(DuplicateProjectException)
    expect((result.error as DuplicateProjectException).code).toBe('DUPLICATE_ECL_PROJECT_CODE')
    expect(mockRepository.create).not.toHaveBeenCalled()
    expect(mockRepository.save).not.toHaveBeenCalled()
  })

  it('should map Prisma P2002 unique violation to DuplicateProjectException', async () => {
    mockRepository.create.mockRejectedValueOnce({ code: 'P2002' })

    const result = await useCase.execute({
      name: 'Concurrent Project',
      area_cd: '4101',
      mine_cds: ['4103'],
      total_land_limit_acres: 100,
      user_id: 'user-123',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBeInstanceOf(DuplicateProjectException)
  })

  it('should handle repository errors', async () => {
    mockRepository.create.mockRejectedValue(new Error('Database error'))

    const request = {
      name: 'Test Project',
      mine_cds: ['TCL001'],
      total_land_limit_acres: 1000,
      land_budget: 2500000,
      rr_budget: 2500000,
      total_budget_ceiling: 5000000,
      total_employment_quota: 100,
      user_id: 'user-123',
    }

    const result = await useCase.execute(request)
    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('Database error')
  })
})
