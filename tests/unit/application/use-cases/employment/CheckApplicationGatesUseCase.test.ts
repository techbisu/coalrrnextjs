import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CheckApplicationGatesUseCase } from '@/application/use-cases/employment/CheckApplicationGatesUseCase'
import { employmentConfig } from '@/core/config/employment.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'

const ALL_MANDATORY_MILESTONES = [
  employmentConfig.milestoneCodes.SCREENING_COMMITTEE,
  employmentConfig.milestoneCodes.GAZETTE_PUBLICATION,
  employmentConfig.milestoneCodes.MEDICAL_FITNESS,
  employmentConfig.milestoneCodes.POLICE_VERIFICATION,
  employmentConfig.milestoneCodes.DIRECTOR_PERSONNEL,
  employmentConfig.milestoneCodes.CMD_SANCTION,
  employmentConfig.milestoneCodes.BOARD_RESOLUTION,
]

function makeMockTx(
  completedMilestones: readonly string[] = ALL_MANDATORY_MILESTONES,
  opts?: {
    activeContributions?: Array<{ id: string; status: string }>
    attachments?: Array<{ entity_id: string; file_id: string; file_record?: { tags?: string | null } | null }>
  }
) {
  const completedSet = new Set(completedMilestones)
  const activeContributions = opts?.activeContributions ?? [
    { id: 'contrib-1', status: employmentConfig.contributionStatuses.ACTIVE },
    { id: 'contrib-2', status: employmentConfig.contributionStatuses.ACTIVE },
  ]
  const attachments = opts?.attachments ?? [
    { entity_id: 'contrib-1', file_id: 'signed-form-a-1' },
    { entity_id: 'contrib-2', file_id: 'signed-form-a-2' },
  ]
  return {
    manual_milestone: {
      findFirst: vi.fn(async ({ where }: { where: { milestone_type: string } }) =>
        completedSet.has(where.milestone_type)
          ? { id: `ms-${where.milestone_type}`, milestone_type: where.milestone_type, outcome: 'COMPLETED' }
          : null
      ),
    },
    employment_nominee_pool_contribution: {
      findMany: vi.fn(async () => activeContributions),
    },
    file_attachment: {
      findMany: vi.fn(async ({ where }: any) => {
        const entityIds: string[] = where?.entity_id?.in ?? []
        return attachments.filter((a) => entityIds.includes(a.entity_id))
      }),
    },
  }
}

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

    const result = await useCase.execute({ applicationId: 'app-missing', tx: makeMockTx() })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Application with ID app-missing not found')
  })

  it('evaluates all 10 gates successfully when WEBSITE_PUBLICATION application satisfies all conditions', async () => {
    const mockApp = {
      application_id: 'app-1',
      application_code: 'EMP/PRJ001/0001',
      pool_id: 'pool-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'Jane Doe',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        pooled_acreage: 2.5,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'srg-1' },
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'srg-2' },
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

    const result = await useCase.execute({ applicationId: 'app-1', tx: makeMockTx() })

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val.application_id).toBe('app-1')
    expect(val.all_gates_passed).toBe(true)
    expect(val.can_appoint).toBe(true)
    expect(val.gates).toHaveLength(10)
    expect(val.gates.every((g) => g.status === 'PASSED' || g.status === 'NOT_APPLICABLE')).toBe(true)
    const gate9 = val.gates.find((g) => g.code === 'GATE_9_STATUTORY_MILESTONES')
    expect(gate9?.status).toBe('PASSED')
    const gate10 = val.gates.find((g) => g.code === 'GATE_10_FORM_A_UPLOADED')
    expect(gate10?.status).toBe('PASSED')
  })

  it('flags Gate 1 as FAILED if pooled acreage is below threshold or pool status is invalid', async () => {
    const mockApp = {
      application_id: 'app-2',
      application_code: 'EMP/PRJ001/0002',
      pool_id: 'pool-2',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-2',
      nominee_name: 'John Doe',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.FORMING,
        pooled_acreage: 1.25,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'srg-1' },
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

    const result = await useCase.execute({ applicationId: 'app-2', tx: makeMockTx() })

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
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        pooled_acreage: 3.0,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'srg-1' },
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

    const result = await useCase.execute({ applicationId: 'app-3', tx: makeMockTx() })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    const gate8 = result.value!.gates.find((g) => g.code === 'GATE_8_PATTA_POSSESSION')
    expect(gate8?.status).toBe('FAILED')
    expect(gate8?.message).toContain('Patta plot contribution has not completed physical possession')
  })

  it('flags Gate 9 as FAILED when mandatory statutory milestones are missing in WEBSITE_PUBLICATION', async () => {
    const mockApp = {
      application_id: 'app-ms-missing',
      application_code: 'EMP/PRJ001/0004',
      pool_id: 'pool-ms-1',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-4',
      nominee_name: 'Ramesh Mondal',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        pooled_acreage: 2.5,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'SR-1' },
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

    const partialTx = makeMockTx([
      employmentConfig.milestoneCodes.SCREENING_COMMITTEE,
      employmentConfig.milestoneCodes.GAZETTE_PUBLICATION,
    ])

    const result = await useCase.execute({ applicationId: 'app-ms-missing', tx: partialTx })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    const gate9 = result.value!.gates.find((g) => g.code === 'GATE_9_STATUTORY_MILESTONES')
    expect(gate9?.status).toBe('FAILED')
    expect(gate9?.message).toContain(employmentConfig.milestoneCodes.CMD_SANCTION)
    expect(gate9?.message).toContain(employmentConfig.milestoneCodes.BOARD_RESOLUTION)
  })

  it('fails Gate 9 closed when milestone lookup throws an error', async () => {
    const mockApp = {
      application_id: 'app-ms-err',
      application_code: 'EMP/PRJ001/0006',
      pool_id: 'pool-ms-err',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-6',
      nominee_name: 'Err Nominee',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        pooled_acreage: 2.2,
        nominee_pool_contribution: [{ status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'SR-1' }],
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

    const throwingTx = {
      manual_milestone: {
        findFirst: vi.fn().mockRejectedValue(new Error('DB connection lost')),
      },
    }

    const result = await useCase.execute({ applicationId: 'app-ms-err', tx: throwingTx })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    const gate9 = result.value!.gates.find((g) => g.code === 'GATE_9_STATUTORY_MILESTONES')
    expect(gate9?.status).toBe('FAILED')
    expect(gate9?.message).toContain('Statutory milestone verification failed: DB connection lost')
  })

  it('passes Gates 1, 2, 3, and 9 for an already-APPOINTED application inspection while keeping can_appoint === false', async () => {
    const appointedApp = {
      application_id: 'e1010003-0000-4000-8000-000000000001',
      application_code: 'EMP/19410141030001/0001',
      pool_id: 'e1010001-0000-4000-8000-000000000001',
      proj_cd: '19410141030001',
      nominee_pan_hash: 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122',
      nominee_name: 'Rajesh Sahoo',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.APPOINTED,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.CONSUMED,
        pooled_acreage: 2.25,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.CONSUMED, share_reg_id: 'SR-235D-4101-101' },
          { status: employmentConfig.contributionStatuses.CONSUMED, share_reg_id: 'SR-235D-4101-102' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(appointedApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: '19410141030001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(1)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const result = await useCase.execute({
      applicationId: 'e1010003-0000-4000-8000-000000000001',
      tx: makeMockTx(ALL_MANDATORY_MILESTONES, { activeContributions: [], attachments: [] }),
    })

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val.all_gates_passed).toBe(true)
    expect(val.can_appoint).toBe(false)
    expect(val.gates.find((g) => g.code === 'GATE_1_POOL_THRESHOLD')?.status).toBe('PASSED')
    expect(val.gates.find((g) => g.code === 'GATE_2_CONTRIBUTIONS_ACTIVE')?.status).toBe('PASSED')
    expect(val.gates.find((g) => g.code === 'GATE_3_APPLICATION_STATE')?.status).toBe('PASSED')
    expect(val.gates.find((g) => g.code === 'GATE_9_STATUTORY_MILESTONES')?.status).toBe('PASSED')
    expect(val.gates.find((g) => g.code === 'GATE_10_FORM_A_UPLOADED')?.status).toBe('PASSED')
    expect(val.blocking_reasons).toEqual([])
  })

  it('passes Gate 9 and Gate 10 on terminal APPOINTED inspection even for legacy rows without backfilled milestones while keeping can_appoint === false', async () => {
    const appointedApp = {
      application_id: 'e1010003-0000-4000-8000-000000000001',
      application_code: 'EMP/19410141030001/0001',
      pool_id: 'e1010001-0000-4000-8000-000000000001',
      proj_cd: '19410141030001',
      nominee_pan_hash: 'pan-appointed-legacy',
      nominee_name: 'Rajesh Sahoo',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.APPOINTED,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.CONSUMED,
        pooled_acreage: 2.25,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.CONSUMED, share_reg_id: 'SR-1' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(appointedApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: '19410141030001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(1)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const result = await useCase.execute({
      applicationId: 'e1010003-0000-4000-8000-000000000001',
      tx: makeMockTx([], { activeContributions: [], attachments: [] }),
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(true)
    expect(result.value!.can_appoint).toBe(false)
    expect(result.value!.gates.find((g) => g.code === 'GATE_9_STATUTORY_MILESTONES')?.status).toBe('PASSED')
    expect(result.value!.gates.find((g) => g.code === 'GATE_10_FORM_A_UPLOADED')?.status).toBe('PASSED')
  })

  it('still fails Gate 2 on APPOINTED inspection if any contribution is REVOKED', async () => {
    const appointedRevokedApp = {
      application_id: 'app-appointed-revoked',
      application_code: 'EMP/19410141030001/0002',
      pool_id: 'pool-rev',
      proj_cd: '19410141030001',
      nominee_pan_hash: 'pan-rev',
      nominee_name: 'Rajesh Sahoo',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.APPOINTED,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.CONSUMED,
        pooled_acreage: 2.25,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.CONSUMED, share_reg_id: 'SR-1' },
          { status: employmentConfig.contributionStatuses.REVOKED, share_reg_id: 'SR-2' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(appointedRevokedApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: '19410141030001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(1)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const result = await useCase.execute({
      applicationId: 'app-appointed-revoked',
      tx: makeMockTx(),
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    expect(result.value!.gates.find((g) => g.code === 'GATE_2_CONTRIBUTIONS_ACTIVE')?.status).toBe('FAILED')
  })

  it('enforces strict pre-appointment guard (FAILS Gates 1, 2, 3, and 9) when expectedState is explicitly provided', async () => {
    const appointedApp = {
      application_id: 'e1010003-0000-4000-8000-000000000001',
      application_code: 'EMP/19410141030001/0001',
      pool_id: 'e1010001-0000-4000-8000-000000000001',
      proj_cd: '19410141030001',
      nominee_pan_hash: 'pan-strict',
      nominee_name: 'Rajesh Sahoo',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.APPOINTED,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.CONSUMED,
        pooled_acreage: 2.25,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.CONSUMED, share_reg_id: 'SR-1' },
        ],
      },
    }

    vi.mocked(mockRepo.findApplicationById!).mockResolvedValue(appointedApp)
    vi.mocked(mockRepo.getProjectByCode!).mockResolvedValue({
      projCd: '19410141030001',
      totalEmpSanctioned: 50,
    })
    vi.mocked(mockRepo.getActiveFreezesForEntity!).mockResolvedValue([])
    vi.mocked(mockRepo.getExistingJobConsumption!).mockResolvedValue(null)
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(1)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const result = await useCase.execute({
      applicationId: 'e1010003-0000-4000-8000-000000000001',
      tx: makeMockTx([], { activeContributions: [], attachments: [] }),
      options: { expectedState: [EMPLOYMENT_STATES.WEBSITE_PUBLICATION] },
    })

    expect(result.isSuccess).toBe(true)
    const val = result.value!
    expect(val.all_gates_passed).toBe(false)
    expect(val.can_appoint).toBe(false)
    expect(val.gates.find((g) => g.code === 'GATE_1_POOL_THRESHOLD')?.status).toBe('FAILED')
    expect(val.gates.find((g) => g.code === 'GATE_2_CONTRIBUTIONS_ACTIVE')?.status).toBe('FAILED')
    expect(val.gates.find((g) => g.code === 'GATE_3_APPLICATION_STATE')?.status).toBe('FAILED')
    expect(val.gates.find((g) => g.code === 'GATE_9_STATUTORY_MILESTONES')?.status).toBe('FAILED')
    expect(val.gates.find((g) => g.code === 'GATE_10_FORM_A_UPLOADED')?.status).toBe('FAILED')
  })

  it('flags Gate 10 as FAILED when one of two active contributions is missing signed Form-A', async () => {
    const mockApp = {
      application_id: 'app-forma-partial',
      application_code: 'EMP/PRJ001/0010',
      pool_id: 'pool-forma-partial',
      proj_cd: 'PRJ001',
      nominee_pan_hash: 'pan-hash-10',
      nominee_name: 'Partial FormA',
      nominee_gender: employmentConfig.genders.MALE,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(1000000000),
      nominee_pool: {
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        pooled_acreage: 2.5,
        nominee_pool_contribution: [
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'srg-1' },
          { status: employmentConfig.contributionStatuses.ACTIVE, share_reg_id: 'srg-2' },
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
    vi.mocked(mockRepo.countConsumedJobsForProject!).mockResolvedValue(1)
    vi.mocked(mockRepo.getUnpossessedPlots!).mockResolvedValue([])

    const partialFormATx = makeMockTx(ALL_MANDATORY_MILESTONES, {
      activeContributions: [
        { id: 'contrib-1', status: employmentConfig.contributionStatuses.ACTIVE },
        { id: 'contrib-2', status: employmentConfig.contributionStatuses.ACTIVE },
      ],
      attachments: [
        { entity_id: 'contrib-1', file_id: 'signed-form-a-1' },
      ],
    })

    const result = await useCase.execute({ applicationId: 'app-forma-partial', tx: partialFormATx })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.all_gates_passed).toBe(false)
    expect(result.value!.can_appoint).toBe(false)
    const gate10 = result.value!.gates.find((g) => g.code === 'GATE_10_FORM_A_UPLOADED')
    expect(gate10?.status).toBe('FAILED')
    expect(result.value!.blocking_reasons).toContain('Gate 10: Signed Form-A missing for one or more active contributions')
  })
})
