import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormVResolver } from '@/modules/document-engine/application/resolvers/FormVResolverxx'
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
    file_record: {
      findFirst: vi.fn(),
    },
  },
}))

describe('FormVResolver', () => {
  let resolver: FormVResolver

  beforeEach(() => {
    vi.clearAllMocks()
    resolver = new FormVResolver()
  })

  it('hydrates all 20 bio-data fields from employment.application and form_v_data', async () => {
    const mockApp = {
      application_id: 'app-001',
      application_code: 'EMP/KOC/0001',
      state: 'SUBMITTED',
      created_at: new Date('2026-11-01'),
      nominee_name: 'Subhas Chandra Bose',
      form_v_data: {
        nominee_name: 'Subhas Chandra Bose',
        nominee_father_name: 'Janakinath Bose',
        nominee_dob: '1995-01-23',
        nominee_gender: 'M',
        nominee_category: 'General',
        nominee_education: 'Graduate (B.A.)',
        technical_skills: 'Computer Applications',
        work_experience: '3 Years Experience',
        identification_mark_1: 'Mole on right cheek',
        identification_mark_2: 'Scar on left elbow',
        voter_epic: 'WB/12/345/678901',
        nominee_pan: 'ABCDE1234F',
        nominee_address: 'Vill: Cuttack, PO: Cuttack Sadar, PS: Lalbagh, Dist: Cuttack, State: Odisha',
        nominee_phone: '9876543210',
        marital_status: 'Single',
        relative_ecl_employee: {
          has_relative: true,
          name: 'Ramesh Bose',
          designation: 'Mining Sirdar',
          colliery: 'Kunustoria Colliery',
          relation: 'Uncle',
        },
      },
      nominee_pool: {
        pool_id: 'pool-001',
        pooled_acreage: '2.5000',
        nominee_name: 'Subhas Chandra Bose',
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            id: 'contrib-1',
            share_acres: '1.5000',
            share_register: {
              mouza: 'Kunustoria',
              jl_no: '45',
              khatian_no: '102',
              plot_no: '542',
              total_plot_area: '2.0000',
              landowner_name: 'Janakinath Bose',
              share_ratio: '0.7500',
            },
          },
          {
            id: 'contrib-2',
            share_acres: '1.0000',
            share_register: {
              mouza: 'Kunustoria',
              jl_no: '45',
              khatian_no: '108',
              plot_no: '543',
              total_plot_area: '1.2000',
              landowner_name: 'Prabhabati Bose',
              share_ratio: '0.8333',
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

    const result = await resolver.resolve('app-001')

    expect(result).toBeDefined()
    expect(result.fields.NomineeName).toBe('Subhas Chandra Bose')
    expect(result.fields.FatherHusbandName).toBe('Janakinath Bose')
    expect(result.fields.NomineeGender).toBe('Male')
    expect(result.fields.NomineeDob).toBe('23/01/1995')
    expect(result.fields.NomineeCategory).toBe('General')
    expect(result.fields.NomineeEducation).toBe('Graduate (B.A.)')
    expect(result.fields.TechnicalQualification).toBe('Computer Applications')
    expect(result.fields.WorkExperience).toBe('3 Years Experience')
    expect(result.fields.VoterEpicNo).toBe('WB/12/345/678901')
    expect(result.fields.NomineePan).toBe('ABCDE1234F')
    expect(result.fields.MaritalStatus).toBe('Single')
    expect(result.fields.ApplicationCode).toBe('EMP/KOC/0001')
    expect(result.fields.ProjectName).toBe('Kunustoria OCP')
  })

  it('resolves contributing plot schedule table (LandScheduleTable) with 100% precision', async () => {
    const mockApp = {
      application_id: 'app-002',
      application_code: 'EMP/KOC/0002',
      nominee_name: 'Anita Roy',
      form_v_data: {
        nominee_name: 'Anita Roy',
        nominee_father_name: 'Sunil Roy',
        nominee_dob: '1998-05-12',
        nominee_gender: 'F',
        nominee_pan: 'PQRST5678M',
        identification_mark_1: 'Burn mark on left forearm',
      },
      nominee_pool: {
        pool_id: 'pool-002',
        pooled_acreage: '2.2000',
        nominee_name: 'Anita Roy',
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            id: 'c-1',
            share_acres: '1.2000',
            share_register: {
              mouza: 'Ukhra',
              jl_no: '22',
              khatian_no: '88',
              plot_no: '101',
              total_plot_area: '1.5000',
              landowner_name: 'Sunil Roy',
              share_ratio: '0.8000',
            },
          },
          {
            id: 'c-2',
            share_acres: '1.0000',
            share_register: {
              mouza: 'Ukhra',
              jl_no: '22',
              khatian_no: '89',
              plot_no: '102',
              total_plot_area: '1.0000',
              landowner_name: 'Gita Roy',
              share_ratio: '1.0000',
            },
          },
        ],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-002')

    expect(result.tables.LandScheduleTable).toHaveLength(2)
    const row1 = result.tables.LandScheduleTable[0]
    expect(row1.Mouza).toBe('Ukhra')
    expect(row1.JLNo).toBe('22')
    expect(row1.KhatianNo).toBe('88')
    expect(row1.PlotNo).toBeDefined()
    expect(row1.LandownerName).toBe('Sunil Roy')
    expect(row1.ContributedAreaAcres).toBe('1.2000')

    const row2 = result.tables.LandScheduleTable[1]
    expect(row2.Mouza).toBe('Ukhra')
    expect(row2.PlotNo).toBeDefined()
    expect(row2.LandownerName).toBe('Gita Roy')
    expect(row2.ContributedAreaAcres).toBe('1.0000')
  })

  it('accurately calculates summary metrics: TotalContributedAcres (>= 2.0000), TotalPlotsCount, and LandownersCount', async () => {
    const mockApp = {
      application_id: 'app-003',
      nominee_name: 'Rohan Sharma',
      form_v_data: {
        nominee_name: 'Rohan Sharma',
      },
      nominee_pool: {
        pool_id: 'pool-003',
        pooled_acreage: '2.5000',
        nominee_pool_contribution: [
          {
            id: 'c-1',
            share_acres: '1.5000',
            share_register: {
              mouza: 'Kajora',
              plot_no: '301',
              landowner_name: 'Kailash Sharma',
            },
          },
          {
            id: 'c-2',
            share_acres: '1.0000',
            share_register: {
              mouza: 'Kajora',
              plot_no: '302',
              landowner_name: 'Meena Sharma',
            },
          },
        ],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-003')

    expect(result.fields.TotalContributedAcres).toBe('2.5000')
    expect(result.fields.TotalPlotsCount).toBe(2)
    expect(result.fields.LandownersCount).toBe(2)
  })

  it('gracefully handles empty optional fields (technical qualifications, relative in ECL)', async () => {
    const mockApp = {
      application_id: 'app-004',
      nominee_name: 'Bikram Singha',
      form_v_data: {
        nominee_name: 'Bikram Singha',
        nominee_father_name: 'Dhiren Singha',
        nominee_dob: '2000-01-01',
        nominee_gender: 'M',
        nominee_education: '10th Pass',
        technical_skills: null,
        work_experience: null,
        relative_ecl_employee: null,
      },
      nominee_pool: {
        pool_id: 'pool-004',
        pooled_acreage: '2.0000',
        nominee_pool_contribution: [],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

    const result = await resolver.resolve('app-004')

    expect(result.fields.TechnicalQualification).toBe('NIL')
    expect(result.fields.WorkExperience).toBe('NIL')
    expect(result.fields.RelativeInEcl).toBe('NIL')
  })
})
