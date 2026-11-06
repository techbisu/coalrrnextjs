import { describe, it, expect, vi } from 'vitest'
import { GetNomineePoolDetailUseCase } from '@/application/use-cases/employment/GetNomineePoolDetailUseCase'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'

describe('GetNomineePoolDetailUseCase', () => {
  it('returns fail result when pool is not found', async () => {
    const mockRepo: Partial<INomineePoolRepository> = {
      findPoolDetail: vi.fn().mockResolvedValue(null),
    }

    const useCase = new GetNomineePoolDetailUseCase(mockRepo as INomineePoolRepository)
    const result = await useCase.execute({ id: 'non-existent-id' })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Nominee pool not found')
  })

  it('returns full detail DTO with contributing plots, PAF info, eligibility flags, and M10 application card data', async () => {
    const mockDetail = {
      pool_id: 'pool-uuid-1',
      nominee_pan_hash: 'panhash123',
      nominee_pan_last4: '1234',
      nominee_name: 'Sunil Kumar',
      proj_cd: 'PROJ-001',
      project_name: 'Sonepur Bazari Project',
      project: {
        projCd: 'PROJ-001',
        projNm: 'Sonepur Bazari Project',
      },
      relationship_with_landloser: 'Son',
      pooled_acreage: '2.5000',
      threshold_met: true,
      status: employmentConfig.poolStatuses.FORMING,
      entry_ts: BigInt(1701000000),
      threshold_met_ts: BigInt(1702000000),
      eligibility: {
        br1_clear: true,
        br1_message:
          'Nominee PAN verified: no prior job appointments or quota consumption found (BR-1 compliant)',
        br2_clear: true,
        br2_message:
          'All contributing plot shares cleared: no monetary exhaustion detected (BR-2 compliant)',
      },
      contributing_plots: [
        {
          contribution_id: 'contrib-1',
          plot_no: '101/A',
          khata_no: 'KH-45',
          mouza_name: 'Dharmpur',
          village_name: 'Dharmpur Village',
          share_acres: '1.5000',
          poss_status: 'COMPLETED',
          xor_exhausted: false,
          status: employmentConfig.contributionStatuses.ACTIVE,
        },
        {
          contribution_id: 'contrib-2',
          plot_no: '102/B',
          khata_no: 'KH-46',
          mouza_name: 'Dharmpur',
          village_name: 'Dharmpur Village',
          share_acres: '1.0000',
          poss_status: 'COMPLETED',
          xor_exhausted: false,
          status: employmentConfig.contributionStatuses.ACTIVE,
        },
      ],
      nominating_pafs: [
        {
          paf_id: 'PAF-001',
          family_head_name: 'Ramesh Kumar',
          village_name: 'Dharmpur Village',
          claim_code: 'CLM-001',
          claimant_name: 'Ramesh Kumar',
          relationship: 'Son',
        },
      ],
      application: [
        {
          application_id: 'app-uuid-1',
          application_code: 'EMP/PROJ-001/0001',
          state: employmentConfig.appStates.AREA_VERIFICATION,
          job_serial_code: 'JOB/PROJ-001/0001',
          job_serial_no: 1,
          entry_ts: BigInt(1703000000),
        },
      ],
    }

    const mockRepo: Partial<INomineePoolRepository> = {
      findPoolDetail: vi.fn().mockResolvedValue(mockDetail),
    }

    const useCase = new GetNomineePoolDetailUseCase(mockRepo as INomineePoolRepository)
    const result = await useCase.execute({ id: 'pool-uuid-1' })

    expect(result.isSuccess).toBe(true)
    const dto = result.value!

    expect(dto.pool_id).toBe('pool-uuid-1')
    expect(dto.nominee_name).toBe('Sunil Kumar')
    expect(dto.pooled_acreage).toBe('2.5000')
    expect(dto.threshold_met).toBe(true)
    expect(dto.status).toBe(employmentConfig.poolStatuses.APPLICATION_SUBMITTED)
    expect(dto.entry_ts).toBe(1701000000)
    expect(dto.threshold_met_ts).toBe(1702000000)

    expect(dto.eligibility.br1_clear).toBe(true)
    expect(dto.eligibility.br2_clear).toBe(true)

    expect(dto.contributing_plots).toHaveLength(2)
    expect(dto.contributing_plots[0]).toEqual({
      contribution_id: 'contrib-1',
      plot_no: '101/A',
      khata_no: 'KH-45',
      mouza_name: 'Dharmpur',
      village_name: 'Dharmpur Village',
      share_acres: '1.5000',
      poss_status: 'COMPLETED',
      xor_exhausted: false,
      status: 'ACTIVE',
    })

    expect(dto.nominating_pafs).toHaveLength(1)
    expect(dto.nominating_pafs[0]).toEqual({
      paf_id: 'PAF-001',
      family_head_name: 'Ramesh Kumar',
      village_name: 'Dharmpur Village',
      claim_code: 'CLM-001',
      claimant_name: 'Ramesh Kumar',
      relationship: 'Son',
    })

    expect(dto.application).toEqual({
      application_id: 'app-uuid-1',
      application_code: 'EMP/PROJ-001/0001',
      state: employmentConfig.appStates.AREA_VERIFICATION,
      job_serial_code: 'JOB/PROJ-001/0001',
      job_serial_no: 1,
      entry_ts: 1703000000,
    })
  })
})
