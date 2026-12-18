import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormCResolver } from '@/modules/document-engine/application/resolvers/FormCResolver'
import { FormBResolver } from '@/modules/document-engine/application/resolvers/FormBResolver'
import { FormDCompensationRegisterResolver } from '@/modules/document-engine/application/resolvers/FormDCompensationRegisterResolver'
import { FormVIIIResolver } from '@/modules/document-engine/application/resolvers/FormVIIIResolver'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import type {
  FormBBatchContext,
  FormCBatchContext,
  FormDBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import { FORM_B_CONFIG, FORM_C_CONFIG, FORM_D_CONFIG } from '@/core/config/document-engine.config'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    record: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    acq_proposal: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    order: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    form_d_ledger: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    compensation_payroll: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    form_i_claim: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    area: {
      findFirst: vi.fn(),
    },
    mine: {
      findFirst: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
}))

describe('Phase 2 Statutory Document Resolvers: Form-B, Form-C, Form-D, Form-VIII', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // =========================================================================
  // 1. FormCResolver Tests
  // =========================================================================
  describe('FormCResolver (Relationship Scrutiny Certificate)', () => {
    let mockQueryService: IDocumentQueryService
    let resolver: FormCResolver

    beforeEach(() => {
      mockQueryService = {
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
        getFileStoragePath: vi.fn(),
      }
      resolver = new FormCResolver(mockQueryService)
    })

    it('resolves 12 statutory personnel scrutiny items, 28 Form-C-Template keys, and tables via IDocumentQueryService', async () => {
      const encryptedEpic = IdentityCryptoService.encrypt('WB/01/123/456789')
      const mockBatch: FormCBatchContext = {
        application: {
          application_id: 'app-c-101',
          application_code: 'EMP/KOC/2026/042',
          proj_cd: 'KOCP-2026',
          pool_id: 'pool-c-101',
          job_serial_no: 42,
          job_serial_code: 'EMP-PROP-42',
          nominee_name: 'Subir Kumar Das',
          nominee_gender: 'M',
          nominee_category: 'OBC',
          nominee_dob: new Date('1998-05-15'),
          nominee_education: 'Diploma in Mining Engineering',
          nominee_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
          nominee_phone: '9876543210',
          nominee_pan_hash: 'pan-hash-subir',
          nominee_owner_id: null,
          state: 'SCREENING_VERIFIED',
          form_v_data: {
            NomineeName: 'Subir Kumar Das',
            FatherHusbandName: 'Late Birendra Nath Das',
            PresentAddress: 'Vill: Haripur, PO: Pandaveswar',
            AadhaarNo: '987654321234',
          },
          form_vi_data: {
            Relationship: 'Son',
          },
          form_c_data: {
            candidate_name: 'Subir Kumar Das',
            candidate_relation_to_owner: 'Son',
            nominator_name: 'Late Birendra Nath Das',
            genealogy_verified: 'Yes',
            relationship_verified: 'Yes',
            ecl_family_flag: 'No',
            physically_challenged_flag: 'No',
            family_members: [
              {
                name: 'Late Birendra Nath Das',
                relationship: 'Father (Deceased Landowner)',
                age: '—',
                employment_claimed: 'No',
              },
              {
                name: 'Asha Rani Das',
                relationship: 'Mother',
                age: '52',
                employment_claimed: 'No',
              },
              {
                name: 'Subir Kumar Das',
                relationship: 'Son (Nominee Candidate)',
                age: '28',
                employment_claimed: 'Yes (Candidate)',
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
          pool_id: 'pool-c-101',
          proj_cd: 'KOCP-2026',
          owner_id: 'owner-c-1',
          nominee_name: 'Subir Kumar Das',
          nominee_pan_hash: 'pan-hash-subir',
          nominee_pan_last4: '1234',
          pooled_acreage: 2.5,
          relationship_with_landloser: 'Son',
          status: WORKFLOW_STAGE.VERIFIED,
          land_owner: {
            owner_id: 'owner-c-1',
            full_name: 'Late Birendra Nath Das',
            owner_type: 'PERSON',
            nationality: 'Indian',
            religion: 'Hindu',
            caste_category: 'OBC',
            present_address: 'Vill: Haripur, PO: Pandaveswar',
            permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
            pan_last4: '9988',
          },
          contributions: [
            {
              id: 'contrib-1',
              pool_id: 'pool-c-101',
              share_acres: 1.5,
              status: 'ACTIVE',
              nomination_source: 'PORTAL',
              share_reg_id: 'sr-1',
              owner_id: 'owner-c-1',
              plot_id: '101',
              form_i_claim_id: 'claim-1',
              form_i_claim_plot_id: 'cplot-1',
              share_register: {
                share_reg_id: 'sr-1',
                proposal_id: 'prop-c-1',
                schedule_id: '501',
                acq_mode_id: ACQ_MODE_ID.CBA,
                plot_id: '101',
                khatian_id: 'kh-1',
                owner_id: 'owner-c-1',
                claim_id: 'claim-1',
              },
            },
            {
              id: 'contrib-2',
              pool_id: 'pool-c-101',
              share_acres: 1.0,
              status: 'ACTIVE',
              nomination_source: 'PORTAL',
              share_reg_id: 'sr-2',
              owner_id: 'owner-c-1',
              plot_id: '102',
              form_i_claim_id: 'claim-1',
              form_i_claim_plot_id: 'cplot-2',
              share_register: {
                share_reg_id: 'sr-2',
                proposal_id: 'prop-c-1',
                schedule_id: '502',
                acq_mode_id: ACQ_MODE_ID.CBA,
                plot_id: '102',
                khatian_id: 'kh-2',
                owner_id: 'owner-c-1',
                claim_id: 'claim-1',
              },
            },
          ],
        },
        project: {
          proj_cd: 'KOCP-2026',
          proj_nm: 'Kunustoria Open Cast Project',
          mines: [
            {
              mine_cd: 'KOCP',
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
            claim_code: 'CLM-C-001',
            owner_id: 'owner-c-1',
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
                khatian_no: '45/1',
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
                khatian_no: '45/2',
                khatian_type: '1',
                own_share_acres: 1.0,
                total_ror_area: 1.5,
              },
            ],
          },
        },
        ownersById: {
          'owner-c-1': {
            owner_id: 'owner-c-1',
            full_name: 'Late Birendra Nath Das',
            owner_type: 'PERSON',
            nationality: 'Indian',
            religion: 'Hindu',
            caste_category: 'OBC',
            present_address: 'Vill: Haripur, PO: Pandaveswar',
            permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
            pan_last4: '9988',
          },
        },
        plotSchedulesById: {
          '501': {
            schedule_id: '501',
            proposal_id: 'prop-c-1',
            plot_no: '1928190521101',
            plot_number: 'LR 101',
            plot_ty: '1',
            state_lgd: '19',
            mouza_lgd: '2819052',
            jl_no: '45',
            plot_id: '101',
            total_ror_area: 2.0,
            to_be_acquired_area: 1.5,
            mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
          },
          '502': {
            schedule_id: '502',
            proposal_id: 'prop-c-1',
            plot_no: '1928190521102',
            plot_number: 'LR 102',
            plot_ty: '1',
            state_lgd: '19',
            mouza_lgd: '2819052',
            jl_no: '45',
            plot_id: '102',
            total_ror_area: 1.5,
            to_be_acquired_area: 1.0,
            mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
          },
        },
        proposalsById: {
          'prop-c-1': {
            proposal_id: 'prop-c-1',
            proposal_no: 'PROP/KOC/2026/01',
            mine_cd: 'KOCP',
            area_cd: 'KUNUSTORIA',
            proj_cd: 'KOCP-2026',
            area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
            mine: { mine_cd: 'KOCP', mine_en: 'Kunustoria Colliery' },
          },
        },
        pafFamily: null,
      }

      vi.mocked(mockQueryService.getFormCContext).mockResolvedValue(mockBatch)

      const result = await resolver.resolve('app-c-101')

      expect(mockQueryService.getFormCContext).toHaveBeenCalledTimes(1)
      expect(mockQueryService.getFormCContext).toHaveBeenCalledWith('app-c-101')

      // Assertions on Header and Unit
      expect(result.fields.ApplicationCode).toBe('EMP/KOC/2026/042')
      expect(result.fields.UnitName).toBe('Kunustoria Colliery')
      expect(result.fields.AreaName).toBe('Kunustoria Area')

      // Assertions on Nominee / Candidate bio-data (28 canonical keys)
      expect(result.fields.NomineeName).toBe('Subir Kumar Das')
      expect(result.fields.NomineeFatherName).toBe('Late Birendra Nath Das')
      expect(result.fields.Gender).toBe('Male')
      expect(result.fields.Nationality).toBe('Indian')
      expect(result.fields.Religion).toBe('Hindu')
      expect(result.fields.EducationalQualification).toBe('Diploma in Mining Engineering')
      expect(result.fields.CommunityCategory).toBe('OBC')
      expect(result.fields.VoterCardNo).toBe('WB/01/123/456789')
      expect(result.fields.AadhaarNo).toBe('•••• •••• 1234')
      expect(result.fields.IsPhysicallyChallenged).toBe('No')
      expect(result.fields.BelongsToECLFamily).toBe('No')
      expect(result.fields.GenealogyVerified).toBe('Yes')
      expect(result.fields.RelationshipVerified).toBe('Yes')
      expect(result.fields.VerifiedNominator).toBe('Late Birendra Nath Das')
      expect(result.fields.RelationshipWithNominee).toBe('Son')

      // Assertions on Signatory placeholders
      expect(result.fields.UnitPersonnelOfficerSignature).toBe('')
      expect(result.fields.AreaPersonnelManagerSignature).toBe('')

      // Assertions on Tables
      expect(result.tables.FamilyMembersTable).toHaveLength(3)
      expect(result.tables.FamilyMembersTable[0].member_name).toBe('Late Birendra Nath Das')
      expect(result.tables.LandSchedulesTable).toHaveLength(2)
      expect(result.tables.LandSchedulesTable[0].plot_no).toBe('LR 101')
      expect(result.tables.LandSchedulesTable[0].mouza).toBe('Pandaveswar')
      expect(result.tables.LandSchedulesTable[0].khatian_no).toBe('45/1')
      expect(result.tables.LandSchedulesTable[0].share_acres).toBe('1.5000')
    })

    it('returns safe fallback defaults with NOT_FOUND status when entity is missing', async () => {
      vi.mocked(mockQueryService.getFormCContext).mockResolvedValue(null)

      const result = await resolver.resolve('unknown-app-id')

      expect(result.fields.Status).toBe(FORM_C_CONFIG.notFoundStatus)
      expect(result.fields.NomineeName).toBe(FORM_C_CONFIG.notAvailableLabel)
      expect(result.tables.FamilyMembersTable).toEqual([])
      expect(result.tables.LandSchedulesTable).toEqual([])
    })

    it('catches exceptions and returns an error result gracefully', async () => {
      vi.mocked(mockQueryService.getFormCContext).mockRejectedValue(
        new Error('DB Connection Timeout')
      )

      const result = await resolver.resolve('app-err')

      expect(result.fields.Status).toBe(FORM_C_CONFIG.errorStatus)
      expect(result.fields.Error).toContain('DB Connection Timeout')
      expect(result.tables.FamilyMembersTable).toEqual([])
      expect(result.tables.LandSchedulesTable).toEqual([])
    })
  })

  // =========================================================================
  // 2. FormBResolver Tests
  // =========================================================================
  describe('FormBResolver (Colliery Possession Certificate)', () => {
    let mockQueryService: IDocumentQueryService
    let resolver: FormBResolver

    beforeEach(() => {
      mockQueryService = {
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
        getFileStoragePath: vi.fn(),
      }
      resolver = new FormBResolver(mockQueryService)
    })

    it('resolves 18 statutory items, 36 template placeholders, and Plots loop via IDocumentQueryService', async () => {
      const mockBatch: FormBBatchContext = {
        application: null,
        pool: null,
        claimsById: {
          'claim-b-001': {
            id: 'claim-b-001',
            claim_code: 'CLM/ECL/2026/001',
            owner_id: 'owner-b-001',
            claimant_name: 'Biren Roy',
            ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
            form_i_claim_plot: [
              {
                id: 'cplot-b-1',
                form_i_claim_id: 'claim-b-001',
                share_reg_id: 'sr-b-1',
                khatian_id: 'kh-b-1',
                plot_id: '101',
                plot_schedule_id: '1',
                plot_no: '101',
                khatian_no: 'KH-45/1',
                khatian_type: '1',
                own_share_acres: 5.2,
                total_ror_area: 5.2,
              },
            ],
          },
        },
        ownersById: {
          'owner-b-001': {
            owner_id: 'owner-b-001',
            full_name: 'Biren Roy',
            owner_type: 'PERSON',
          },
        },
        proposal: {
          proposal_id: 'prop-001',
          proposal_no: 'PROP/ECL/2026/088',
          proposal_dt: new Date('2026-01-10'),
          mine_cd: 'KOCP-MINE',
          area_cd: 'KUNUSTORIA',
          proj_cd: 'KOCP',
          acq_mode_id: ACQ_MODE_ID.CBA,
          purpose_justification: 'Open cast coal mining excavation and OB dump',
          pr_scheme_ref_no: 'PR-SCH-500-ACRES',
          cmd_admin_approval_ref: 'CMD/ECL/2026/APRV/101',
          tot_acq_area: 150.0,
          tot_aprv_area: 150.0,
          notification_dt: null,
          employment_proposed_count: 50,
          employment_system: 'PACKAGE_DEAL',
          gazette_s4_ref: null,
          gazette_s7_ref: null,
          gazette_s9_ref: 'S.O. 452(E) CBA Act u/s 9(1)',
          gazette_s11_ref: null,
          deed_reg_no: null,
          deed_reg_dt: null,
          state_la_ref: null,
          s19_notified_dt: null,
          mutation_order_no: 'MUT/REV/2026/99',
          mutation_dt: new Date('2026-08-20'),
          overall_status: WORKFLOW_STAGE.VERIFIED,
          project: {
            proj_cd: 'KOCP',
            proj_nm: 'Kunustoria OCP',
          },
          area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
          mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery' },
          acqu_mode: {
            acq_mode_id: ACQ_MODE_ID.CBA,
            aquisition_method: 'CBA (A&D) Act 1957',
          },
        },
        plotSchedulesByKey: {
          'schedule:1': {
            schedule_id: '1',
            proposal_id: 'prop-001',
            plot_no: '101',
            plot_number: 'LR 101',
            plot_ty: '1',
            bata_no: null,
            state_lgd: '19',
            mouza_lgd: '2819052',
            jl_no: '45',
            plot_id: '101',
            total_ror_area: 5.2,
            to_be_acquired_area: 5.2,
            total_poss_area: 5.2,
            mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
          },
          'schedule:2': {
            schedule_id: '2',
            proposal_id: 'prop-001',
            plot_no: '102',
            plot_number: 'LR 102',
            plot_ty: '1',
            bata_no: null,
            state_lgd: '19',
            mouza_lgd: '2819052',
            jl_no: '45',
            plot_id: '102',
            total_ror_area: 3.8,
            to_be_acquired_area: 3.8,
            total_poss_area: 3.8,
            mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
          },
        },
        possessionRecord: {
          possession_id: 'poss-rec-001',
          proposal_id: 'prop-001',
          claim_id: 'claim-b-001',
          status: 'SIGNED_LOCKED',
          client_ts: 1762416000,
          taken_ts: 1762416000,
          collector_signed_date: new Date('2026-10-15'),
          deed_reference: null,
          collector_memo_no: null,
        },
        grievances: [],
      }

      vi.mocked(mockQueryService.getFormBContext).mockResolvedValue(mockBatch)

      const result = await resolver.resolve('poss-rec-001', {
        nominee_name: 'Anupam Roy',
      })

      expect(mockQueryService.getFormBContext).toHaveBeenCalledTimes(1)

      // Header & Approval
      expect(result.fields.UnitName).toBe('Kunustoria Colliery / Kunustoria Area')
      expect(result.fields.NomineeName).toBe('Anupam Roy')
      expect(result.fields.LandOwnerNames).toBe('Biren Roy')
      expect(result.fields.AcquisitionApprovalRef).toBe('CMD/ECL/2026/APRV/101')
      expect(result.fields.ApprovedLandArea).toBe('150.0000 acres | 50 employment')
      expect(result.fields.AcquisitionMode).toBe('CBA (A&D) Act 1957 (S.O. 452(E) CBA Act u/s 9(1))')
      expect(result.fields.PackageDealReference).toBe('PR-SCH-500-ACRES')
      expect(result.fields.RelaxationReference).toBe(FORM_B_CONFIG.defaultRelaxationNoRef)

      // Totals, Dates (* 1000 epoch fix), Purpose & Deed
      expect(result.fields.PossessedArea).toBe('9.0000')
      expect(result.fields.TotalLandOffered).toBe('9.0000')
      expect(result.fields.WebsitePublicationDate).toBe('06/11/2025')
      expect(result.fields.PhysicalPossessionDate).toBe('06/11/2025')
      expect(result.fields.AcquisitionPurpose).toBe('Open cast coal mining excavation and OB dump')
      expect(result.fields.DeedNumber).toBe(FORM_B_CONFIG.notAvailableLabel)

      // Statutory Invariants (Items 12-18)
      expect(result.fields.WorkingAreaStatus).toBe('Yes')
      expect(String(result.fields.PreviousAcquisitionStatus)).toContain('Never acquired')
      expect(result.fields.ErstwhileManagementStatus).toBe('No')
      expect(result.fields.NationalizationDamageStatus).toBe('No')
      expect(String(result.fields.LandInventoryStatus).toLowerCase()).toContain('bound paged')
      expect(result.fields.MutationStatus).toBe('MUT/REV/2026/99 dt. 20/08/2026')

      // Signatory placeholders
      expect(result.fields.LandClerkSignature).toBe('')
      expect(result.fields.SurveyorSignature).toBe('')
      expect(result.fields.ManagerSignature).toBe('')
      expect(result.fields.AgentSignature).toBe('')

      // Plots loop rows (11 canonical columns)
      expect(result.tables.Plots).toHaveLength(2)
      expect(result.fields.Plots).toEqual(result.tables.Plots)
      expect(result.tables.Plots[0]).toEqual({
        SerialNo: '1',
        LandLoserName: 'Biren Roy',
        Mouza: 'Pandaveswar',
        PlotNo: 'LR 101',
        TotalArea: '5.2000',
        ApprovedArea: '5.2000',
        KhatianNo: 'KH-45/1',
        DirectPurchaseArea: '0.0000',
        CBAArea: '5.2000',
        LAArea: '0.0000',
        PlotTotalPossessedArea: '5.2000',
      })
      expect(result.tables.Plots[1].KhatianNo).toBe('JL 45')
    })

    it('returns safe fallback defaults with zero fabricated plots when no entity is found', async () => {
      vi.mocked(mockQueryService.getFormBContext).mockResolvedValue(null)

      const result = await resolver.resolve('unknown-possession-id')

      expect(result.fields.Status).toBe(FORM_B_CONFIG.notFoundStatus)
      expect(result.fields.NomineeName).toBe(FORM_B_CONFIG.notAvailableLabel)
      expect(result.fields.Plots).toEqual([])
      expect(result.tables.Plots).toEqual([])
    })
  })

  // =========================================================================
  // 3. FormDCompensationRegisterResolver Tests
  // =========================================================================
  describe('FormDCompensationRegisterResolver (Compensation & R&R Register)', () => {
    let mockQueryService: IDocumentQueryService
    let resolver: FormDCompensationRegisterResolver

    beforeEach(() => {
      mockQueryService = {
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
        getFileStoragePath: vi.fn(),
      }
      resolver = new FormDCompensationRegisterResolver(mockQueryService)
    })

    it('resolves 25 Form-D-Template keys, 5 signature keys, register table, and cryptographic ledger hash via IDocumentQueryService', async () => {
      const mockBatch: FormDBatchContext = {
        ledger: {
          id: 'ledger-001',
          order_id: 'ord-d-001',
          proposal_id: 'prop-001',
          plot_id: '2051',
          payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
          payee_pan_hash: 'hash-pan-bimal',
          payee_dept_code: null,
          payee_name: 'Bimal Kanti Ghosh',
          amount_land: 1200000,
          amount_rnr: 1200000,
          rtgs_utr_reference: 'UTR-2026-AXIS-998811',
          row_hash: '0xabc123789fed456hash',
          idempotency_key: 'IDEMP-DO-007',
          paid_at: new Date('2026-10-25'),
          state: 'executed',
        },
        order: {
          order_id: 'ord-d-001',
          order_no: 'DO/ECL/2026/007',
          proposal_id: 'prop-001',
          order_type: disbursementConfig.orderTypes.LAND,
          payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
          owner_id: 'owner-d-001',
          payee_pan_hash: 'hash-pan-bimal',
          payee_pan_last4: '8899',
          bank_details_enc: null,
          total_amount: 2400000,
          amount_land: 1200000,
          amount_rnr: 1200000,
          status: disbursementConfig.orderStatuses.EXECUTED,
          rtgs_urn: 'RTGS-P260901-778899',
          executed_ts: 1762416000,
          order_line: [
            {
              line_id: 'line-1',
              order_id: 'ord-d-001',
              source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
              payroll_id: 'pay-d-1',
              payroll_line_id: 'pline-d-1',
              share_reg_id: 'sr-d-1',
              claim_id: 'claim-d-1',
              paf_id: null,
              covers_land: true,
              plots: null,
              amount: 2400000,
              ledger_entry_id: 'ledger-001',
              monetary_in_lieu: false,
              status: disbursementConfig.orderStatuses.EXECUTED,
              share_register: {
                share_reg_id: 'sr-d-1',
                proposal_id: 'prop-001',
                schedule_id: '701',
                acq_mode_id: ACQ_MODE_ID.CBA,
                plot_id: '2051',
                khatian_id: 'kh-d-1',
                owner_id: 'owner-d-001',
                claim_id: 'claim-d-1',
                share_id: 'sh-d-1',
                pan_hash: 'hash-pan-bimal',
                khatian_share: {
                  share_id: 'sh-d-1',
                  owner_id: 'owner-d-001',
                  share_acres: 1.25,
                },
              },
            },
          ],
        },
        payroll: null,
        rnrLines: [],
        proposal: {
          proposal_id: 'prop-001',
          proposal_no: 'PROP/KOCP/2026',
          proj_cd: 'KOCP',
          mine_cd: 'KOCP-MINE',
          area_cd: 'KUNUSTORIA',
          tot_aprv_area: 1.25,
          tot_acq_area: 1.25,
          project: {
            proj_cd: 'KOCP',
            proj_nm: 'Kunustoria OCP',
          },
          area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
          mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery' },
        },
        claimsById: {
          'claim-d-1': {
            id: 'claim-d-1',
            claim_code: 'CLM/KOCP/2026/01',
            proposal_id: 'prop-001',
            owner_id: 'owner-d-001',
            claimant_name: 'Bimal Kanti Ghosh',
            bank_name: 'State Bank of India',
            bank_branch: 'Pandaveswar',
            bank_account_number: '309911228877',
            bank_ifsc: 'SBIN0004321',
            own_share_acres: 1.25,
            form_i_claim_plot: [
              {
                id: 'cplot-d-1',
                form_i_claim_id: 'claim-d-1',
                share_reg_id: 'sr-d-1',
                khatian_id: 'kh-d-1',
                plot_id: '2051',
                plot_schedule_id: '701',
                plot_no: '205/1',
                khatian_no: 'KH-19/1',
                khatian_type: '1',
                own_share_acres: 1.25,
                total_ror_area: 1.25,
              },
            ],
          },
        },
        ownersById: {
          'owner-d-001': {
            owner_id: 'owner-d-001',
            full_name: 'Bimal Kanti Ghosh',
            owner_type: 'PERSON',
            pan_last4: '8899',
          },
        },
        plotSchedulesByKey: {
          'schedule:701': {
            schedule_id: '701',
            proposal_id: 'prop-001',
            plot_id: '2051',
            plot_no: '205/1',
            plot_number: 'LR 205/1',
            plot_ty: '1',
            state_lgd: '19',
            mouza_lgd: '2819052',
            jl_no: '45',
            total_ror_area: 1.25,
            to_be_acquired_area: 1.25,
            total_poss_area: 1.25,
            mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
          },
        },
      }

      vi.mocked(mockQueryService.getFormDContext).mockResolvedValue(mockBatch)

      const result = await resolver.resolve('ord-d-001')

      expect(mockQueryService.getFormDContext).toHaveBeenCalledTimes(1)
      expect(mockQueryService.getFormDContext).toHaveBeenCalledWith('ord-d-001')

      // Assertions on Header & Proposal
      expect(result.fields.RegisterTitle).toContain(FORM_D_CONFIG.registerTitle)
      expect(result.fields.AwardNo).toBe('DO/ECL/2026/007')
      expect(result.fields.CollieryName).toBe('Kunustoria Colliery')
      expect(result.fields.AreaName).toBe('Kunustoria Area')

      // Canonical Form-D-Template.docx keys + 5 signature keys
      expect(result.fields.AwardNoAndDate).toBe('DO/ECL/2026/007 dt. 06/11/2025')
      expect(result.fields.AwardeeName).toBe('Bimal Kanti Ghosh')
      expect(result.fields.MouzaName).toBe('Pandaveswar')
      expect(result.fields.PlotNo).toBe('LR 205/1')
      expect(result.fields.ApprovedArea).toBe('1.2500')
      expect(result.fields.PurchasedArea).toBe('1.2500')
      expect(result.fields.RecordedLandOwner).toBe('Bimal Kanti Ghosh')
      expect(result.fields.LandCompensationAmount).toContain('12,00,000')
      expect(result.fields.OtherPaymentAmount).toContain('12,00,000')
      expect(result.fields.TotalCompensationPaid).toContain('24,00,000')
      expect(result.fields.SurveyorSignature).toBe('')
      expect(result.fields.ManagerSignature).toBe('')
      expect(result.fields.AgentSignature).toBe('')
      expect(result.fields.AreaLandOfficerSignature).toBe('')
      expect(result.fields.AreaFinanceManagerSignature).toBe('')

      // Payee & Bank Information
      expect(result.fields.PayeeName).toBe('Bimal Kanti Ghosh')
      expect(result.fields.PayeePan).toContain('8899')
      expect(result.fields.BankName).toBe('State Bank of India')
      expect(result.fields.BankAccountNo).toBe('•••• 8877')
      expect(result.fields.IfscCode).toBe('SBIN0004321')

      // Financial breakdown
      expect(result.fields.LandValueRs).toContain('12,00,000')
      expect(result.fields.SolatiumRs).toContain('12,00,000') // 100% Solatium
      expect(result.fields.GrossAmountRs).toContain('24,00,000')

      // Tracking & Cryptographic Hash
      expect(result.fields.RtgsUtr).toBe('UTR-2026-AXIS-998811')
      expect(result.fields.IdempotencyKey).toBe('IDEMP-DO-007')
      expect(result.fields.LedgerHash).toBe('0xabc123789fed456hash')

      // Signatories
      expect(result.fields.UnitSurveyor).toBe(FORM_D_CONFIG.defaultSignatoryLabels.surveyor)
      expect(result.fields.CollieryManager).toBe(FORM_D_CONFIG.defaultSignatoryLabels.manager)
      expect(result.fields.AreaLandOfficer).toBe(
        FORM_D_CONFIG.defaultSignatoryLabels.areaLandOfficer
      )

      // 25-column register table
      expect(result.tables.CompensationRegisterTable).toHaveLength(1)
      expect(result.tables.CompensationRegisterTable[0].awardee_name).toBe('Bimal Kanti Ghosh')
      expect(result.tables.CompensationRegisterTable[0].plot_no).toBe('LR 205/1')
      expect(result.tables.CompensationRegisterTable[0].mouza).toBe('Pandaveswar')

      // Plots table
      expect(result.tables.PlotsTable).toHaveLength(1)
      expect(result.tables.PlotsTable[0].plot_no).toBe('LR 205/1')
      expect(result.tables.PlotsTable[0].area_acres).toBe('1.2500')
    })

    it('resolves seamlessly from compensation_payroll with real mouza and schedule projections', async () => {
      const mockBatch: FormDBatchContext = {
        ledger: null,
        order: null,
        payroll: {
          id: 'pay-001',
          proj_cd: 'KOCP',
          payroll_code: 'PAY/KOCP/2026/01',
          award_no: 'AWD/CBA/2026/55',
          proposal_id: 'prop-pay-1',
          acq_mode_id: ACQ_MODE_ID.CBA,
          total_award: 1500000,
          state: WORKFLOW_STAGE.AREA_VETTING,
          entry_ts: new Date('2026-09-01'),
          compensation_payroll_line: [
            {
              id: 'line-pay-1',
              payroll_id: 'pay-001',
              landowner_name: 'Savitri Devi',
              plot_reference: 'CS 3',
              land_value: 500000,
              asset_value: 100000,
              solatium_amount: 500000,
              escalation_amount: 60000,
              total_award: 1160000,
              share_reg_id: null,
              claim_id: null,
              form_i_claim_plot_id: null,
              owner_id: null,
              payee_pan_hash: null,
              payee_pan_last4: '5544',
              payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
              monetary_in_lieu: false,
              plot_no: '303',
              khatian_no: '41/1',
              mouza_lgd: '2819052',
              own_share_acres: 0.85,
              payment_status: 'PENDING',
            },
          ],
        },
        rnrLines: [],
        proposal: {
          proposal_id: 'prop-pay-1',
          proposal_no: 'PROP/KOCP/2026/55',
          proj_cd: 'KOCP',
          mine_cd: 'KOCP-MINE',
          area_cd: 'KUNUSTORIA',
          tot_aprv_area: 0.85,
          tot_acq_area: 0.85,
          project: {
            proj_cd: 'KOCP',
            proj_nm: 'Kunustoria OCP',
          },
          area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
          mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery' },
        },
        claimsById: {},
        ownersById: {},
        plotSchedulesByKey: {},
        mouzasByLgd: {
          '2819052': {
            mouza_lgd: '2819052',
            mouza_en: 'Pandaveswar',
            jl_no: '45',
          },
        },
      }

      vi.mocked(mockQueryService.getFormDContext).mockResolvedValue(mockBatch)

      const result = await resolver.resolve('PAY/KOCP/2026/01')

      expect(result.fields.AwardNo).toBe('AWD/CBA/2026/55')
      expect(result.fields.AwardeeName).toBe('Savitri Devi')
      expect(result.fields.PayeeName).toBe('Savitri Devi')
      expect(result.fields.MouzaName).toBe('Pandaveswar')
      expect(result.fields.PlotNo).toBe('CS 3')
      expect(result.fields.LandValueRs).toContain('5,00,000')
      expect(result.fields.SolatiumRs).toContain('5,00,000')
      expect(result.fields.AssetCompRs).toContain('1,00,000')
      expect(result.fields.TotalCompensationPaid).toContain('11,60,000')
      expect(result.tables.CompensationRegisterTable).toHaveLength(1)
      expect(result.tables.CompensationRegisterTable[0].plot_no).toBe('CS 3')
      expect(result.tables.CompensationRegisterTable[0].mouza).toBe('Pandaveswar')
    })

    it('returns safe fallback defaults with zero fabricated plots or dates when no entity is found', async () => {
      vi.mocked(mockQueryService.getFormDContext).mockResolvedValue(null)

      const result = await resolver.resolve('unknown-d-id')

      expect(result.fields.Status).toBe(FORM_D_CONFIG.notFoundStatus)
      expect(result.fields.PayeeName).toBe(FORM_D_CONFIG.notAvailableLabel)
      expect(result.fields.AwardeeName).toBe(FORM_D_CONFIG.notAvailableLabel)
      expect(result.fields.AwardDate).toBe(FORM_D_CONFIG.emptyRefLabel)
      expect(result.tables.CompensationRegisterTable).toEqual([])
      expect(result.tables.PlotsTable).toEqual([])
    })
  })

  // =========================================================================
  // 4. FormVIIIResolver Tests
  // =========================================================================
  describe('FormVIIIResolver (Land Utilisation Certificate)', () => {
    let resolver: FormVIIIResolver

    beforeEach(() => {
      resolver = new FormVIIIResolver()
    })

    it('resolves 8 statutory items, mining utilisation table, and 6 signatories', async () => {
      const mockApp = {
        application_id: 'app-viii-001',
        application_code: 'EMP/PROP/KOCP/2026/09',
        nominee_name: 'Prakash Mahato',
        entry_ts: BigInt(1762416000),
        form_v_data: {
          NomineeName: 'Prakash Mahato',
          FatherHusbandName: 'Chittaranjan Mahato',
        },
        nominee_pool: {
          pool_id: 'pool-viii-001',
          nominee_name: 'Prakash Mahato',
          land_owner: {
            full_name: 'Chittaranjan Mahato',
          },
          nominee_pool_contribution: [
            {
              id: 'c-1',
              share_acres: '2.0000',
              plot_id: '501',
              share_register: {
                plot_no: '501',
                mouza: 'Ukhra',
                landowner_name: 'Chittaranjan Mahato',
                acq_mode_id: 1, // CBA Act
              },
            },
          ],
        },
        project: {
          projCd: 'KOCP',
          projNm: 'Kunustoria OCP',
          area_cd: 'KUNUSTORIA',
          mine_cd: 'KOCP-MINE',
        },
      }

      const mockProposal = {
        proposal_id: 'prop-viii-001',
        proposal_no: 'PROP/ECL/2026/UTIL',
        proposal_dt: new Date('2026-03-01'),
        acq_mode_id: BigInt(1),
        purpose_justification: 'Overburden Dump & Coal Extraction Zone',
        pr_scheme_ref_no: 'MP/ECL/KOCP/2025/REV2',
        gazette_s9_ref: 'S.O. 987(E)',
        notification_dt: new Date('2026-02-15'),
        project: {
          projCd: 'KOCP',
          projNm: 'Kunustoria OCP',
          area_cd: 'KUNUSTORIA',
          mine_cd: 'KOCP-MINE',
        },
        area: { area_name: 'Kunustoria Area' },
        mine: { mine_en: 'Kunustoria Colliery' },
        record: [
          {
            possession_id: 'poss-1',
            taken_ts: BigInt(1762416000),
          },
        ],
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('app-viii-001')

      // Header & Nominee
      expect(result.fields.CollieryName).toBe('Kunustoria Colliery')
      expect(result.fields.AreaName).toBe('Kunustoria Area')
      expect(result.fields.NomineeName).toBe('Prakash Mahato')
      expect(result.fields.FatherHusbandName).toBe('Chittaranjan Mahato')

      // Proposal References
      expect(result.fields.EmploymentProposalRef).toBe('EMP/PROP/KOCP/2026/09')
      expect(result.fields.PossessionNoticeRefAndDate).toContain('S.O. 987(E)')

      // Invariants
      expect(result.fields.UnderPhysicalPossessionForWorkings).toContain('physical possession')
      expect(result.fields.LyingOverApprovedWorkingArea).toContain('approved working area')
      expect(String(result.fields.MaintainedInBoundPagedRegister).toLowerCase()).toContain('bound paged')
      expect(result.fields.MiningPlanApprovalRef).toBe('MP/ECL/KOCP/2025/REV2')

      // 6 Signatories
      expect(result.fields.LandClerk).toBe('Land Clerk / Amin / Rev. Inspector')
      expect(result.fields.Surveyor).toBe('Surveyor / Survey Officer')
      expect(result.fields.Manager).toBe('Manager (Colliery)')
      expect(result.fields.Agent).toBe('Agent')
      expect(result.fields.AreaLandOfficer).toBe('Area Land Dealing Officer')
      expect(result.fields.AreaGM).toBe('Area General Manager')

      // 18-column table
      expect(result.tables.OfferedPlotsUtilisationTable).toHaveLength(1)
      expect(result.tables.OfferedPlotsUtilisationTable[0].plot_no).toBe('501')
      expect(result.tables.OfferedPlotsUtilisationTable[0].offered_cba).toBe('2.0000')
      expect(result.tables.OfferedPlotsUtilisationTable[0].purpose_of_possession).toContain('Overburden Dump')
    })

    it('returns safe fallback defaults when no entity is found', async () => {
      vi.mocked(db.application.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(null)
      vi.mocked(db.record.findFirst).mockResolvedValue(null)

      const result = await resolver.resolve('unknown-viii-id')

      expect(result.fields.Status).toBe('NOT_FOUND')
      expect(result.fields.NomineeName).toBe('N/A')
      expect(result.tables.OfferedPlotsUtilisationTable).toEqual([])
    })
  })

  // =========================================================================
  // 5. ResolverRegistry Integration Tests
  // =========================================================================
  describe('ResolverRegistry Registration', () => {
    it('successfully registers and resolves instances of Form-B, Form-C, Form-D, Form-VIII', () => {
      const registry = new ResolverRegistry()

      expect(registry.hasResolver('FORM_B')).toBe(true)
      expect(registry.getResolver('FORM_B')).toBeInstanceOf(FormBResolver)

      expect(registry.hasResolver('FORM_C')).toBe(true)
      expect(registry.getResolver('FORM_C')).toBeInstanceOf(FormCResolver)

      expect(registry.hasResolver('FORM_D')).toBe(true)
      expect(registry.getResolver('FORM_D')).toBeInstanceOf(FormDCompensationRegisterResolver)

      expect(registry.hasResolver('FORM_VIII')).toBe(true)
      expect(registry.getResolver('FORM_VIII')).toBeInstanceOf(FormVIIIResolver)
    })
  })
})

