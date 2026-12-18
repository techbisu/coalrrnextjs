import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormBResolver } from '@/modules/document-engine/application/resolvers/FormBResolver'
import {
  FormBBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import { FORM_B_CONFIG } from '@/core/config/document-engine.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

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

function buildSampleFormBBatchContext(): FormBBatchContext {
  return {
    application: {
      application_id: 'app-b-001',
      application_code: 'EMP/ECL/2026/001',
      proj_cd: 'KOCP',
      pool_id: 'pool-b-001',
      nominee_name: 'Amit Sharma',
      state: 'UNIT_SUBMITTED',
      form_v_data: {
        father_husband_name: 'Rajesh Sharma',
      },
      publication_data: null,
      publication_expires_ts: 1764230400,
      entry_ts: 1762416000,
      proposal_details: null,
      project: {
        proj_cd: 'KOCP',
        proj_nm: 'Kunustoria OCP',
      },
    },
    pool: {
      pool_id: 'pool-b-001',
      proj_cd: 'KOCP',
      nominee_name: 'Amit Sharma',
      pooled_acreage: 2.5,
      threshold_met: true,
      owner_id: 'owner-1',
      land_owner: {
        owner_id: 'owner-1',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
      },
      project: {
        proj_cd: 'KOCP',
        proj_nm: 'Kunustoria OCP',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: 'pool-b-001',
          share_acres: 1.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-1',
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
            owner_id: 'owner-1',
            claim_id: 'claim-1',
          },
        },
        {
          id: 'contrib-2',
          pool_id: 'pool-b-001',
          share_acres: 1.0,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-2',
          owner_id: 'owner-2',
          plot_id: '102',
          form_i_claim_id: 'claim-2',
          form_i_claim_plot_id: 'cplot-2',
          share_register: {
            share_reg_id: 'sr-2',
            proposal_id: 'prop-2',
            schedule_id: '502',
            acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
            plot_id: '102',
            khatian_id: 'kh-2',
            owner_id: 'owner-2',
            claim_id: 'claim-2',
          },
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-1',
        claimant_name: 'Rajesh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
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
            total_ror_area: 3.0,
          },
        ],
      },
      'claim-2': {
        id: 'claim-2',
        claim_code: 'CLM-2026-002',
        owner_id: 'owner-2',
        claimant_name: 'Suresh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
        form_i_claim_plot: [
          {
            id: 'cplot-2',
            form_i_claim_id: 'claim-2',
            share_reg_id: 'sr-2',
            khatian_id: 'kh-2',
            plot_id: '102',
            plot_schedule_id: '502',
            plot_no: '1928190521102',
            khatian_no: 'KH-202',
            khatian_type: '1',
            own_share_acres: 1.0,
            total_ror_area: 2.0,
          },
        ],
      },
    },
    ownersById: {
      'owner-1': {
        owner_id: 'owner-1',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
      },
      'owner-2': {
        owner_id: 'owner-2',
        full_name: 'Suresh Sharma',
        owner_type: 'PERSON',
      },
    },
    proposal: {
      proposal_id: 'prop-1',
      proposal_no: 'PROP/ECL/2026/01',
      proposal_dt: new Date('2026-01-15'),
      mine_cd: 'KOCP-MINE',
      area_cd: 'KUNUSTORIA',
      proj_cd: 'KOCP',
      acq_mode_id: ACQ_MODE_ID.CBA,
      purpose_justification: 'Open cast coal mining expansion',
      pr_scheme_ref_no: 'PR/KOCP/2026/12',
      cmd_admin_approval_ref: 'CMD/ECL/2026/APRV/09',
      tot_acq_area: 120.0,
      tot_aprv_area: 110.5,
      notification_dt: null,
      employment_proposed_count: 45,
      employment_system: 'PACKAGE_DEAL',
      gazette_s4_ref: 'S.O. 101(E)',
      gazette_s7_ref: 'S.O. 202(E)',
      gazette_s9_ref: 'S.O. 303(E)',
      gazette_s11_ref: null,
      deed_reg_no: 'DEED/ADSR/2026/77',
      deed_reg_dt: new Date('2026-07-10'),
      state_la_ref: null,
      s19_notified_dt: null,
      mutation_order_no: 'MUT/ECL/2026/55',
      mutation_dt: new Date('2026-09-01'),
      overall_status: WORKFLOW_STAGE.VERIFIED,
      project: {
        proj_cd: 'KOCP',
        proj_nm: 'Kunustoria OCP',
      },
      area: {
        area_cd: 'KUNUSTORIA',
        area_en: 'Kunustoria Area',
      },
      mine: {
        mine_cd: 'KOCP-MINE',
        mine_en: 'Kunustoria Colliery',
      },
      acqu_mode: {
        acq_mode_id: ACQ_MODE_ID.CBA,
        aquisition_method: 'CBA (A&D) Act 1957',
      },
    },
    plotSchedulesByKey: {
      'schedule:501': {
        schedule_id: '501',
        proposal_id: 'prop-1',
        plot_no: '1928190521101',
        plot_number: 'LR 101',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '42',
        plot_id: '101',
        total_ror_area: 3.0,
        to_be_acquired_area: 1.5,
        total_poss_area: 1.5,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Madhaipur',
          jl_no: '42',
        },
        acq_proposal: {
          proposal_id: 'prop-1',
          proposal_no: 'PROP/ECL/2026/01',
          acq_mode_id: ACQ_MODE_ID.CBA,
          acqu_mode: {
            acq_mode_id: ACQ_MODE_ID.CBA,
            aquisition_method: 'CBA (A&D) Act 1957',
          },
        },
      },
      'schedule:502': {
        schedule_id: '502',
        proposal_id: 'prop-2',
        plot_no: '1928190521102',
        plot_number: 'LR 102',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '43',
        plot_id: '102',
        total_ror_area: 2.0,
        to_be_acquired_area: 1.0,
        total_poss_area: 1.0,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Kajora',
          jl_no: '43',
        },
        acq_proposal: {
          proposal_id: 'prop-2',
          proposal_no: 'PROP/DP/2026/02',
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          acqu_mode: null,
        },
      },
    },
    possessionRecord: {
      possession_id: 'poss-1',
      proposal_id: 'prop-1',
      claim_id: 'claim-1',
      status: 'SIGNED_LOCKED',
      client_ts: 1762416000,
      taken_ts: 1762416000,
      collector_signed_date: new Date('2026-10-15'),
      deed_reference: null,
      collector_memo_no: 'MEMO/2026/12',
    },
    grievances: [
      {
        id: 'grv-1',
        grievance_code: 'GRV-001',
        claim_id: 'claim-1',
        capa_status: 'RESOLVED',
        resolution_type: 'DISMISSED',
        resolution_note: 'Boundary clarified',
      },
    ],
  }
}

