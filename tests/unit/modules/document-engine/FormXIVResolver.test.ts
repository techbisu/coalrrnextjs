import { describe, it, expect, vi, beforeEach } from 'vitest'
import PizZip from 'pizzip'
import { FormXIVResolver } from '@/modules/document-engine/application/resolvers/FormXIVResolver'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'
import { employmentConfig } from '@/core/config/employment.config'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findFirst: vi.fn(),
    },
    plot_schedule: {
      findMany: vi.fn(),
    },
    acq_proposal: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    land_owner: {
      findMany: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
    },
  },
}))

const FORM_XIV_DOCX_TAGS = [
  'ProjectName',
  'AreaName',
  'NomineeName',
  'NomineeFatherName',
  'PresentAddress',
  'PermanentAddress',
  'DateOfBirth',
  'EducationalPassingYear',
  'EducationalInstitute',
  'TechnicalQualification',
  'VoterCardNo',
  'AadhaarNo',
  'Community',
  'TotalLandOffered',
  'AcquisitionMode',
  'PurposeOfAcquisition',
  'LandOwnerName',
  'RelationshipWithNominee',
  'WebsitePublicationDate',
  'IsUnderPhysicalPossession',
] as const

const LEGACY_DUMMY_LITERALS = [
  'MUT/REV/2026/089',
  'WB-REV-VEST-412/2026',
  'ECL-KHATIAN-901',
  'Area Name',
  'PROP/2026/01',
]

