import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormCResolver } from '@/modules/document-engine/application/resolvers/FormCResolver'
import {
  FormCBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import { FORM_C_CONFIG } from '@/core/config/document-engine.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

function createMockQueryService(): IDocumentQueryService {
  return {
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
}

function buildSampleFormCBatchContext(): FormCBatchContext {
  const encryptedEpic = IdentityCryptoService.encrypt('WB/04/012/384910')
  const encryptedAadhaar = IdentityCryptoService.encrypt('987654321234')

  return {
    application: {
      application_id: 'app-c-001',
      application_code: 'EMP/KOCP/2026/001',
      proj_cd: 'KOCP',
      pool_id: 'pool-c-001',
      job_serial_no: 11,
      job_serial_code: 'JOB/KOCP/11',
      nominee_name: 'Subir Kumar Das',
      nominee_gender: 'M',
      nominee_category: 'OBC',
      nominee_dob: new Date('1998-05-15'),
      nominee_education: 'Diploma in Mining Engineering',
      nominee_address: 'Vill: Haripur, PO: Pandaveswar',
      nominee_phone: '9876543210',
      nominee_pan_hash: 'pan-hash-subir',
      nominee_owner_id: null,
      state: WORKFLOW_STAGE.AREA_VETTING,
      form_v_data: {
        father_husband_name: 'Late Birendra Nath Das',
        aadhaar_no_enc: encryptedAadhaar,
      },
      form_vi_data: {
        Relationship: 'Son',
      },
      form_c_data: {
        technical_qualification: 'ITI Electrician',
        physically_challenged_flag: 'No',
        ecl_family_flag: 'No',
        genealogy_verified: 'Yes',
        relationship_verified: 'Yes',
        family_members: [
          {
            name: 'Late Birendra Nath Das',
            relationship: 'Father',
            age: '60',
            employment_claimed: 'No',
          },
          {
            name: 'Subir Kumar Das',
            relationship: 'Son',
            age: '28',
            employment_claimed: 'Yes',
          },
        ],
      },
      screening_data: {
        genealogy_status: WORKFLOW_STAGE.VERIFIED,
      },
      proposal_details: null,
      entry_ts: 1762416000,
    },
    pool: {
      pool_id: 'pool-c-001',
      proj_cd: 'KOCP',
      owner_id: 'owner-c-001',
      nominee_name: 'Subir Kumar Das',
      nominee_pan_hash: 'pan-hash-subir',
      nominee_pan_last4: '1234',
      pooled_acreage: 2.5,
      relationship_with_landloser: 'Son',
      status: 'THRESHOLD_MET',
      land_owner: {
        owner_id: 'owner-c-001',
        full_name: 'Late Birendra Nath Das',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
        pan_last4: '5678',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: 'pool-c-001',
          share_acres: 1.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-c-001',
          plot_id: '101',
          form_i_claim_id: 'claim-1',
          form_i_claim_plot_id: 'cplot-1',
          share_register: {
            share_reg_id: 'sr-1',
            proposal_id: 'prop-1',
            schedule_id: '501',
            acq_mode_id: ACQ_MODE_ID.CBA,
            plot_id: '101',
            khatian_id: 'kh-1',
            owner_id: 'owner-c-001',
            claim_id: 'claim-1',
          },
        },
        {
          id: 'contrib-2',
          pool_id: 'pool-c-001',
          share_acres: 1.0,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-2',
          owner_id: 'owner-c-001',
          plot_id: '102',
          form_i_claim_id: 'claim-1',
          form_i_claim_plot_id: 'cplot-2',
          share_register: {
            share_reg_id: 'sr-2',
            proposal_id: 'prop-1',
            schedule_id: '502',
            acq_mode_id: ACQ_MODE_ID.CBA,
            plot_id: '102',
            khatian_id: 'kh-2',
            owner_id: 'owner-c-001',
            claim_id: 'claim-1',
          },
        },
      ],
    },
    project: {
      proj_cd: 'KOCP',
      proj_nm: 'Kunustoria OCP',
      mines: [
        {
          mine_cd: 'KOCP-MINE',
          mine_en: 'Kunustoria Colliery',
          is_primary: true,
          area_cd: 'KUNUSTORIA',
          area_en: 'Kunustoria Area',
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-c-001',
        claimant_name: 'Late Birendra Nath Das',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        epic_no_enc: encryptedEpic,
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
        form_i_claim_plot: [
          {
            id: 'cplot-1',
            form_i_claim_id: 'claim-1',
            share_reg_id: 'sr-1',
            khatian_id: 'kh-1',
            plot_id: '101',
            plot_schedule_id: '501',
            plot_no: '1928190521101',
            khatian_no: 'KH-101',
            khatian_type: '1',
            own_share_acres: 1.5,
            total_ror_area: 2.0,
          },
          {
            id: 'cplot-2',
            form_i_claim_id: 'claim-1',
            share_reg_id: 'sr-2',
            khatian_id: 'kh-2',
            plot_id: '102',
            plot_schedule_id: '502',
            plot_no: '1928190521102',
            khatian_no: 'KH-102',
            khatian_type: '1',
            own_share_acres: 1.0,
            total_ror_area: 1.5,
          },
        ],
      },
    },
    ownersById: {
      'owner-c-001': {
        owner_id: 'owner-c-001',
        full_name: 'Late Birendra Nath Das',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
        pan_last4: '5678',
      },
    },
    plotSchedulesById: {
      '501': {
        schedule_id: '501',
        proposal_id: 'prop-1',
        plot_no: '1928190521101',
        plot_number: 'LR 101',
        plot_ty: '1',
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '42',
        plot_id: '101',
        total_ror_area: 2.0,
        to_be_acquired_area: 1.5,
        mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '42' },
      },
      '502': {
        schedule_id: '502',
        proposal_id: 'prop-1',
        plot_no: '1928190521102',
        plot_number: 'LR 102',
        plot_ty: '1',
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '42',
        plot_id: '102',
        total_ror_area: 1.5,
        to_be_acquired_area: 1.0,
        mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '42' },
      },
    },
    proposalsById: {
      'prop-1': {
        proposal_id: 'prop-1',
        proposal_no: 'PROP/ECL/2026/01',
        mine_cd: 'KOCP-MINE',
        area_cd: 'KUNUSTORIA',
        proj_cd: 'KOCP',
        area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
        mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery' },
      },
    },
    pafFamily: {
      paf_id: 'PAF/KOCP/001',
      proposal_id: 'prop-1',
      proj_cd: 'KOCP',
      owner_id: 'owner-c-001',
      family_head_name: 'Late Birendra Nath Das',
      pan_last4: '5678',
      aadhaar_last4: '4321',
      category: 'OBC',
      sc_st_obc: 'OBC',
      has_disabled_member: false,
      socioeconomic: null,
      paf_family_member: [
        {
          member_id: 'mem-1',
          member_name: 'Subir Kumar Das',
          relation: 'Son',
          age: 28,
          gender: 'M',
          aadhaar_last4: '1234',
          pan_last4: '1234',
          is_dependent: true,
          owner_id: null,
        },
      ],
    },
  }
}

