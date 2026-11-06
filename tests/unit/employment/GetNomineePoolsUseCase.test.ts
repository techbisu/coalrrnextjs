import { describe, it, expect, vi } from 'vitest'
import { GetNomineePoolsUseCase } from '@/application/use-cases/employment/GetNomineePoolsUseCase'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'

describe('GetNomineePoolsUseCase', () => {
  it('returns empty array when no pools exist', async () => {
    const mockRepo: Partial<INomineePoolRepository> = {
      findAllPools: vi.fn().mockResolvedValue([]),
    }

    const useCase = new GetNomineePoolsUseCase(mockRepo as INomineePoolRepository)
    const result = await useCase.execute()

    expect(result.isSuccess).toBe(true)
    expect(result.value).toEqual([])
    expect(mockRepo.findAllPools).toHaveBeenCalledOnce()
  })

  it('formats pooled acreage, safely handles BigInt entry_ts, and derives THRESHOLD_MET when >= 2.0000 acres', async () => {
    const mockPools = [
      {
        pool_id: 'pool-uuid-1',
        nominee_pan_hash: 'panhash123',
        nominee_pan_last4: '1234',
        nominee_name: 'Rajesh Kumar',
        proj_cd: 'PROJ-001',
        project: {
          projCd: 'PROJ-001',
          projNm: 'Sonepur Bazari Project',
        },
        pooled_acreage: '2.4500',
        threshold_met: true,
        status: employmentConfig.poolStatuses.FORMING,
        entry_ts: BigInt(1700000000),
        application: [],
        _count: {
          nominee_pool_contribution: 3,
        },
      },
    ]

    const mockRepo: Partial<INomineePoolRepository> = {
      findAllPools: vi.fn().mockResolvedValue(mockPools),
    }

    const useCase = new GetNomineePoolsUseCase(mockRepo as INomineePoolRepository)
    const result = await useCase.execute()

    expect(result.isSuccess).toBe(true)
    const value = result.value
    expect(value).toHaveLength(1)
    expect(value![0]).toEqual({
      pool_id: 'pool-uuid-1',
      nominee_pan_hash: 'panhash123',
      nominee_pan_last4: '1234',
      nominee_name: 'Rajesh Kumar',
      proj_cd: 'PROJ-001',
      project_name: 'Sonepur Bazari Project',
      pooled_acreage: '2.4500',
      threshold_met: true,
      status: employmentConfig.poolStatuses.THRESHOLD_MET,
      contribution_count: 3,
      application: null,
      entry_ts: 1700000000,
    })
    expect(typeof value![0].entry_ts).toBe('number')
  })

  it('derives APPLICATION_SUBMITTED when linked application exists and maps application details', async () => {
    const mockPools = [
      {
        pool_id: 'pool-uuid-2',
        nominee_pan_hash: 'panhash456',
        nominee_pan_last4: '5678',
        nominee_name: 'Amit Sharma',
        proj_cd: 'PROJ-002',
        project: {
          projCd: 'PROJ-002',
          projNm: 'Jhanjra Colliery Project',
        },
        pooled_acreage: '2.1000',
        threshold_met: true,
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        entry_ts: BigInt(1705000000),
        application: [
          {
            application_id: 'app-uuid-1',
            application_code: 'EMP/PROJ-002/0001',
            state: employmentConfig.appStates.FORM_V_SUBMITTED,
            job_serial_code: 'JOB/PROJ-002/0001',
            job_serial_no: 1,
          },
        ],
        _count: {
          nominee_pool_contribution: 2,
        },
      },
    ]

    const mockRepo: Partial<INomineePoolRepository> = {
      findAllPools: vi.fn().mockResolvedValue(mockPools),
    }

    const useCase = new GetNomineePoolsUseCase(mockRepo as INomineePoolRepository)
    const result = await useCase.execute()

    expect(result.isSuccess).toBe(true)
    const value = result.value
    expect(value).toHaveLength(1)
    expect(value![0].status).toBe(employmentConfig.poolStatuses.APPLICATION_SUBMITTED)
    expect(value![0].application).toEqual({
      application_id: 'app-uuid-1',
      application_code: 'EMP/PROJ-002/0001',
      state: employmentConfig.appStates.FORM_V_SUBMITTED,
      job_serial_code: 'JOB/PROJ-002/0001',
    })
  })
})
