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
      getMonetaryExhaustedSharesForPool: vi.fn().mockResolvedValue([]),
    }
    useCase = new CheckApplicationGatesUseCase(mockRepo as IEmploymentRepository)
  })

  it('fails if application is not found', async () => {
    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(null)

    const result = await useCase.execute('app-missing')

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Application with ID app-missing not found')
  })

  it('evaluates all 9 gates successfully when application satisfies all conditions', async () => {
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
    vi.mocked(mockRepo.getMonetaryExhaustedSharesForPool!).mockResolvedValue([])

    const result = await useCase.execute('app-1')

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val.application_id).toBe('app-1')
    expect(val.all_gates_passed).toBe(true)
    expect(val.can_appoint).toBe(true)
    expect(val.gates).toHaveLength(9)
    expect(val.gates.every((g) => g.status === 'PASSED' || g.status === 'NOT_APPLICABLE')).toBe(true)
    const gate9 = val.gates.find((g) => g.code === 'GATE_9_MONETARY_NOT_EXHAUSTED')
    expect(gate9?.status).toBe('PASSED')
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

  it('flags Gate 9 as FAILED when a pledged share in the pool is monetarily exhausted (BR-02 XOR)', async () => {
    const mockApp = {
      application_id: 'app-xor-1',
      application_code: 'EMP/PRJ001/0004',
      pool_id: 'pool-xor-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-4',
      nominee_name: 'Ramesh Mondal',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: 'THRESHOLD_MET',
        pooled_acreage: 2.5,
        nominee_pool_contribution: [
          { status: 'ACTIVE', share_reg_id: 'SR-EXHAUSTED-1' },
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
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])
    vi.mocked(mockRepo.getMonetaryExhaustedSharesForPool!).mockResolvedValue([
      {
        share_reg_id: 'SR-EXHAUSTED-1',
        plot_no: '212',
        owner_name: 'Kamal Das',
        reason: 'LEDGER_AREA_EXHAUSTED_MONETARY',
      },
    ])

    const result = await useCase.execute('app-xor-1')

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    const gate9 = result.value!.gates.find((g) => g.code === 'GATE_9_MONETARY_NOT_EXHAUSTED')
    expect(gate9?.status).toBe('FAILED')
    expect(gate9?.message).toContain('BR-02 XOR')
    expect(gate9?.message).toContain('SR-EXHAUSTED-1')
  })

  it('passes Gate 9 when co-owner on same plot exhausted their share but this nominee share is not exhausted', async () => {
    const mockApp = {
      application_id: 'app-coowner-ok',
      application_code: 'EMP/PRJ001/0005',
      pool_id: 'pool-coowner-ok',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-5',
      nominee_name: 'Sita Devi',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: 'THRESHOLD_MET',
        pooled_acreage: 2.2,
        nominee_pool_contribution: [
          { status: 'ACTIVE', share_reg_id: 'SR-COOWNER-ELIGIBLE-2' },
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
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])
    vi.mocked(mockRepo.getMonetaryExhaustedSharesForPool!).mockResolvedValue([])

    const result = await useCase.execute('app-coowner-ok')

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(true)
    expect(result.value!.can_appoint).toBe(true)
    const gate9 = result.value!.gates.find((g) => g.code === 'GATE_9_MONETARY_NOT_EXHAUSTED')
    expect(gate9?.status).toBe('PASSED')
  })

  it('fails Gate 9 closed when pool_id is missing or repository throws', async () => {
    const mockApp = {
      application_id: 'app-xor-err',
      application_code: 'EMP/PRJ001/0006',
      pool_id: 'pool-xor-err',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-6',
      nominee_name: 'Err Nominee',
      nominee_gender: 'M',
      state: 'WEBSITE_PUBLICATION',
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: 'THRESHOLD_MET',
        pooled_acreage: 2.2,
        nominee_pool_contribution: [{ status: 'ACTIVE', share_reg_id: 'SR-1' }],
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
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])
    vi.mocked(mockRepo.getMonetaryExhaustedSharesForPool!).mockRejectedValue(
      new Error('DB connection lost')
    )

    const result = await useCase.execute('app-xor-err')

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    const gate9 = result.value!.gates.find((g) => g.code === 'GATE_9_MONETARY_NOT_EXHAUSTED')
    expect(gate9?.status).toBe('FAILED')
    expect(gate9?.message).toContain('BR-02 XOR verification failed: DB connection lost')
  })
})
