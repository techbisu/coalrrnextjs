import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetProposalsUseCase } from '@/application/use-cases/proposal/GetProposalsUseCase'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'
import { IProjectRepository } from '@/domain/entities/project'

describe('GetProposalsUseCase', () => {
  let useCase: GetProposalsUseCase
  let mockProposalRepo: any
  let mockProjectRepo: any

  beforeEach(() => {
    vi.clearAllMocks()
    mockProposalRepo = {
      getAllProposals: vi.fn(),
    }
    mockProjectRepo = {
      findById: vi.fn(),
    }
    useCase = new GetProposalsUseCase(
      mockProposalRepo as IProposalRepository,
      mockProjectRepo as IProjectRepository
    )
  })

  it('should return proposal_no and proposal_code in the returned DTO', async () => {
    const fakeProposals = [
      {
        proposal_id: '550e8400-e29b-41d4-a716-446655440000',
        proposal_no: 'PROP/2024/ECL/001',
        proj_cd: 'PRJ-001',
        project: {
          projNm: 'Bankola Colliery Expansion',
          eclProjCd: 'ECL-BNK-01',
        },
        acq_mode_id: 1,
        overall_status: 'Sanctioned',
        purpose_justification: 'Coal extraction expansion',
        entry_by: 'officer@coalrr.gov.in',
        area_cd: 'AREA-01',
        mine_cd: 'MINE-01',
        cross_colliery_cds: [],
        proposal_dt: new Date('2024-01-15'),
        plot_schedule: [],
      },
    ]

    mockProposalRepo.getAllProposals.mockResolvedValue(fakeProposals)

    const result = await useCase.execute({
      userId: 'usr-123',
      userName: 'Test User',
    })

    expect(result.isSuccess).toBe(true)
    if (!result.isSuccess || !result.value) throw new Error('Expected success')
    const list = result.value
    expect(list).toHaveLength(1)
    const dto = list[0]

    // Verify critical fields
    expect(dto.id).toBe('550e8400-e29b-41d4-a716-446655440000')
    expect(dto.proposal_no).toBe('PROP/2024/ECL/001')
    expect(dto.proposal_code).toBe('PROP/2024/ECL/001')
    expect(dto.schedule_code).toBe('PROP/2024/ECL/001')
    expect(dto.proposal_title).toBe('Coal extraction expansion')
    expect(dto.projectName).toBe('Bankola Colliery Expansion')
    expect(dto.state).toBe('Sanctioned')
  })

  it('should fallback proposal_title to Project Land Acquisition Proposal when purpose_justification is empty or code-like', async () => {
    mockProposalRepo.getAllProposals.mockResolvedValue([
      {
        proposal_id: '550e8400-e29b-41d4-a716-446655440001',
        proposal_no: 'PROP/2024/ECL/002',
        proj_cd: 'PRJ-002',
        project: {
          projNm: 'Salanpur Colliery',
        },
        acq_mode_id: 1,
        overall_status: 'Drafting',
        purpose_justification: 'PROP/2024/ECL/002',
        plot_schedule: [],
      },
    ])

    const result = await useCase.execute()
    expect(result.isSuccess).toBe(true)
    const list = result.value!
    expect(list[0].proposal_title).toBe('Salanpur Colliery Land Acquisition Proposal')
    expect(list[0].description).toBe('')
  })

  it('should handle repository errors gracefully', async () => {
    mockProposalRepo.getAllProposals.mockRejectedValue(new Error('DB Connection Timeout'))

    const result = await useCase.execute()

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('DB Connection Timeout')
  })
})
