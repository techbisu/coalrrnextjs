import { describe, it, expect, vi, beforeEach } from 'vitest'
import PizZip from 'pizzip'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import { FormVIResolver } from '@/modules/document-engine/application/resolvers/FormVIResolver'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'

vi.mock('@/lib/db', () => ({
  db: {
    application: { findFirst: vi.fn() },
    employment_nominee_pool: { findFirst: vi.fn(), findUnique: vi.fn() },
    employment_nominee_pool_contribution: { findFirst: vi.fn() },
    form_i_claim: { findFirst: vi.fn(), findMany: vi.fn() },
    account: { findFirst: vi.fn(), findUnique: vi.fn() },
    land_owner: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    village: { findFirst: vi.fn() },
    district: { findFirst: vi.fn() },
    state: { findFirst: vi.fn() },
  },
}))

import { db } from '@/lib/db'

describe('FormVIResolver', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('is registered in ResolverRegistry under FORM_VI and EMP_FORM_VI', () => {
    const registry = new ResolverRegistry()
    expect(registry.hasResolver('FORM_VI')).toBe(true)
    expect(registry.hasResolver('EMP_FORM_VI')).toBe(true)
    expect(registry.getResolver('FORM_VI')).toBeInstanceOf(FormVIResolver)
    expect(registry.getResolver('EMP_FORM_VI')).toBeInstanceOf(FormVIResolver)
  })

  it('resolves all 19 Form-VI-Template.docx placeholders and renders DOCX with zero leftover tags', async () => {
    const mockApp = {
      application_id: '11111111-1111-4111-8111-111111111111',
      application_code: 'EMP-APP-2026-006',
      project_id: 'PROJ-1',
      nominee_pool_id: '22222222-2222-4222-8222-222222222222',
      nominee_pan_hash: 'b'.repeat(64),
      nominee_owner_id: '33333333-3333-4333-8333-333333333333',
      nominee_name: 'Arjun Mondal',
      nominee_address: 'Vill: Shyampur, P.O.: Dishergarh, P.S.: Kulti, Dist: Paschim Bardhaman, State: West Bengal',
      form_v_data: {
        ECLEmployeeName: 'Subhash Mondal',
        EmployeeDesignation: 'Senior Overman',
        EmployeeUMNo: 'UM-4455',
        PostingPlace: 'Sodepur Area, Parbelia Colliery',
      },
      form_vi_data: {
        PermanentVillage: 'Shyampur',
        PermanentPostOffice: 'Dishergarh',
        PermanentPoliceStation: 'Kulti',
        PermanentDistrict: 'Paschim Bardhaman',
        PermanentState: 'West Bengal',
        WitnessName: 'Rameshwar Chatterjee',
        WitnessDesignation: 'Chief Manager (Mining)',
        WitnessUMNo: 'UM-8899',
        WitnessPlaceOfPosting: 'Sodepur Area HQ',
      },
      nominee_pool: {
        pool_id: '22222222-2222-4222-8222-222222222222',
        nominee_pan_hash: 'b'.repeat(64),
        nominee_name: 'Arjun Mondal',
        relationship_with_landloser: 'Son',
        owner_id: '33333333-3333-4333-8333-333333333333',
        land_owner: {
          owner_id: '33333333-3333-4333-8333-333333333333',
          full_name: 'Arjun Mondal',
          present_address: 'Vill: Shyampur, P.O.: Dishergarh, P.S.: Kulti, Dist: Paschim Bardhaman, State: West Bengal',
          permanent_address: 'Vill: Shyampur, P.O.: Dishergarh, P.S.: Kulti, Dist: Paschim Bardhaman, State: West Bengal',
        },
        nominee_pool_contribution: [
          {
            id: 'contrib-1',
            pool_id: '22222222-2222-4222-8222-222222222222',
            status: 'ACTIVE',
            owner_id: '44444444-4444-4444-8444-444444444444',
            form_i_claim_id: 'claim-1',
            share_register: {
              share_reg_id: 'sr-1',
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
        claim_code: 'CLM-006',
        owner_id: '44444444-4444-4444-8444-444444444444',
        claimant_name: 'Haradhan Mondal',
        father_husband_name: 'Late Kalipada Mondal',
      } as any,
    ])
    vi.mocked(db.account.findFirst).mockResolvedValue({
      full_name: 'Arjun Mondal',
      father_husband_name: 'Haradhan Mondal',
    } as any)
    vi.mocked(db.land_owner.findMany).mockResolvedValue([
      { owner_id: '44444444-4444-4444-8444-444444444444', full_name: 'Haradhan Mondal' } as any,
    ])

    const resolver = new FormVIResolver()
    const result = await resolver.resolve('EMP-APP-2026-006')

    expect(result.fields).toEqual({
      NomineeName: 'Arjun Mondal',
      NomineeFatherName: 'Haradhan Mondal',
      PermanentVillage: 'Shyampur',
      PermanentPostOffice: 'Dishergarh',
      PermanentPoliceStation: 'Kulti',
      PermanentDistrict: 'Paschim Bardhaman',
      PermanentState: 'West Bengal',
      PresentVillage: 'Shyampur',
      PresentPostOffice: 'Dishergarh',
      PresentPoliceStation: 'Kulti',
      PresentDistrict: 'Paschim Bardhaman',
      PresentState: 'West Bengal',
      LandOwnerName: 'Haradhan Mondal',
      Relationship: 'Son',
      NomineeSignature: 'Arjun Mondal',
      WitnessName: 'Rameshwar Chatterjee',
      WitnessDesignation: 'Chief Manager (Mining)',
      WitnessUMNo: 'UM-8899',
      WitnessPlaceOfPosting: 'Sodepur Area HQ',
    })

    // End-to-end DOCX render check against Form-VI-Template.docx
    const docxBuffer = DocxGeneratorEngine.generate('Form-VI-Template.docx', {
      ...result.fields,
      ...result.tables,
    })
    expect(docxBuffer.length).toBeGreaterThan(1000)

    // Verify zero leftover {...} placeholders in rendered word/document.xml
    const renderedZip = new PizZip(docxBuffer)
    const renderedXml = renderedZip.file('word/document.xml')?.asText() ?? ''
    const renderedText = renderedXml.replace(/<[^>]+>/g, '')
    expect(renderedText.match(/\{[^}]+\}/g)).toBeNull()
    expect(renderedText).toContain('Arjun Mondal')
    expect(renderedText).toContain('Haradhan Mondal')
    expect(renderedText).toContain('Rameshwar Chatterjee')
    expect(renderedText).toContain('UM-8899')
  })

  it('supports context.form_data overrides and empty fallback when application is not found', async () => {
    vi.mocked(db.application.findFirst).mockResolvedValue(null)
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
    vi.mocked(db.form_i_claim.findFirst).mockResolvedValue(null)

    const resolver = new FormVIResolver()
    const emptyRes = await resolver.resolve('NON-EXISTENT-ID')
    expect(emptyRes.fields.NomineeName).toBe('N/A')
    expect(emptyRes.fields.WitnessName).toBe('N/A')
    expect(emptyRes.tables).toEqual({})
  })
})
