import { describe, it, expect, vi } from 'vitest'
import { FormVIIResolver } from '@/modules/document-engine/application/resolvers/FormVIIResolver'
import { IDocumentQueryService } from '@/modules/document-engine/application/queries/IDocumentQueryService'

describe('FormVIIResolver Adjacent Colliery Population Tests', () => {
  const mockQueryService: IDocumentQueryService = {
    getProposal: vi.fn(),
    getProposalByProjectOrNumber: vi.fn(),
    getProject: vi.fn(),
    getMineMaster: vi.fn(),
    getAreaMaster: vi.fn(),
    getPlots: vi.fn(),
    getAllMines: vi.fn(),
    getAllAreas: vi.fn(),
    getFormAContext: vi.fn(),
    getFormBContext: vi.fn(),
    getFormCContext: vi.fn(),
    getFormDContext: vi.fn(),
    getFormXContext: vi.fn(),
    getFileStoragePath: vi.fn(),
  }

  const resolver = new FormVIIResolver(mockQueryService)

  it('populates AdjacentCollieryName and AdjacentAreaName from proposal cross_colliery_cds when formData is empty', async () => {
    vi.mocked(mockQueryService.getProposal).mockResolvedValue({
      proposal_id: 'cba12345-1111-2222-3333-444455556666',
      proposal_no: 'PROP/2026/001',
      proposal_dt: new Date('2026-05-10'),
      mine_cd: 'MINE_ORIGIN',
      area_cd: 'AREA_ORIGIN',
      purpose_justification: 'Direct Purchase Coal Quarry',
      cross_colliery_cds: ['MINE_4102'],
      mine: { mine_en: 'Jhanjra Mine' },
      area: { area_en: 'Jhanjra Area' },
    })

    vi.mocked(mockQueryService.getMineMaster).mockImplementation(async (mineCd: string) => {
      if (mineCd === 'MINE_4102') {
        return { mine_cd: 'MINE_4102', mine_en: 'Bankola Colliery', area_cd: 'AREA_BANKOLA' }
      }
      return null
    })

    vi.mocked(mockQueryService.getAreaMaster).mockImplementation(async (areaCd: string) => {
      if (areaCd === 'AREA_BANKOLA') {
        return { area_cd: 'AREA_BANKOLA', area_en: 'Bankola Area' }
      }
      return null
    })

    vi.mocked(mockQueryService.getPlots).mockResolvedValue([
      {
        plot_number: '101',
        to_be_acquired_area: 2.5,
        acq_status: 'PROPOSED',
        mouza: { mouza_en: 'Shyamsundarpur' },
      },
    ])

    const result = await resolver.resolve('cba12345-1111-2222-3333-444455556666', {})

    expect(result.fields.AdjacentCollieryName).toBe('Bankola Colliery')
    expect(result.fields.AdjacentAreaName).toBe('Bankola Area')
    expect(result.fields.AcquiringCollieryName).toBe('Jhanjra Mine')
    expect(result.fields.AcquiringAreaName).toBe('Jhanjra Area')
  })

  it('populates multiple adjacent collieries and aggregates areas when multiple cross_colliery_cds exist', async () => {
    vi.mocked(mockQueryService.getProposal).mockResolvedValue({
      proposal_id: 'cba12345-1111-2222-3333-444455556667',
      proposal_no: 'PROP/2026/002',
      cross_colliery_cds: ['MINE_A', 'MINE_B'],
      mine: { mine_en: 'Primary Mine' },
      area: { area_en: 'Primary Area' },
    })

    vi.mocked(mockQueryService.getMineMaster).mockImplementation(async (mineCd: string) => {
      if (mineCd === 'MINE_A') {
        return { mine_cd: 'MINE_A', mine_en: 'Adjacent Colliery Alpha', area_cd: 'AREA_EAST' }
      }
      if (mineCd === 'MINE_B') {
        return { mine_cd: 'MINE_B', mine_en: 'Adjacent Colliery Beta', area_cd: 'AREA_WEST' }
      }
      return null
    })

    vi.mocked(mockQueryService.getAreaMaster).mockImplementation(async (areaCd: string) => {
      if (areaCd === 'AREA_EAST') return { area_cd: 'AREA_EAST', area_en: 'East Area' }
      if (areaCd === 'AREA_WEST') return { area_cd: 'AREA_WEST', area_en: 'West Area' }
      return null
    })

    vi.mocked(mockQueryService.getPlots).mockResolvedValue([])

    const result = await resolver.resolve('cba12345-1111-2222-3333-444455556667', {})

    expect(result.fields.AdjacentCollieryName).toBe('Adjacent Colliery Alpha, Adjacent Colliery Beta')
    expect(result.fields.AdjacentAreaName).toBe('East Area, West Area')
  })

  it('parses composite name-area strings in cross_colliery_cds properly', async () => {
    vi.mocked(mockQueryService.getProposal).mockResolvedValue({
      proposal_id: 'cba12345-1111-2222-3333-444455556668',
      proposal_no: 'PROP/2026/003',
      cross_colliery_cds: ['KUNUSTORIA (KAJORA AREA)'],
      mine: { mine_en: 'Primary Mine' },
      area: { area_en: 'Primary Area' },
    })

    vi.mocked(mockQueryService.getPlots).mockResolvedValue([])

    const result = await resolver.resolve('cba12345-1111-2222-3333-444455556668', {})

    expect(result.fields.AdjacentCollieryName).toBe('KUNUSTORIA')
    expect(result.fields.AdjacentAreaName).toBe('KAJORA AREA')
  })

  it('allows user form_data to override or provide adjacent colliery name and auto-resolves missing area', async () => {
    vi.mocked(mockQueryService.getProposal).mockResolvedValue({
      proposal_id: 'cba12345-1111-2222-3333-444455556669',
      cross_colliery_cds: [],
    })

    vi.mocked(mockQueryService.getMineMaster).mockImplementation(async (mineCd: string) => {
      if (mineCd === 'MINE_USER_PICK') {
        return { mine_cd: 'MINE_USER_PICK', mine_en: 'User Picked Mine', area_cd: 'AREA_NORTH' }
      }
      return null
    })

    vi.mocked(mockQueryService.getAreaMaster).mockImplementation(async (areaCd: string) => {
      if (areaCd === 'AREA_NORTH') return { area_cd: 'AREA_NORTH', area_en: 'North Area' }
      return null
    })

    vi.mocked(mockQueryService.getPlots).mockResolvedValue([])

    const result = await resolver.resolve('cba12345-1111-2222-3333-444455556669', {
      form_data: {
        AdjacentCollieryName: 'MINE_USER_PICK',
      },
    })

    expect(result.fields.AdjacentCollieryName).toBe('MINE_USER_PICK')
    expect(result.fields.AdjacentAreaName).toBe('North Area')
  })
})
