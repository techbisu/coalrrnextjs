import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormVIResolver } from '@/modules/document-engine/application/resolvers/FormVIResolver'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findFirst: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    citizen: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    land_owner: {
      findFirst: vi.fn(),
    },
    claim: {
      findFirst: vi.fn(),
    },
  },
}))

describe('FormVIResolver', () => {
  let resolver: FormVIResolver

  beforeEach(() => {
    vi.clearAllMocks()
    resolver = new FormVIResolver()
  })

  it('hydrates candidate self-declaration and relationship narrative with landowners', async () => {
    const mockApp = {
      application_id: 'app-vi-001',
      application_code: 'EMP/KOC/0001',
      nominee_name: 'Subhas Chandra Bose',
      state: 'SUBMITTED',
      created_at: new Date('2026-11-01'),
      form_vi_data: {
        relationship_with_landloser: 'Son of Landowner Janakinath Bose',
        never_employed_declaration: true,
        xor_acknowledgment: true,
        witness_1: {
          name: 'Ashok Kumar Mukherjee',
          designation: 'Overman',
          um_no: 'UM123456',
          place_of_posting: 'Kunustoria Colliery',
        },
        witness_2: {
          name: 'Bimalendu Roy',
          designation: 'Clerk Gr-I',
          um_no: 'UM789012',
          place_of_posting: 'Kunustoria Colliery',
        },
      },
      nominee_pool: {
        pool_id: 'pool-001',
        pooled_acreage: '2.5000',
        nominee_name: 'Subhas Chandra Bose',
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            share_acres: '2.5000',
            share_register: {
              landowner_name: 'Janakinath Bose',
            },
          },
        ],
      },
      project: {
        projNm: 'Kunustoria OCP',
        area: 'Eastern Coalfields Limited',
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-vi-001')

    expect(result).toBeDefined()
    expect(result.fields.NomineeName).toBe('Subhas Chandra Bose')
    expect(result.fields.RelationshipDescription).toBe('Son of Landowner Janakinath Bose')
    expect(result.fields.ProjectName).toBe('Kunustoria OCP')
  })

  it('formats NeverEmployedDeclaration and XorMutualExclusivityAcknowledgment text', async () => {
    const mockApp = {
      application_id: 'app-vi-002',
      nominee_name: 'Pradeep Soren',
      form_vi_data: {
        relationship_with_landloser: 'Nominated PAF Member',
        never_employed_declaration: true,
        xor_acknowledgment: true,
      },
      nominee_pool: {
        pool_id: 'pool-002',
        nominee_name: 'Pradeep Soren',
        nominee_pool_contribution: [],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-vi-002')

    expect(result.fields.NeverEmployedDeclaration).toContain('never been appointed or employed')
    expect(result.fields.XorMutualExclusivityAcknowledgment).toContain('no cash compensation')
  })

  it('hydrates the 2 permanent ECL employee witness sections (Name, Designation, UM No, Place of Posting)', async () => {
    const mockApp = {
      application_id: 'app-vi-003',
      nominee_name: 'Kallol Sen',
      form_vi_data: {
        relationship_with_landloser: 'Son of Late Biren Sen',
        never_employed_declaration: true,
        xor_acknowledgment: true,
        witness_1: {
          name: 'Tapan Kumar Ghosh',
          designation: 'Mining Sirdar',
          um_no: 'UM554433',
          place_of_posting: 'Sripur Colliery',
        },
        witness_2: {
          name: 'Debabrata Banerjee',
          designation: 'Foreman (Electrical)',
          um_no: 'UM889900',
          place_of_posting: 'Ningah Colliery',
        },
      },
      nominee_pool: {
        pool_id: 'pool-003',
        nominee_name: 'Kallol Sen',
        nominee_pool_contribution: [],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-vi-003')

    expect(result.fields.Witness1Name).toBe('Tapan Kumar Ghosh')
    expect(result.fields.Witness1Designation).toBe('Mining Sirdar')
    expect(result.fields.Witness1UMNo).toBe('UM554433')
    expect(result.fields.Witness1PlaceOfPosting).toBe('Sripur Colliery')

    expect(result.fields.Witness2Name).toBe('Debabrata Banerjee')
    expect(result.fields.Witness2Designation).toBe('Foreman (Electrical)')
    expect(result.fields.Witness2UMNo).toBe('UM889900')
    expect(result.fields.Witness2PlaceOfPosting).toBe('Ningah Colliery')
  })

  it('inserts underline fallback placeholders for physical execution when witness fields are pending', async () => {
    const mockApp = {
      application_id: 'app-vi-004',
      nominee_name: 'Deepak Gorai',
      form_vi_data: {
        relationship_with_landloser: 'Grandson',
        witness_1: null,
        witness_2: null,
      },
      nominee_pool: {
        pool_id: 'pool-004',
        nominee_name: 'Deepak Gorai',
        nominee_pool_contribution: [],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-vi-004')

    expect(result.fields.Witness1Name).toContain('____')
    expect(result.fields.Witness1UMNo).toContain('____')
    expect(result.fields.Witness2Name).toContain('____')
    expect(result.fields.Witness2UMNo).toContain('____')
  })
})
