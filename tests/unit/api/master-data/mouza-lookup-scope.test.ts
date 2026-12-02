import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  GET,
  isMouzaLookupScoped,
  resolveLookupTake,
} from '@/app/api/master-data/lookup/[table]/route'

const { mockGetApprovedMouzaLgdsByProject, mockFindLookupRecords, mockGetCurrentUser } = vi.hoisted(() => ({
  mockGetApprovedMouzaLgdsByProject: vi.fn(),
  mockFindLookupRecords: vi.fn(),
  mockGetCurrentUser: vi.fn(),
}))

vi.mock('@/core/di/Container', () => ({
  Container: {
    masterLookupRepository: {
      getApprovedMouzaLgdsByProject: mockGetApprovedMouzaLgdsByProject,
      findLookupRecords: mockFindLookupRecords,
    },
  },
}))
vi.mock('@/lib/auth', () => ({ getCurrentUser: mockGetCurrentUser }))
vi.mock('@/lib/citizen-auth', () => ({ getCurrentCitizen: vi.fn().mockResolvedValue(null) }))

beforeEach(() => {
  vi.clearAllMocks()
  mockGetCurrentUser.mockResolvedValue({ id: 'user-1', roles: ['UNIT_OFFICER'] })
})

describe('Mouza lookup scope guard', () => {
  it('treats a project-scoped mouza_lgd IN-filter as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('mouza_lgd=340012,340013'))).toBe(true)
  })

  it('treats a single mouza_lgd filter as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('mouza_lgd=340012&activeOnly=true'))).toBe(true)
  })

  it('treats proj_cd as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('proj_cd=PRJ-001'))).toBe(true)
  })

  it('treats block/district/state cascades and search terms as scoped', () => {
    expect(isMouzaLookupScoped(new URLSearchParams('block_lgd=2798'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('district_lgd=704'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('state_lgd=19'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('q=Kot'))).toBe(true)
    expect(isMouzaLookupScoped(new URLSearchParams('values=340012'))).toBe(true)
  })

  it('rejects an unscoped mouza lookup so the full master is never streamed', () => {
    expect(isMouzaLookupScoped(new URLSearchParams(''))).toBe(false)
    expect(isMouzaLookupScoped(new URLSearchParams('activeOnly=true'))).toBe(false)
    expect(isMouzaLookupScoped(new URLSearchParams('proj_cd=   '))).toBe(false)
  })
})

describe('Lookup take resolution', () => {
  it('returns exactly the number of requested project mouzas, not the 50-row default', () => {
    const csv = Array.from({ length: 120 }, (_, i) => String(340000 + i)).join(',')
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: csv,
      })
    ).toBe(120)
  })

  it('sizes take from approvedMouzaCount for proj_cd lookups and caps at maxTake (2000)', () => {
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
        approvedMouzaCount: 120,
      })
    ).toBe(120)

    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
        approvedMouzaCount: 3000,
      })
    ).toBe(2000)
  })

  it('keeps a small page for search-driven lookups', () => {
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: 'Kot',
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(50)
  })

  it('honours an explicit limit and caps it at 2000', () => {
    expect(
      resolveLookupTake({
        limitParam: '25',
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(25)
    expect(
      resolveLookupTake({
        limitParam: '5000',
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(2000)
  })

  it('keeps 50 for an unscoped mouza request and 2000 for other masters', () => {
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'mouza',
        mouzaLgdCsv: null,
      })
    ).toBe(50)
    expect(
      resolveLookupTake({
        limitParam: null,
        searchTerm: null,
        normalizedTable: 'landtype',
        mouzaLgdCsv: null,
      })
    ).toBe(2000)
  })
})

describe('GET /api/master-data/lookup/mouza with proj_cd', () => {
  it('resolves approved mouza_lgds via repository and filters master.mouza by BigInt/Number IN', async () => {
    const approvedLgds = Array.from({ length: 65 }, (_, i) => BigInt(340000 + i))
    mockGetApprovedMouzaLgdsByProject.mockResolvedValue(approvedLgds)
    mockFindLookupRecords.mockResolvedValue([
      {
        mouza_lgd: BigInt(340000),
        mouza_en: 'Kottadih',
        mouza_loc_vern: null,
        halka_no: null,
        jl_no: '12',
      },
    ])

    const req = new NextRequest('http://localhost:3000/api/master-data/lookup/mouza?proj_cd=PRJ-001')
    const res = await GET(req, { params: Promise.resolve({ table: 'mouza' }) })
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(mockGetApprovedMouzaLgdsByProject).toHaveBeenCalledWith('PRJ-001')
    expect(mockFindLookupRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        modelName: 'mouza',
        take: 65,
        whereWithBigInt: { mouza_lgd: { in: approvedLgds } },
        whereWithNumber: { mouza_lgd: { in: approvedLgds.map(Number) } },
      })
    )
    expect(body.options).toHaveLength(1)
    expect(body.options[0].value).toBe('340000')
  })

  it('returns empty options without querying mouza master when project has 0 approved mouzas', async () => {
    mockGetApprovedMouzaLgdsByProject.mockResolvedValue([])

    const req = new NextRequest('http://localhost:3000/api/master-data/lookup/mouza?proj_cd=PRJ-EMPTY')
    const res = await GET(req, { params: Promise.resolve({ table: 'mouza' }) })
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(mockGetApprovedMouzaLgdsByProject).toHaveBeenCalledWith('PRJ-EMPTY')
    expect(mockFindLookupRecords).not.toHaveBeenCalled()
    expect(body).toEqual({ options: [] })
  })

  it('intersects proj_cd with q search and explicit mouza_lgd filter cleanly', async () => {
    const approvedLgds = [BigInt(340012), BigInt(340013)]
    mockGetApprovedMouzaLgdsByProject.mockResolvedValue(approvedLgds)
    mockFindLookupRecords.mockResolvedValue([])

    const req = new NextRequest(
      'http://localhost:3000/api/master-data/lookup/mouza?proj_cd=PRJ-001&q=Kot&mouza_lgd=340012'
    )
    const res = await GET(req, { params: Promise.resolve({ table: 'mouza' }) })

    expect(res.status).toBe(200)
    expect(mockFindLookupRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        modelName: 'mouza',
        take: 50,
        whereWithBigInt: expect.objectContaining({
          mouza_lgd: BigInt(340012),
          OR: expect.arrayContaining([
            { mouza_en: { contains: 'Kot', mode: 'insensitive' } },
          ]),
          AND: [{ mouza_lgd: { in: approvedLgds } }],
        }),
      })
    )
  })
})