describe('FormBResolver (DI + Batched Query + 36 Form-B-Template Keys)', () => {
  let queryService: IDocumentQueryService
  let resolver: FormBResolver

  beforeEach(() => {
    vi.clearAllMocks()
    queryService = createMockQueryService()
    resolver = new FormBResolver(queryService)
  })

  it('throws if IDocumentQueryService is not injected', async () => {
    const uninjected = new FormBResolver()
    await expect(uninjected.resolve('app-b-001')).rejects.toThrow(
      'QueryService not injected into FormBResolver'
    )
  })

  it('delegates to IDocumentQueryService.getFormBContext exactly once and hydrates all 36 Form-B-Template.docx keys', async () => {
    const batch = buildSampleFormBBatchContext()
    vi.mocked(queryService.getFormBContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-b-001')

    expect(queryService.getFormBContext).toHaveBeenCalledTimes(1)
    expect(queryService.getFormBContext).toHaveBeenCalledWith('app-b-001')

    // All 25 scalar fields + Plots array + 4 signature keys = 36 template tags
    const expectedScalarKeys = [
      'UnitName',
      'NomineeName',
      'LandOwnerNames',
      'AcquisitionApprovalRef',
      'ApprovedLandArea',
      'AcquisitionMode',
      'PackageDealReference',
      'RelaxationReference',
      'PossessedArea',
      'TotalLandOffered',
      'WebsitePublicationDate',
      'AcquisitionPurpose',
      'ObjectionStatus',
      'DeedNumber',
      'PhysicalPossessionDate',
      'WorkingAreaStatus',
      'PreviousAcquisitionStatus',
      'ErstwhileManagementStatus',
      'NationalizationDamageStatus',
      'StateGovernmentLandStatus',
      'MutationStatus',
      'LandInventoryStatus',
      'LandClerkSignature',
      'SurveyorSignature',
      'ManagerSignature',
      'AgentSignature',
    ]
    for (const key of expectedScalarKeys) {
      expect(result.fields).toHaveProperty(key)
    }
    expect(result.fields).not.toHaveProperty('SurveyOfficerSignature')

    expect(result.fields.UnitName).toBe('Kunustoria Colliery / Kunustoria Area')
    expect(result.fields.NomineeName).toBe('Amit Sharma')
    expect(result.fields.LandOwnerNames).toBe('Rajesh Sharma, Suresh Sharma')
    expect(result.fields.AcquisitionApprovalRef).toBe('CMD/ECL/2026/APRV/09')
    expect(result.fields.ApprovedLandArea).toBe('110.5000 acres | 45 employment')
    expect(result.fields.AcquisitionMode).toBe('CBA (A&D) Act 1957 (S.O. 303(E))')
    expect(result.fields.PackageDealReference).toBe('PR/KOCP/2026/12')
    expect(result.fields.RelaxationReference).toBe(FORM_B_CONFIG.defaultRelaxationNoRef)
    expect(result.fields.PossessedArea).toBe('2.5000')
    expect(result.fields.TotalLandOffered).toBe('2.5000')
    expect(result.fields.WebsitePublicationDate).toBe('06/11/2025')
    expect(result.fields.PhysicalPossessionDate).toBe('06/11/2025')
    expect(result.fields.AcquisitionPurpose).toBe('Open cast coal mining expansion')
    expect(result.fields.ObjectionStatus).toBe('1 objection(s) received and resolved (Nil pending)')
    expect(result.fields.DeedNumber).toBe('DEED/ADSR/2026/77 dt. 10/07/2026')
    expect(result.fields.MutationStatus).toBe('MUT/ECL/2026/55 dt. 01/09/2026')

    // Plots loop (11 keys per row) in both fields.Plots and tables.Plots
    expect(result.tables.Plots).toHaveLength(2)
    expect(result.fields.Plots).toEqual(result.tables.Plots)

    const row1 = result.tables.Plots[0]
    expect(row1).toEqual({
      SerialNo: '1',
      LandLoserName: 'Rajesh Sharma',
      Mouza: 'Madhaipur',
      PlotNo: 'LR 101',
      TotalArea: '3.0000',
      ApprovedArea: '1.5000',
      KhatianNo: 'KH-101',
      DirectPurchaseArea: '0.0000',
      CBAArea: '1.5000',
      LAArea: '0.0000',
      PlotTotalPossessedArea: '1.5000',
    })

    const row2 = result.tables.Plots[1]
    expect(row2).toEqual({
      SerialNo: '2',
      LandLoserName: 'Suresh Sharma',
      Mouza: 'Kajora',
      PlotNo: 'LR 102',
      TotalArea: '2.0000',
      ApprovedArea: '1.0000',
      KhatianNo: 'KH-202',
      DirectPurchaseArea: '1.0000',
      CBAArea: '0.0000',
      LAArea: '0.0000',
      PlotTotalPossessedArea: '1.0000',
    })
  })

  it('hydrates Plots from proposal plot_schedule fallback and routes ACQ_MODE_ID.RFCTLARR into LAArea', async () => {
    const batch = buildSampleFormBBatchContext()
    batch.application = null
    batch.pool = null
    batch.proposal!.acq_mode_id = ACQ_MODE_ID.RFCTLARR
    batch.proposal!.acqu_mode = null
    batch.proposal!.gazette_s4_ref = null
    batch.proposal!.gazette_s7_ref = null
    batch.proposal!.gazette_s9_ref = null
    batch.proposal!.state_la_ref = 'LA/WB/2026/19'
    batch.plotSchedulesByKey = {
      'schedule:599': {
        schedule_id: '599',
        proposal_id: 'prop-1',
        plot_no: '1928190521105',
        plot_number: 'LR 105',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '58',
        plot_id: '105',
        total_ror_area: 4.5,
        to_be_acquired_area: 3.25,
        total_poss_area: 3.25,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Shyamsundarpur',
          jl_no: '58',
        },
        acq_proposal: {
          proposal_id: 'prop-1',
          proposal_no: 'PROP/ECL/2026/01',
          acq_mode_id: ACQ_MODE_ID.RFCTLARR,
          acqu_mode: null,
        },
      },
    }
    vi.mocked(queryService.getFormBContext).mockResolvedValue(batch)

    const result = await resolver.resolve('prop-1')

    expect(result.fields.AcquisitionMode).toBe(
      `${FORM_B_CONFIG.acqModeReferenceLabels[ACQ_MODE_ID.RFCTLARR]} (LA/WB/2026/19)`
    )
    expect(result.tables.Plots).toHaveLength(1)
    expect(result.tables.Plots[0]).toEqual({
      SerialNo: '1',
      LandLoserName: 'Rajesh Sharma, Suresh Sharma',
      Mouza: 'Shyamsundarpur',
      PlotNo: 'LR 105',
      TotalArea: '4.5000',
      ApprovedArea: '3.2500',
      KhatianNo: 'JL 58',
      DirectPurchaseArea: '0.0000',
      CBAArea: '0.0000',
      LAArea: '3.2500',
      PlotTotalPossessedArea: '3.2500',
    })
    expect(result.fields.PossessedArea).toBe('3.2500')
    expect(result.fields.TotalLandOffered).toBe('3.2500')
  })

  it('converts epoch seconds via * 1000 cleanly and avoids 1970 or new Date() fallbacks', async () => {
    const batch = buildSampleFormBBatchContext()
    batch.proposal!.notification_dt = null
    batch.possessionRecord = {
      possession_id: 'poss-epoch',
      proposal_id: 'prop-1',
      claim_id: null,
      status: 'SIGNED_LOCKED',
      client_ts: 1762416000,
      taken_ts: 1762416000,
      collector_signed_date: null,
      deed_reference: 'REG-DEED-55',
      collector_memo_no: null,
    }
    batch.proposal!.deed_reg_no = null
    batch.proposal!.deed_reg_dt = null
    vi.mocked(queryService.getFormBContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-b-001')

    expect(result.fields.WebsitePublicationDate).toBe('06/11/2025')
    expect(result.fields.PhysicalPossessionDate).toBe('06/11/2025')
    expect(result.fields.WebsitePublicationDate).not.toContain('1970')
    expect(result.fields.PhysicalPossessionDate).not.toContain('1970')
    expect(result.fields.DeedNumber).toBe('REG-DEED-55')
  })

  it('prioritizes context.form_data overrides over DB/config defaults for all 10 statutory/editable fields', async () => {
    const batch = buildSampleFormBBatchContext()
    batch.grievances = [
      {
        id: 'grv-open',
        grievance_code: 'GRV-002',
        claim_id: 'claim-1',
        capa_status: 'OPEN',
        resolution_type: null,
        resolution_note: null,
      },
    ]
    vi.mocked(queryService.getFormBContext).mockResolvedValue(batch)

    const result = await resolver.resolve('app-b-001', {
      form_data: {
        PackageDealReference: 'CIL/PKG/2026/OVERRIDE',
        RelaxationReference: 'BOARD/RELAX/2026/7',
        ObjectionStatus: 'All objections settled in Gram Sabha dated 12/10/2026',
        WorkingAreaStatus: 'Yes, within approved OCP boundary',
        PreviousAcquisitionStatus: 'Verified clean — never acquired before',
        ErstwhileManagementStatus: 'No erstwhile acquisition',
        NationalizationDamageStatus: 'No pre-1973 damage',
        StateGovernmentLandStatus: 'No state govt vested parcel',
        MutationStatus: 'Mutated via Case No. 88/2026',
        LandInventoryStatus: 'Entered in Register Page 44 & Digital Inventory',
      },
    })

    expect(result.fields.PackageDealReference).toBe('CIL/PKG/2026/OVERRIDE')
    expect(result.fields.RelaxationReference).toBe('BOARD/RELAX/2026/7')
    expect(result.fields.ObjectionStatus).toBe('All objections settled in Gram Sabha dated 12/10/2026')
    expect(result.fields.WorkingAreaStatus).toBe('Yes, within approved OCP boundary')
    expect(result.fields.PreviousAcquisitionStatus).toBe('Verified clean — never acquired before')
    expect(result.fields.ErstwhileManagementStatus).toBe('No erstwhile acquisition')
    expect(result.fields.NationalizationDamageStatus).toBe('No pre-1973 damage')
    expect(result.fields.StateGovernmentLandStatus).toBe('No state govt vested parcel')
    expect(result.fields.MutationStatus).toBe('Mutated via Case No. 88/2026')
    expect(result.fields.LandInventoryStatus).toBe('Entered in Register Page 44 & Digital Inventory')
  })

  it('returns NOT_FOUND with empty Plots array and zero fabricated fallback rows or new Date()', async () => {
    vi.mocked(queryService.getFormBContext).mockResolvedValue(null)

    const result = await resolver.resolve('missing-id')

    expect(result.fields.Status).toBe(FORM_B_CONFIG.notFoundStatus)
    expect(result.fields.Plots).toEqual([])
    expect(result.tables.Plots).toEqual([])
    expect(result.fields.PhysicalPossessionDate).toBe(FORM_B_CONFIG.emptyRefLabel)
    expect(result.fields.WebsitePublicationDate).toBe(FORM_B_CONFIG.emptyRefLabel)
    expect(result.fields.PossessedArea).toBe('0.0000')
    expect(result.fields.TotalLandOffered).toBe('0.0000')
    expect(JSON.stringify(result)).not.toContain('Colliery Mouza')
    expect(JSON.stringify(result)).not.toContain('"PlotNo":"101"')
  })

  it('catches getFormBContext errors cleanly and returns ERROR status with empty Plots', async () => {
    vi.mocked(queryService.getFormBContext).mockRejectedValue(
      new Error('Database timeout while loading Form-B batch')
    )

    const result = await resolver.resolve('app-err')

    expect(result.fields.Status).toBe(FORM_B_CONFIG.errorStatus)
    expect(result.fields.Error).toBe('Database timeout while loading Form-B batch')
    expect(result.fields.Plots).toEqual([])
    expect(result.tables.Plots).toEqual([])
  })
})
