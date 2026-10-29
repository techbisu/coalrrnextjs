import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'

describe('CheckApplicationGatesUseCase', () => {
  let useCase: CheckApplicationGatesUseCase
  let mockRepo: Partial<IEmploymentRepository>

  beforeEach(() => {
    mockRepo = {
      findApplicationById: vi.fn(),
      getProjectByCode: vi.fn(),
      getActiveFreezesForEntity: vi.fn(),
      getExistingJobConsumption: vi.fn(),
      countConsumedJobsForProject: vi.fn(),
      getUnpossessedPlots: vi.fn(),
    }
    useCase = new CheckApplicationGatesUseCase(mockRepo as IEmploymentRepository)
  })

  it('fails if application is not found', async () => {
    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(null)

    const result = await useCase.execute('app-missing')

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Application with ID app-missing not found')
  })

  it('evaluates all 8 gates successfully when application satisfies all conditions', async () => {
    const mockApp = {
      application_id: 'app-1',
      application_code: 'EMP/PRJ001/0001',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'Jane Doe',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000), // expired in past
      nominee_pool: {
        status: 'THRESHOLD_MET',
        pooled_acreage: 2.5,
        nominee_pool_contribution: [
          { status: 'ACTIVE', share_reg_id: 'srg-1' },
          { status: 'ACTIVE', share_reg_id: 'srg-2' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(mockApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: 'PRJ001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(10)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const result = await useCase.execute('app-1')

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val.application_id).toBe('app-1')
    expect(val.all_gates_passed).toBe(true)
    expect(val.can_appoint).toBe(true)
    expect(val.gates).toHaveLength(8)
    expect(val.gates.every((g) => g.status === 'PASSED' || g.status === 'NOT_APPLICABLE')).toBe(true)
  })

  it('flags Gate 1 as FAILED if pooled acreage is below threshold', async () => {
    const mockApp = {
      application_id: 'app-2',
      application_code: 'EMP/PRJ001/0002',
      pool_id: 'pool-2',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-2',
      nominee_name: 'John Doe',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: 'INCOMPLETE',
        pooled_acreage: 1.25,
        nominee_pool_contribution: [
          { status: 'ACTIVE', share_reg_id: 'srg-1' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(mockApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: 'PRJ001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(10)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const result = await useCase.execute('app-2')

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    const gate1 = result.value!.gates.find((g) => g.code === 'GATE_1_POOL_THRESHOLD')
    expect(gate1?.status).toBe('FAILED')
  })

  it('flags Gate 8 as FAILED when contributing plots have unpossessed land', async () => {
    const mockApp = {
      application_id: 'app-3',
      application_code: 'EMP/PRJ001/0003',
      pool_id: 'pool-3',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-3',
      nominee_name: 'Alice Doe',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: 'THRESHOLD_MET',
        pooled_acreage: 3.0,
        nominee_pool_contribution: [
          { status: 'ACTIVE', share_reg_id: 'srg-1' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(mockApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: 'PRJ001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(5)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([{ unpossessed: 1 }])

    const result = await useCase.execute('app-3')

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    const gate8 = result.value!.gates.find((g) => g.code === 'GATE_8_PATTA_POSSESSION')
    expect(gate8?.status).toBe('FAILED')
    expect(gate8?.message).toContain('Patta plot contribution has not completed physical possession')
  })
})