describe('FormCResolver (DI + Batched Query + 28 Form-C-Template Keys)', () => {
  let queryService: IDocumentQueryService
  let resolver: FormCResolver

  beforeEach(() => {
    vi.clearAllMocks()
    queryService = createMockQueryService()
    resolver = new FormCResolver(queryService)
  })

  it('throws if IDocumentQueryService is not injected', async () => {
    const uninjected = new FormCResolver()
    await expect(uninjected.resolve('app-c-001')).rejects.toThrow(
      'QueryService not injected into FormCResolver'
    )
  })

  it('delegates to IDocumentQueryService.getFormCContext exactly once and hydrates all 28 Form-C-Template.docx keys', async () => {
    const batch = buildSampleFormCBatchContext()
    vi.mocked(queryService.getFormCContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-c-001')

    expect(queryService.getFormCContext).toHaveBeenCalledTimes(1)
    expect(queryService.getFormCContext).toHaveBeenCalledWith('app-c-001')

    const expected28Keys = [
      'UnitName',
      'AreaName',
      'NomineeName',
      'NomineeFatherName',
      'PresentAddress',
      'PermanentAddress',
      'VoterCardNo',
      'AadhaarNo',
      'Gender',
      'Nationality',
      'Religion',
      'EducationalQualification',
      'TechnicalQualification',
      'CommunityCategory',
      'IsPhysicallyChallenged',
      'DisabilityDetails',
      'MedicalCertificatePageNo',
      'BelongsToECLFamily',
      'ECLEmployeeName',
      'PostingPlace',
      'EmployeeDesignation',
      'EmployeeUMNo',
      'GenealogyVerified',
      'RelationshipVerified',
      'VerifiedNominator',
      'RelationshipWithNominee',
      'UnitPersonnelOfficerSignature',
      'AreaPersonnelManagerSignature',
    ]
    for (const key of expected28Keys) {
      expect(result.fields).toHaveProperty(key)
    }

    // Legacy mismatched keys must NOT be emitted
    const legacyMismatchedKeys = [
      'NomineeFatherHusbandName',
      'CasteCategory',
      'PhysicallyChallengedFlag',
      'PhysicallyChallengedDetails',
      'MedicalCertPageNo',
      'EclFamilyFlag',
      'EclEmployeeName',
      'EclPosting',
      'EclDesignation',
      'EclUmNo',
      'GenealogicalChartVerified',
      'RelationshipComplyingNorms',
      'NominatorName',
      'UnitPersonnelOfficer',
      'AreaPersonnelManager',
    ]
    for (const legacyKey of legacyMismatchedKeys) {
      expect(result.fields).not.toHaveProperty(legacyKey)
    }

    expect(result.fields.UnitName).toBe('Kunustoria Colliery')
    expect(result.fields.AreaName).toBe('Kunustoria Area')
    expect(result.fields.NomineeName).toBe('Subir Kumar Das')
    expect(result.fields.NomineeFatherName).toBe('Late Birendra Nath Das')
    expect(result.fields.PresentAddress).toBe('Vill: Haripur, PO: Pandaveswar')
    expect(result.fields.PermanentAddress).toBe('Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman')
    expect(result.fields.VoterCardNo).toBe('WB/04/012/384910')
    expect(result.fields.AadhaarNo).toBe('•••• •••• 1234')
    expect(result.fields.Gender).toBe('Male')
    expect(result.fields.Nationality).toBe('Indian')
    expect(result.fields.Religion).toBe('Hindu')
    expect(result.fields.EducationalQualification).toBe('Diploma in Mining Engineering')
    expect(result.fields.TechnicalQualification).toBe('ITI Electrician')
    expect(result.fields.CommunityCategory).toBe('OBC')
    expect(result.fields.IsPhysicallyChallenged).toBe('No')
    expect(result.fields.DisabilityDetails).toBe('N/A')
    expect(result.fields.MedicalCertificatePageNo).toBe('N/A')
    expect(result.fields.BelongsToECLFamily).toBe('No')
    expect(result.fields.ECLEmployeeName).toBe('N/A')
    expect(result.fields.PostingPlace).toBe('N/A')
    expect(result.fields.EmployeeDesignation).toBe('N/A')
    expect(result.fields.EmployeeUMNo).toBe('N/A')
    expect(result.fields.GenealogyVerified).toBe('Yes')
    expect(result.fields.RelationshipVerified).toBe('Yes')
    expect(result.fields.VerifiedNominator).toBe('Late Birendra Nath Das')
    expect(result.fields.RelationshipWithNominee).toBe('Son')
    expect(result.fields.UnitPersonnelOfficerSignature).toBe('')
    expect(result.fields.AreaPersonnelManagerSignature).toBe('')
    expect(result.fields.Status).toBe(WORKFLOW_STAGE.AREA_VETTING)

    expect(result.tables.FamilyMembersTable).toHaveLength(2)
    expect(result.tables.LandSchedulesTable).toEqual([
      {
        sl_no: '1',
        landloser_name: 'Late Birendra Nath Das',
        mouza: 'Pandaveswar',
        plot_no: 'LR 101',
        khatian_no: 'KH-101',
        share_acres: '1.5000',
      },
      {
        sl_no: '2',
        landloser_name: 'Late Birendra Nath Das',
        mouza: 'Pandaveswar',
        plot_no: 'LR 102',
        khatian_no: 'KH-102',
        share_acres: '1.0000',
      },
    ])
  })

  it('decrypts epic_no_enc and aadhaar_no_enc via IdentityCryptoService and falls back to paf_family_member aadhaar_last4', async () => {
    const batch = buildSampleFormCBatchContext()
    batch.application!.form_v_data = {}
    vi.mocked(queryService.getFormCContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-c-001')

    expect(result.fields.VoterCardNo).toBe('WB/04/012/384910')
    expect(result.fields.AadhaarNo).toBe('•••• •••• 1234')
  })

  it('prioritizes context.form_data overrides over DB and config defaults', async () => {
    const batch = buildSampleFormCBatchContext()
    vi.mocked(queryService.getFormCContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-c-001', {
      form_data: {
        NomineeFatherName: 'Sri Birendra Nath Das (Verified)',
        AadhaarNo: '555566667788',
        TechnicalQualification: 'B.Tech Mining',
        IsPhysicallyChallenged: 'Yes',
        DisabilityDetails: 'Locomotor 40%',
        MedicalCertificatePageNo: 'Page 14 / CMO',
        BelongsToECLFamily: 'Yes',
        ECLEmployeeName: 'Ramesh Das',
        PostingPlace: 'Jhanjra Project',
        EmployeeDesignation: 'Overman',
        EmployeeUMNo: 'UM-908712',
        GenealogyVerified: 'Verified via Tehsildar Report',
        RelationshipVerified: 'Yes',
        VerifiedNominator: 'Birendra Nath Das',
        RelationshipWithNominee: 'Son',
      },
    })

    expect(result.fields.NomineeFatherName).toBe('Sri Birendra Nath Das (Verified)')
    expect(result.fields.AadhaarNo).toBe('•••• •••• 7788')
    expect(result.fields.TechnicalQualification).toBe('B.Tech Mining')
    expect(result.fields.IsPhysicallyChallenged).toBe('Yes')
    expect(result.fields.DisabilityDetails).toBe('Locomotor 40%')
    expect(result.fields.MedicalCertificatePageNo).toBe('Page 14 / CMO')
    expect(result.fields.BelongsToECLFamily).toBe('Yes')
    expect(result.fields.ECLEmployeeName).toBe('Ramesh Das')
    expect(result.fields.PostingPlace).toBe('Jhanjra Project')
    expect(result.fields.EmployeeDesignation).toBe('Overman')
    expect(result.fields.EmployeeUMNo).toBe('UM-908712')
    expect(result.fields.GenealogyVerified).toBe('Verified via Tehsildar Report')
    expect(result.fields.RelationshipVerified).toBe('Yes')
    expect(result.fields.VerifiedNominator).toBe('Birendra Nath Das')
    expect(result.fields.RelationshipWithNominee).toBe('Son')
  })

  it('uses real paf_family_member rows when form_c_data.family_members is absent and returns [] when neither exists', async () => {
    const batchWithPaf = buildSampleFormCBatchContext()
    batchWithPaf.application!.form_c_data = {}
    vi.mocked(queryService.getFormCContext).mockResolvedValue(batchWithPaf)

    const pafResult = await resolver.resolve('app-c-001')
    expect(pafResult.tables.FamilyMembersTable).toEqual([
      {
        sl_no: '1',
        member_name: 'Subir Kumar Das',
        relationship: 'Son',
        age: '28',
        employment_claimed: 'No',
      },
    ])

    const batchWithoutMembers = buildSampleFormCBatchContext()
    batchWithoutMembers.application!.form_c_data = {}
    batchWithoutMembers.pafFamily = null
    vi.mocked(queryService.getFormCContext).mockResolvedValue(batchWithoutMembers)

    const emptyResult = await resolver.resolve('app-c-001')
    expect(emptyResult.tables.FamilyMembersTable).toEqual([])
    expect(JSON.stringify(emptyResult.tables.FamilyMembersTable)).not.toContain('"age":"55"')
    expect(JSON.stringify(emptyResult.tables.FamilyMembersTable)).not.toContain('"age":"26"')
  })

  it('avoids hardcoded demographic/qualification fallbacks when fields are empty', async () => {
    const batch = buildSampleFormCBatchContext()
    batch.application!.nominee_gender = ''
    batch.application!.nominee_education = null
    batch.application!.form_v_data = {}
    batch.application!.form_vi_data = {}
    batch.application!.form_c_data = {}
    batch.application!.screening_data = {}
    batch.pool!.land_owner = null
    batch.pool!.relationship_with_landloser = null
    batch.ownersById = {}
    batch.claimsById = {}
    batch.pafFamily = null
    vi.mocked(queryService.getFormCContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-c-001')

    expect(result.fields.Gender).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.Religion).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.EducationalQualification).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.RelationshipWithNominee).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.GenealogyVerified).toBe(FORM_C_CONFIG.defaultGenealogyStatus)
    expect(result.fields.RelationshipVerified).toBe(FORM_C_CONFIG.defaultBooleanNo)
  })

  it('returns NOT_FOUND with empty tables and zero synthetic rows or new Date() fallbacks', async () => {
    vi.mocked(queryService.getFormCContext).mockResolvedValue(null)

    const result = await resolver.resolve('missing-app-id')

    expect(result.fields.Status).toBe(FORM_C_CONFIG.notFoundStatus)
    expect(result.fields.NomineeName).toBe(FORM_C_CONFIG.notAvailableLabel)
    expect(result.fields.Gender).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.Religion).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.EducationalQualification).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.fields.RelationshipWithNominee).toBe(FORM_C_CONFIG.emptyRefLabel)
    expect(result.tables.FamilyMembersTable).toEqual([])
    expect(result.tables.LandSchedulesTable).toEqual([])
    expect(result.fields).not.toHaveProperty('ScrutinyDate')
    expect(result.fields).not.toHaveProperty('VerificationDate')
    expect(JSON.stringify(result)).not.toContain('2.0000')
    expect(JSON.stringify(result)).not.toContain('"age":"55"')
    expect(JSON.stringify(result)).not.toContain('"age":"26"')
  })

  it('catches getFormCContext errors cleanly and returns ERROR status with empty tables', async () => {
    vi.mocked(queryService.getFormCContext).mockRejectedValue(
      new Error('Database timeout while loading Form-C batch')
    )

    const result = await resolver.resolve('app-err')

    expect(result.fields.Status).toBe(FORM_C_CONFIG.errorStatus)
    expect(result.fields.Error).toBe('Database timeout while loading Form-C batch')
    expect(result.tables.FamilyMembersTable).toEqual([])
    expect(result.tables.LandSchedulesTable).toEqual([])
  })
})