describe('FormXIVResolver (21-Day Statutory Website Publication Synopsis)', () => {
  let resolver: FormXIVResolver

  beforeEach(() => {
    vi.clearAllMocks()
    resolver = new FormXIVResolver()
    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([])
    vi.mocked(db.acq_proposal.findMany).mockResolvedValue([])
    vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(null)
    vi.mocked(db.land_owner.findMany).mockResolvedValue([])
    vi.mocked(db.form_i_claim.findMany).mockResolvedValue([])
  })

  it('resolves all 20 DOCX tags and VoterNo alias from real employment and acquisition records', async () => {
    const pubStartSec = Math.floor(new Date(2026, 7, 10, 12, 0, 0).getTime() / 1000)

    const mockApp = {
      application_id: '11111111-1111-4111-8111-111111111111',
      application_code: 'EMP/KOC/2026/014',
      proj_cd: 'KOC-OCP',
      pool_id: '22222222-2222-4222-8222-222222222222',
      nominee_owner_id: '33333333-3333-4333-8333-333333333333',
      nominee_name: 'Ramesh Mondal',
      nominee_dob: new Date(1998, 4, 15),
      nominee_category: 'SC',
      nominee_education: 'ITI Electrician',
      nominee_address: 'Quarter 12, Kottadih Colliery, Paschim Bardhaman',
      nominee_phone: '9876543210',
      state: 'WEBSITE_PUBLICATION',
      publication_data: {
        start_ts: pubStartSec,
        window_days: employmentConfig.publicationWindowDays,
      },
      publication_expires_ts: BigInt(pubStartSec + employmentConfig.publicationWindowDays * 86400),
      form_v_data: {
        nominee_father_name: 'Haradhan Mondal',
        present_address: 'Quarter 12, Kottadih Colliery, Paschim Bardhaman',
        permanent_address: 'Vill: Chora, PO: Bahula, Paschim Bardhaman',
        educational_passing_year: '2017',
        educational_institute: 'Durgapur Govt. ITI',
        technical_skills: 'ITI Electrician (NCVT)',
        voter_card_no: 'WB/19/265/441209',
        aadhaar_last4: '8912',
      },
      form_vi_data: {
        relationship_with_landloser: 'Son',
      },
      project: {
        projCd: 'KOC-OCP',
        projNm: 'Kottadih OCP',
        project_mines: [],
      },
      nominee_pool: {
        pool_id: '22222222-2222-4222-8222-222222222222',
        pooled_acreage: '2.4500',
        relationship_with_landloser: 'Son',
        owner_id: '33333333-3333-4333-8333-333333333333',
        land_owner: {
          owner_id: '33333333-3333-4333-8333-333333333333',
          full_name: 'Haradhan Mondal',
          present_address: 'Vill: Chora, PO: Bahula',
          permanent_address: 'Vill: Chora, PO: Bahula, Dist: Paschim Bardhaman',
        },
        nominee_pool_contribution: [
          {
            id: 'contrib-1',
            status: 'ACTIVE',
            share_acres: '1.2500',
            owner_id: '44444444-4444-4444-8444-444444444444',
            form_i_claim_id: 'claim-1',
            share_register: {
              share_reg_id: 'sr-1',
              proposal_id: '55555555-5555-4555-8555-555555555555',
              schedule_id: BigInt(401),
              owner_id: '44444444-4444-4444-8444-444444444444',
              claim_id: 'claim-1',
              khatian_share: null,
            },
          },
          {
            id: 'contrib-2',
            status: 'CONSUMED',
            share_acres: '1.2000',
            owner_id: '66666666-6666-4666-8666-666666666666',
            form_i_claim_id: 'claim-2',
            share_register: {
              share_reg_id: 'sr-2',
              proposal_id: '55555555-5555-4555-8555-555555555555',
              schedule_id: BigInt(402),
              owner_id: '66666666-6666-4666-8666-666666666666',
              claim_id: 'claim-2',
              khatian_share: null,
            },
          },
        ],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([
      {
        schedule_id: BigInt(401),
        proposal_id: '55555555-5555-4555-8555-555555555555',
        plot_no: '1904701LR401',
        poss_status: 'TAKEN',
        jl_no: '33',
        mouza: { mouza_en: 'Chora', jl_no: '33' },
      },
      {
        schedule_id: BigInt(402),
        proposal_id: '55555555-5555-4555-8555-555555555555',
        plot_no: '1904701LR402',
        poss_status: 'TAKEN',
        jl_no: '33',
        mouza: { mouza_en: 'Chora', jl_no: '33' },
      },
    ] as any)
    vi.mocked(db.acq_proposal.findMany).mockResolvedValue([
      {
        proposal_id: '55555555-5555-4555-8555-555555555555',
        purpose_justification: 'Expansion of Kottadih Opencast Patch-IV',
        project: { projCd: 'KOC-OCP', projNm: 'Kottadih OCP' },
        area: { area_cd: 'PANDAVESWAR', area_en: 'Pandaveswar Area' },
        acqu_mode: { acq_mode_id: BigInt(1), aquisition_method: 'CBA Act, 1957' },
      },
    ] as any)
    vi.mocked(db.land_owner.findMany).mockResolvedValue([
      { owner_id: '44444444-4444-4444-8444-444444444444', full_name: 'Haradhan Mondal' },
      { owner_id: '66666666-6666-4666-8666-666666666666', full_name: 'Subhasis Mondal' },
    ] as any)
    vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
      { id: 'claim-1', claimant_name: 'Haradhan Mondal' },
      { id: 'claim-2', claimant_name: 'Subhasis Mondal' },
    ] as any)

    const result = await resolver.resolve('11111111-1111-4111-8111-111111111111')

    expect(result.fields.ProjectName).toBe('Kottadih OCP')
    expect(result.fields.AreaName).toBe('Pandaveswar Area')
    expect(result.fields.NomineeName).toBe('Ramesh Mondal')
    expect(result.fields.NomineeFatherName).toBe('Haradhan Mondal')
    expect(result.fields.PresentAddress).toBe('Quarter 12, Kottadih Colliery, Paschim Bardhaman')
    expect(result.fields.PermanentAddress).toBe('Vill: Chora, PO: Bahula, Dist: Paschim Bardhaman')
    expect(result.fields.DateOfBirth).toBe('15/05/1998')
    expect(result.fields.EducationalPassingYear).toBe('2017')
    expect(result.fields.EducationalInstitute).toBe('Durgapur Govt. ITI')
    expect(result.fields.TechnicalQualification).toBe('ITI Electrician (NCVT)')
    expect(result.fields.VoterCardNo).toBe('WB/19/265/441209')
    expect(result.fields.VoterNo).toBe('WB/19/265/441209')
    expect(result.fields.AadhaarNo).toBe('XXXX-XXXX-8912')
    expect(result.fields.Community).toBe('SC')
    expect(result.fields.TotalLandOffered).toBe('2.4500')
    expect(result.fields.AcquisitionMode).toBe('CBA Act, 1957')
    expect(result.fields.PurposeOfAcquisition).toBe('Expansion of Kottadih Opencast Patch-IV')
    expect(result.fields.LandOwnerName).toBe('Haradhan Mondal, Subhasis Mondal')
    expect(result.fields.RelationshipWithNominee).toBe('Son')
    expect(result.fields.WebsitePublicationDate).toBe('10/08/2026')
    expect(result.fields.IsUnderPhysicalPossession).toBe('Yes')
    expect(result.fields.Status).toBe('RESOLVED')

    for (const tag of FORM_XIV_DOCX_TAGS) {
      expect(result.fields[tag], `Missing tag ${tag}`).toBeDefined()
      expect(String(result.fields[tag]).length).toBeGreaterThan(0)
    }

    const serialized = JSON.stringify(result.fields)
    for (const dummy of LEGACY_DUMMY_LITERALS) {
      expect(serialized).not.toContain(dummy)
    }
  })

  it('enforces PermanentAddress fallback chain (land_owner -> form_v_data -> nominee_address)', async () => {
    // 1. land_owner absent -> falls back to form_v_data.permanent_address
    vi.mocked(db.application.findFirst).mockResolvedValue({
      application_id: 'app-1',
      application_code: 'EMP/1',
      nominee_name: 'Suresh',
      nominee_address: 'Nominee Present Addr',
      form_v_data: { permanent_address: 'FormV Permanent Addr' },
      nominee_pool: { nominee_pool_contribution: [] },
    } as any)

    const res1 = await resolver.resolve('EMP/1')
    expect(res1.fields.PermanentAddress).toBe('FormV Permanent Addr')

    // 2. form_v_data.permanent_address absent -> falls back to nominee_address
    vi.mocked(db.application.findFirst).mockResolvedValue({
      application_id: 'app-2',
      application_code: 'EMP/2',
      nominee_name: 'Suresh',
      nominee_address: 'Nominee Present Addr',
      form_v_data: {},
      nominee_pool: { nominee_pool_contribution: [] },
    } as any)

    const res2 = await resolver.resolve('EMP/2')
    expect(res2.fields.PermanentAddress).toBe('Nominee Present Addr')
  })

  it('defaults optional EducationalPassingYear, EducationalInstitute, and publication date cleanly', async () => {
    vi.mocked(db.application.findFirst).mockResolvedValue({
      application_id: 'app-opt',
      application_code: 'EMP/OPT/1',
      nominee_name: 'Mina Bauri',
      form_v_data: {},
      nominee_pool: { pooled_acreage: '2.0000', nominee_pool_contribution: [] },
    } as any)

    const res = await resolver.resolve('EMP/OPT/1')
    expect(res.fields.EducationalPassingYear).toBe('—')
    expect(res.fields.EducationalInstitute).toBe('—')
    expect(res.fields.WebsitePublicationDate).toBe('Pending Publication')
    expect(res.fields.IsUnderPhysicalPossession).toBe('—')
  })

  it('returns IsUnderPhysicalPossession = No when any plot schedule is not TAKEN', async () => {
    vi.mocked(db.application.findFirst).mockResolvedValue({
      application_id: 'app-poss',
      application_code: 'EMP/POSS/1',
      nominee_name: 'Arup Roy',
      nominee_pool: {
        pooled_acreage: '2.1000',
        nominee_pool_contribution: [
          {
            status: 'ACTIVE',
            share_acres: '1.0500',
            share_register: { schedule_id: BigInt(10), proposal_id: 'prop-1' },
          },
          {
            status: 'ACTIVE',
            share_acres: '1.0500',
            share_register: { schedule_id: BigInt(11), proposal_id: 'prop-1' },
          },
        ],
      },
    } as any)

    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([
      { schedule_id: BigInt(10), proposal_id: 'prop-1', plot_no: 'LR 1', poss_status: 'TAKEN' },
      { schedule_id: BigInt(11), proposal_id: 'prop-1', plot_no: 'LR 2', poss_status: 'PENDING' },
    ] as any)

    const res = await resolver.resolve('EMP/POSS/1')
    expect(res.fields.IsUnderPhysicalPossession).toBe('No')
  })

  it('renders Form-XIV-Template.docx via DocxGeneratorEngine with zero unresolved placeholders', async () => {
    const pubStartSec = Math.floor(new Date(2026, 8, 1, 12, 0, 0).getTime() / 1000)

    vi.mocked(db.application.findFirst).mockResolvedValue({
      application_id: 'app-docx',
      application_code: 'EMP/DOCX/2026/001',
      proj_cd: 'SONE-OCP',
      nominee_name: 'Anirban Banerjee',
      nominee_dob: new Date(1995, 0, 20),
      nominee_category: 'OBC',
      nominee_address: 'Bansra Colliery Quarters',
      publication_data: { start_ts: pubStartSec },
      form_v_data: {
        nominee_father_name: 'Subrata Banerjee',
        educational_passing_year: '2016',
        educational_institute: 'Asansol Polytechnic',
        technical_qualification: 'Diploma in Mining',
        voter_card_no: 'WB/20/110/998877',
        aadhaar_last4: '4321',
      },
      project: {
        projCd: 'SONE-OCP',
        projNm: 'Sonepur Bazari OCP',
        project_mines: [{ mine: { area: { area_en: 'Sonepur Bazari Area' } } }],
      },
      nominee_pool: {
        pooled_acreage: '2.5000',
        relationship_with_landloser: 'Son',
        land_owner: {
          full_name: 'Subrata Banerjee',
          permanent_address: 'Vill: Bansra, Dist: Paschim Bardhaman',
        },
        nominee_pool_contribution: [
          {
            status: 'ACTIVE',
            share_acres: '2.5000',
            share_register: { schedule_id: BigInt(501), proposal_id: 'prop-docx' },
          },
        ],
      },
    } as any)

    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([
      { schedule_id: BigInt(501), proposal_id: 'prop-docx', plot_no: 'LR 501', poss_status: 'TAKEN' },
    ] as any)

    vi.mocked(db.acq_proposal.findMany).mockResolvedValue([
      {
        proposal_id: 'prop-docx',
        purpose_justification: 'Opencast Coal Mining Extension',
        project: { projNm: 'Sonepur Bazari OCP' },
        area: { area_en: 'Sonepur Bazari Area' },
        acqu_mode: { aquisition_method: 'Direct Purchase' },
      },
    ] as any)

    const resolved = await resolver.resolve('EMP/DOCX/2026/001')
    const outputBuf = DocxGeneratorEngine.generate('Form-XIV-Template.docx', resolved.fields)

    expect(Buffer.isBuffer(outputBuf)).toBe(true)
    expect(outputBuf.length).toBeGreaterThan(1000)

    const outZip = new PizZip(outputBuf)
    const outXml = outZip.file('word/document.xml')?.asText() || ''
    const plainText = outXml.replace(/<[^>]+>/g, '')

    expect(plainText).not.toMatch(/\{[A-Za-z0-9_]+\}/)
    expect(plainText).toContain('Sonepur Bazari OCP')
    expect(plainText).toContain('Sonepur Bazari Area')
    expect(plainText).toContain('Anirban Banerjee')
    expect(plainText).toContain('Direct Purchase')
    expect(plainText).toContain('Opencast Coal Mining Extension')
    expect(plainText).toContain('WB/20/110/998877')
    expect(plainText).toContain('XXXX-XXXX-4321')
    expect(plainText).toContain('01/09/2026')
    expect(plainText).toContain('Yes')
  })
})
