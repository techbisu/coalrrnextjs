import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import { FormVResolver } from '@/modules/document-engine/application/resolvers/FormVResolver'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'

vi.mock('@/lib/db', () => ({
  db: {
    application: { findFirst: vi.fn() },
    employment_nominee_pool: { findFirst: vi.fn(), findUnique: vi.fn() },
    employment_nominee_pool_contribution: { findFirst: vi.fn() },
    form_i_claim: { findFirst: vi.fn(), findMany: vi.fn() },
    account: { findFirst: vi.fn(), findUnique: vi.fn() },
    land_owner: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    plot_schedule: { findFirst: vi.fn(), findMany: vi.fn() },
    record: { findMany: vi.fn() },
    file_record: { findFirst: vi.fn() },
  },
}))

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  storageProvider: { download: vi.fn() },
}))

import { db } from '@/lib/db'

describe('FormVResolver', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('is registered in ResolverRegistry under FORM_V and EMP_FORM_V', () => {
    const registry = new ResolverRegistry()
    expect(registry.hasResolver('FORM_V')).toBe(true)
    expect(registry.hasResolver('EMP_FORM_V')).toBe(true)
    expect(registry.getResolver('FORM_V')).toBeInstanceOf(FormVResolver)
    expect(registry.getResolver('EMP_FORM_V')).toBeInstanceOf(FormVResolver)
  })

  it('resolves all FORM-V-Template.docx fields & NominatedPlots table rows and renders DOCX cleanly', async () => {
    const mockApp = {
      application_id: '11111111-1111-4111-8111-111111111111',
      application_code: 'EMP-APP-2026-001',
      project_id: 'PROJ-1',
      nominee_pool_id: '22222222-2222-4222-8222-222222222222',
      nominee_pan_hash: 'a'.repeat(64),
      nominee_owner_id: '33333333-3333-4333-8333-333333333333',
      nominee_name: 'Arjun Mondal',
      nominee_gender: 'M',
      nominee_category: 'OBC',
      nominee_dob: new Date('1996-04-15'),
      nominee_education: 'B.Sc',
      nominee_address: 'Vill: Shyampur, Dist: Paschim Bardhaman',
      nominee_phone: '9876543210',
      form_v_data: {
        TechnicalQualification: 'Diploma in Mining',
        MaritalStatus: 'Unmarried',
        ECLEmployeeName: 'Subhash Mondal',
        EmployeeDesignation: 'Senior Overman',
        EmployeeUMNo: 'UM-4455',
        EmployeeEIN: 'EIN-9988',
        PostingPlace: 'Sodepur Area, Parbelia Colliery',
      },
      nominee_pool: {
        pool_id: '22222222-2222-4222-8222-222222222222',
        nominee_pan_hash: 'a'.repeat(64),
        nominee_name: 'Arjun Mondal',
        pooled_acreage: '2.2500',
        nominee_pan_last4: '1234',
        relationship_with_landloser: 'Son',
        owner_id: '33333333-3333-4333-8333-333333333333',
        land_owner: {
          owner_id: '33333333-3333-4333-8333-333333333333',
          full_name: 'Arjun Mondal',
          nationality: 'Indian',
          religion: 'Hinduism',
          caste_category: 'OBC',
          occupation: 'Cultivator',
          present_address: 'Vill: Shyampur, PO: Dishergarh',
          permanent_address: 'Vill: Shyampur, PO: Dishergarh',
          pan_last4: '1234',
        },
        nominee_pool_contribution: [
          {
            id: 'contrib-1',
            pool_id: '22222222-2222-4222-8222-222222222222',
            share_acres: '2.2500',
            status: 'ACTIVE',
            share_reg_id: 'sr-1',
            owner_id: '44444444-4444-4444-8444-444444444444',
            plot_id: '101',
            form_i_claim_id: 'claim-1',
            form_i_claim_plot_id: 'fip-1',
            share_register: {
              share_reg_id: 'sr-1',
              schedule_id: BigInt(501),
              owner_id: '44444444-4444-4444-8444-444444444444',
              claim_id: 'claim-1',
            },
          },
        ],
      },
    }

    vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
    vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
      {
        id: 'claim-1',
        claim_code: 'CLM-001',
        owner_id: '44444444-4444-4444-8444-444444444444',
        claimant_name: 'Haradhan Mondal',
        ownership_source: 'RECORDED_OWNER',
        form_i_claim_plot: [
          {
            id: 'fip-1',
            share_reg_id: 'sr-1',
            plot_schedule_id: '501',
            plot_no: '192802004113',
            khatian_no: '45',
            own_share_acres: '2.2500',
            total_ror_area: '4.5000',
            link_deed_no: null,
            scrutiny_remarks: 'Verified',
          },
        ],
      } as any,
    ])
    vi.mocked(db.account.findFirst).mockResolvedValue({
      full_name: 'Arjun Mondal',
      father_husband_name: 'Haradhan Mondal',
      date_of_birth: '1996-04-15',
      gender: 'M',
    } as any)
    vi.mocked(db.land_owner.findMany).mockResolvedValue([
      { owner_id: '44444444-4444-4444-8444-444444444444', full_name: 'Haradhan Mondal' } as any,
    ])
    vi.mocked(db.plot_schedule.findMany).mockResolvedValue([
      {
        schedule_id: BigInt(501),
        plot_no: '192802004113',
        plot_number: '113',
        plot_ty: '1',
        state_lgd: BigInt(19),
        mouza_lgd: BigInt(2802004),
        total_ror_area: '4.5000',
        total_poss_area: '2.2500',
        remarks: 'Clear title',
        mouza: { mouza_en: 'Shyampur', state_lgd: BigInt(19), mouza_lgd: BigInt(2802004) },
        acq_proposal: { acqu_mode: { aquisition_method: 'Direct Purchase' } },
      } as any,
    ])
    vi.mocked(db.record.findMany).mockResolvedValue([
      {
        possession_id: 'poss-1',
        taken_ts: BigInt(1770000000),
        collector_signed_date: new Date('2026-02-10'),
      } as any,
    ])

    const resolver = new FormVResolver()
    const result = await resolver.resolve('EMP-APP-2026-001', {
      form_data: { VoterCardNo: 'WB/12/345/678901' },
    })

    expect(result.fields.NomineeName).toBe('Arjun Mondal')
    expect(result.fields.NomineeFatherName).toBe('Haradhan Mondal')
    expect(result.fields.DateOfBirth).toBe('15/04/1996')
    expect(result.fields.EducationalQualification).toBe('B.Sc')
    expect(result.fields.TechnicalQualification).toBe('Diploma in Mining')
    expect(result.fields.VoterCardNo).toBe('WB/12/345/678901')
    expect(result.fields.VoterNo).toBe('WB/12/345/678901')
    expect(result.fields.AadhaarNo).toBe('XXXX-XXXX-1234')
    expect(result.fields.ECLEmployeeName).toBe('Subhash Mondal')
    expect(result.fields.EmployeeDesignation).toBe('Senior Overman')
    expect(result.fields.EmployeeUMNo).toBe('UM-4455')
    expect(result.fields.EmployeeEIN).toBe('EIN-9988')
    expect(result.fields.PostingPlace).toBe('Sodepur Area, Parbelia Colliery')
    expect(result.fields.TotalOfferedArea).toBe('2.2500')
    expect(result.fields.TotalAreaInvolved).toBe('2.2500')
    expect(result.fields.PossessionDate).toBe('10/02/2026')
    expect(result.fields.PossessionArea).toBe('2.2500')

    expect(result.tables.NominatedPlots).toHaveLength(1)
    expect(result.tables.NominatedPlots[0]).toMatchObject({
      SlNo: 1,
      NameOfNominee: 'Arjun Mondal',
      LandOwnerName: 'Haradhan Mondal',
      RelationWithNominee: 'Son',
      MouzaName: 'Shyampur',
      PlotNo: 'LR 13',
      TotalPlotArea: '4.5000',
      KhatianNo: '45',
      OwnShareArea: '2.2500',
      DirectPurchaseArea: '2.2500',
      CBALAArea: 'NA',
      TotalArea: '2.2500',
      DirectPurchaseReference: 'Direct Purchase',
      CBALAReference: 'NA',
    })

    // End-to-end DOCX render check against FORM-V-Template.docx
    const docxBuffer = DocxGeneratorEngine.generate('FORM-V-Template.docx', {
      ...result.fields,
      ...result.tables,
    })
    expect(docxBuffer.length).toBeGreaterThan(1000)
  })
})
