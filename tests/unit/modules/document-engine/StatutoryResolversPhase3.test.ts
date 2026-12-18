import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import { FormIXResolver } from '@/modules/document-engine/application/resolvers/FormIXResolver'
import { FormXResolver } from '@/modules/document-engine/application/resolvers/FormXResolver'
import {
  FormXBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import { FORM_X_CONFIG } from '@/core/config/document-engine.config'
import { FormXIIIResolver } from '@/modules/document-engine/application/resolvers/FormXIIIResolver'
import { FormXIVResolver } from '@/modules/document-engine/application/resolvers/FormXIVResolver'
import { FormXVResolver } from '@/modules/document-engine/application/resolvers/FormXVResolver'
import { FormXVIIResolver } from '@/modules/document-engine/application/resolvers/FormXVIIResolver'
import { FormXVIIIResolver } from '@/modules/document-engine/application/resolvers/FormXVIIIResolver'
import { FormXXIResolver } from '@/modules/document-engine/application/resolvers/FormXXIResolver'
import { FormXXIIIResolver } from '@/modules/document-engine/application/resolvers/FormXXIIIResolver'
import { FormXXIVResolver } from '@/modules/document-engine/application/resolvers/FormXXIVResolver'
import { AttestationFormResolver } from '@/modules/document-engine/application/resolvers/AttestationFormResolver'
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
    acq_proposal: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    compensation_payroll: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    compensation_payroll_line: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    paf_asset: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    mutation: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    record: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    form_i_claim: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}))

describe('Phase 3 Statutory Document Resolvers (Remaining 11 Database Resolvers)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // =========================================================================
  // 0. Registry Verification (11 Resolvers Registered, FormXXVI Retired)
  // =========================================================================
  describe('ResolverRegistry Registration & Retirement', () => {
    it('registers all 11 Phase 3 resolvers and confirms FormXXVI is retired', () => {
      const registry = new ResolverRegistry()

      // Target 11 templates
      expect(registry.hasResolver('FORM_IX')).toBe(true)
      expect(registry.hasResolver('FORM_X')).toBe(true)
      expect(registry.hasResolver('FORM_XIII')).toBe(true)
      expect(registry.hasResolver('FORM_XIV')).toBe(true)
      expect(registry.hasResolver('FORM_XV')).toBe(true)
      expect(registry.hasResolver('FORM_XVII')).toBe(true)
      expect(registry.hasResolver('FORM_XVIII')).toBe(true)
      expect(registry.hasResolver('FORM_XXI')).toBe(true)
      expect(registry.hasResolver('FORM_XXIII')).toBe(true)
      expect(registry.hasResolver('FORM_XXIV')).toBe(true)
      expect(registry.hasResolver('FORM_ATTESTATION')).toBe(true)

      // Retired template
      expect(registry.hasResolver('FORM_XXVI')).toBe(false)
      expect(() => registry.getResolver('FORM_XXVI')).toThrowError(/not found/i)
    })
  })

  // =========================================================================
  // 1. FormIXResolver Tests
  // =========================================================================
  describe('FormIXResolver (Immovable Structural & Tree Asset Valuation Register)', () => {
    let resolver: FormIXResolver

    beforeEach(() => {
      resolver = new FormIXResolver()
    })

    it('resolves structural, tree, and total asset valuations with AssetValuationTable', async () => {
      const mockPayroll = {
        id: 'pay-001',
        payroll_code: 'PAY/KOC/2026/01',
        award_no: 'AWARD/KOC/2026/101',
        entry_ts: new Date('2026-06-15'),
        project: { proj_name: 'Kottadih OCP' },
        acq_proposal: {
          proposal_no: 'PROP/KOC/2026/001',
          proposal_dt: new Date('2026-05-10'),
          area: { area_name: 'Pandaveswar Area' },
          mine: { mine_name: 'Kottadih Colliery' },
          project: { proj_name: 'Kottadih OCP' },
          plot_schedule: [
            {
              schedule_id: 101,
              plot_no: '1904701LR101',
              to_be_acquired_area: 2.5,
              total_ror_area: 3.0,
              previously_purchased_area: 0.5,
              jl_no: '42',
              mouza: { mouza_name: 'Haripur' },
            },
          ],
        },
        compensation_payroll_line: [
          {
            id: 'line-001',
            landowner_name: 'Birendra Nath Das',
            plot_reference: 'Plot 101',
            plot_no: '1904701LR101',
            khatian_no: '412',
            land_value: 500000,
            asset_value: 150000,
            own_share_acres: 1.25,
            rate_snapshot: {
              structure_value: 100000,
              tree_value: 50000,
            },
          },
        ],
      }

      vi.mocked(db.compensation_payroll.findFirst).mockResolvedValue(mockPayroll as any)

      const result = await resolver.resolve('pay-001')

      expect(result.fields.AwardNo).toBe('AWARD/KOC/2026/101')
      expect(result.fields.AwardDate).toBe('15/06/2026')
      expect(result.fields.UnitName).toBe('Kottadih OCP')
      expect(result.fields.CollieryName).toBe('Kottadih Colliery')
      expect(result.fields.AreaName).toBe('Pandaveswar Area')
      expect(result.fields.TotalStructureValuationRs).toContain('1,00,000')
      expect(result.fields.TotalTreeValuationRs).toContain('50,000')
      expect(result.fields.TotalAssetValuationRs).toContain('1,50,000')

      expect(result.tables.AssetValuationTable).toBeDefined()
      expect(result.tables.AssetValuationTable.length).toBe(1)
      expect(result.tables.AssetValuationTable[0].PlotNo).toBe('LR 101')
      expect(result.tables.AssetValuationTable[0].AssessedAmountRs).toContain('1,50,000')

      expect(result.tables.PastLandInvolvementTable).toBeDefined()
      expect(result.tables.PastLandInvolvementTable.length).toBe(1)
      expect(result.tables.PastLandInvolvementTable[0].Mouza).toBe('Haripur')
    })

    it('gracefully handles missing records with safe fallback defaults', async () => {
      vi.mocked(db.compensation_payroll.findFirst).mockResolvedValue(null)
      vi.mocked(db.application.findFirst).mockResolvedValue(null)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(null)

      const result = await resolver.resolve('non-existent-id')

      expect(result.fields.AwardNo).toBe('AWARD/PENDING')
      expect(result.fields.TotalAssetValuationRs).toContain('0.00')
      expect(result.tables.AssetValuationTable).toBeDefined()
      expect(result.tables.AssetValuationTable.length).toBe(1)
    })
  })

  // =========================================================================
  // 2. FormXResolver Tests (DI + 13+7 Form-X-Template Keys)
  // =========================================================================
  describe('FormXResolver (Prior Employments & Quota Certificate)', () => {
    let mockQueryService: IDocumentQueryService
    let resolver: FormXResolver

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
        getFormXContext: vi.fn(),
        getFileStoragePath: vi.fn(),
      }
      resolver = new FormXResolver(mockQueryService)
    })

    it('resolves 13 Form-X-Template data keys and 7 signature keys via IDocumentQueryService', async () => {
      const mockBatch: FormXBatchContext = {
        application: {
          application_id: 'app-x-002',
          application_code: 'EMP/KOC/2026/002',
          proj_cd: 'KOC',
          pool_id: 'pool-x-002',
          nominee_name: 'Subir Kumar Das',
          job_serial_no: 4,
          job_serial_code: 'JOB/KOC/004',
          quota_total_at_appointment: 5,
          entry_ts: 1787184000,
          proposal_details: null,
          form_v_data: null,
        },
        nomineePool: {
          pool_id: 'pool-x-002',
          proj_cd: 'KOC',
          pooled_acreage: 2.0,
          status: 'APPLICATION_SUBMITTED',
        },
        project: {
          proj_cd: 'KOC',
          proj_nm: 'Kottadih OCP',
          total_approved_area: 10.0,
          total_emp_sanctioned: 5,
          total_emp_completed: 2,
          project_mines: [
            {
              proj_cd: 'KOC',
              mine_cd: 'KOC-MINE',
              is_primary: true,
              mine: {
                mine_cd: 'KOC-MINE',
                mine_en: 'Kottadih Colliery',
                area: { area_cd: 'PANDAVESWAR', area_en: 'Pandaveswar Area' },
              },
            },
          ],
        },
        projectApproval: {
          aprv_cd: '101',
          proj_cd: 'KOC',
          aprv_area: 10.0,
          emp_sanc: 5,
          aprv_ref_no: 'CIL/BRD/2026/101',
          aprv_dt: new Date('2026-01-10'),
        },
        proposal: {
          proposal_id: 'prop-x-002',
          proposal_no: 'PROP/KOC/2026/002',
          proj_cd: 'KOC',
          tot_aprv_area: 10.0,
          tot_acq_area: 8.0,
          proposal_dt: new Date('2026-01-10'),
          cmd_admin_approval_ref: 'CMD/2026/01',
          pr_scheme_ref_no: null,
          area: { area_cd: 'PANDAVESWAR', area_en: 'Pandaveswar Area' },
          mine: { mine_cd: 'KOC-MINE', mine_en: 'Kottadih Colliery', area: null },
        },
        jobConsumedCount: 2,
      }

      vi.mocked(mockQueryService.getFormXContext).mockResolvedValue(mockBatch)

      const result = await resolver.resolve('app-x-002')

      expect(mockQueryService.getFormXContext).toHaveBeenCalledTimes(1)
      expect(mockQueryService.getFormXContext).toHaveBeenCalledWith('app-x-002')
      expect(result.fields.AreaName).toBe('Pandaveswar Area')
      expect(result.fields.ProjectName).toBe('Kottadih OCP')
      expect(result.fields.EmploymentProposalRefNo).toBe('EMP/KOC/2026/002')
      expect(result.fields.EmploymentProposalDate).toBe('20/08/2026')
      expect(result.fields.NomineeName).toBe('Subir Kumar Das')
      expect(result.fields.ApprovedLandArea).toBe('10.0000')
      expect(result.fields.ApprovedEmploymentCount).toBe('5')
      expect(result.fields.ApprovalReference).toBe('CIL/BRD/2026/101')
      expect(result.fields.ApprovalDate).toBe('10/01/2026')
      expect(result.fields.EmploymentsAlreadyOffered).toBe('2')
      expect(result.fields.CurrentEmploymentSerialNo).toBe('4')
      expect(result.fields.RemainingEmploymentCount).toBe('2')
      expect(result.fields.Remarks).toBe(FORM_X_CONFIG.defaultRemarks)
      expect(result.fields.LandClerkSignature).toBe('')
      expect(result.fields.AMPCDESignature).toBe('')
      expect(result.fields.Status).toBe(FORM_X_CONFIG.resolvedStatus)
    })
  })

  // =========================================================================
  // 3. FormXIIIResolver Tests
  // =========================================================================
  describe('FormXIIIResolver (18-Point Area Land Cell Committee Recommendation)', () => {
    let resolver: FormXIIIResolver

    beforeEach(() => {
      resolver = new FormXIIIResolver()
    })

    it('resolves all 18 statutory recommendation items and OfferedPlotsTable', async () => {
      const mockApp = {
        application_id: 'app-xiii-001',
        application_code: 'EMP/KOC/2026/130',
        nominee_name: 'Ramesh Mondal',
        job_serial_no: 3,
        form_v_data: {
          NomineeName: 'Ramesh Mondal',
          FatherHusbandName: 'Late Haradhan Mondal',
          DateOfBirth: '1995-04-12',
          PresentAddress: 'Vill: Andal, Paschim Bardhaman',
          EpicNo: 'WB/01/456/789012',
          AadhaarNo: '998877665544',
          CasteCategory: 'SC',
        },
        form_vi_data: {
          LandOwnerName: 'Late Haradhan Mondal',
          Relationship: 'Son',
        },
        project: { proj_name: 'Kottadih OCP' },
        nominee_pool: {
          landowner_relation: 'Son',
          land_owner: {
            owner_name: 'Late Haradhan Mondal',
            father_name: 'Kashinath Mondal',
          },
          nominee_pool_contribution: [
            {
              share_register: {
                proposal_id: 'prop-xiii-001',
              },
            },
          ],
        },
      }

      const mockProposal = {
        proposal_id: 'prop-xiii-001',
        proposal_no: 'PROP/KOC/2026/013',
        proposal_dt: new Date('2026-03-01'),
        tot_aprv_area: 6.0,
        employment_proposed_count: 3,
        cmd_admin_approval_ref: 'CMD:APPR:2026:45',
        purpose_justification: 'Open Cast Coal Mining Operations',
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
        project: { proj_name: 'Kottadih OCP' },
        plot_schedule: [
          {
            schedule_id: 301,
            plot_no: '1904701LR301',
            to_be_acquired_area: 2.0,
            total_ror_area: 2.0,
            jl_no: '18',
            mouza: { mouza_name: 'Andal' },
          },
        ],
        record: [
          {
            possession_id: 'poss-001',
            collector_signed_date: new Date('2026-04-01'),
          },
        ],
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('app-xiii-001')

      // Assert key 18-point items
      expect(result.fields.UnitAndAreaName).toContain('Kottadih OCP')
      expect(result.fields.ProposalRef).toContain('PROP/KOC/2026/013')
      expect(result.fields.EmploymentSerialNo).toBe('3')
      expect(result.fields.LandownerName).toContain('Late Haradhan Mondal, S/o Kashinath Mondal')
      expect(result.fields.CompetentApprovalRef).toBe('CMD:APPR:2026:45')
      expect(result.fields.TotalSanctionedAreaAndJobs).toContain('6.0000 Acres / 3 Employment(s)')
      expect(result.fields.NomineeName).toBe('Ramesh Mondal')
      expect(result.fields.PossessionDate).toBe('01/04/2026')
      expect(result.fields.PhysicalPossessionPurpose).toBe('Open Cast Coal Mining Operations')
      expect(result.fields.UnderPhysicalPossessionConfirmed).toContain('Yes')
      expect(result.fields.LyingOverWorkingAreaConfirmed).toContain('Yes')
      expect(result.fields.WithinApprovedChunkConfirmed).toContain('Yes')
      expect(result.fields.PriorAcquisitionCheck).toContain('Nil')
      expect(result.fields.CommitteeRecommendation).toContain('Area Land Cell Committee')

      expect(result.tables.OfferedPlotsTable).toBeDefined()
      expect(result.tables.OfferedPlotsTable.length).toBe(1)
      expect(result.tables.OfferedPlotsTable[0].PlotNo).toBe('LR 301')
      expect(result.tables.OfferedPlotsTable[0].Mouza).toBe('Andal')
    })
  })

  // =========================================================================
  // 4. FormXIVResolver Tests
  // =========================================================================
  describe('FormXIVResolver (Revenue Mutation & ECL Title Entry Report)', () => {
    let resolver: FormXIVResolver

    beforeEach(() => {
      resolver = new FormXIVResolver()
    })

    it('resolves revenue mutation details and MutationPlotsTable for 21-day public notice', async () => {
      const mockProposal = {
        proposal_id: 'prop-xiv-001',
        proposal_no: 'PROP/KOC/2026/014',
        mutation_order_no: 'MUT-ECL-889',
        mutation_dt: new Date('2026-07-15'),
        project: { proj_name: 'Kottadih OCP' },
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
        plot_schedule: [
          {
            schedule_id: 401,
            plot_no: '1904701LR401',
            to_be_acquired_area: 4.5,
            jl_no: '33',
            mouza: { mouza_name: 'Chora', jl_no: '33' },
          },
        ],
        mutation: [
          {
            mutation_no: 'MUT/BLLRO/2026/512',
            total_area_mutated: 4.5,
            mutation_date: new Date('2026-07-15'),
          },
        ],
      }

      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('prop-xiv-001')

      expect(result.fields.ProposalRef).toBe('PROP/KOC/2026/014')
      expect(result.fields.MutationCaseNo).toBe('MUT/BLLRO/2026/512')
      expect(result.fields.NewKhatianNoInFavorOfEcl).toContain('MUT-ECL-889')
      expect(result.fields.TotalMutatedAreaAcres).toBe('4.5000')
      expect(result.fields.RecordCorrectionDate).toBe('15/07/2026')
      expect(result.fields.PublicationPeriodDays).toBe('21 Days')
      expect(result.fields.ObjectionSubmissionAuthority).toContain('General Manager (L&RE), ECL HQ')

      expect(result.tables.MutationPlotsTable).toBeDefined()
      expect(result.tables.MutationPlotsTable.length).toBe(1)
      expect(result.tables.MutationPlotsTable[0].PlotNo).toBe('LR 401')
      expect(result.tables.MutationPlotsTable[0].MutatedAreaAcres).toBe('4.5000')
    })
  })

  // =========================================================================
  // 5. FormXVResolver Tests
  // =========================================================================
  describe('FormXVResolver (13-Year Search & Spot Declaration Title Clearance)', () => {
    let resolver: FormXVResolver

    beforeEach(() => {
      resolver = new FormXVResolver()
    })

    it('resolves 13-year non-encumbrance title clearance and TitleVerificationTable', async () => {
      const mockApp = {
        application_id: 'app-xv-001',
        application_code: 'EMP/KOC/2026/015',
        nominee_name: 'Prakash Bauri',
        form_v_data: {
          NomineeName: 'Prakash Bauri',
          FatherHusbandName: 'Late Mohan Bauri',
          PresentAddress: 'Vill: Moira, PO: Moira Colliery, Paschim Bardhaman',
        },
        form_vi_data: {
          LandOwnerName: 'Late Mohan Bauri',
          Relationship: 'Son',
        },
        project: { proj_name: 'Kottadih OCP' },
        nominee_pool: {
          landowner_relation: 'Son',
          land_owner: {
            owner_name: 'Late Mohan Bauri',
            father_name: 'Gopal Bauri',
          },
          nominee_pool_contribution: [
            {
              share_register: {
                proposal_id: 'prop-xv-001',
              },
            },
          ],
        },
      }

      const mockProposal = {
        proposal_id: 'prop-xv-001',
        proposal_no: 'PROP/KOC/2026/015',
        deed_reg_no: 'DEED/ADSR/2014/991',
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
        project: { proj_name: 'Kottadih OCP' },
        plot_schedule: [
          {
            schedule_id: 501,
            plot_no: '1904701LR501',
            mouza_lgd: 701,
            mouza: { mouza_name: 'Moira' },
          },
        ],
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('app-xv-001')

      expect(result.fields.ProposalRef).toBe('PROP/KOC/2026/015')
      expect(result.fields.SearchPeriodYears).toBe('13 Years')
      expect(result.fields.EncumbranceStatus).toContain('Nil')
      expect(result.fields.LandownerName).toContain('Late Mohan Bauri')
      expect(result.fields.NomineeName).toContain('Prakash Bauri')
      expect(result.fields.RelationshipWithNominee).toBe('Son')
      expect(result.fields.RegistryOfficeName).toContain('ADSR')

      expect(result.tables.TitleVerificationTable).toBeDefined()
      expect(result.tables.TitleVerificationTable.length).toBe(1)
      expect(result.tables.TitleVerificationTable[0].PlotNo).toBe('LR 501')
      expect(result.tables.TitleVerificationTable[0].TitleVerificationFinding).toContain('absolute')
    })
  })

  // =========================================================================
  // 6. FormXVIIResolver Tests
  // =========================================================================
  describe('FormXVIIResolver (Mine Safety & DGMS Working Distance Clearance)', () => {
    let resolver: FormXVIIResolver

    beforeEach(() => {
      resolver = new FormXVIIResolver()
    })

    it('resolves DGMS blasting safety clearance and ConditionalComplianceTable', async () => {
      const mockApp = {
        application_id: 'app-xvii-001',
        application_code: 'EMP/KOC/2026/017',
        nominee_name: 'Tapan Ghosh',
        project: { proj_name: 'Kottadih OCP' },
      }

      const mockProposal = {
        proposal_id: 'prop-xvii-001',
        proposal_no: 'PROP/KOC/2026/017',
        proposal_dt: new Date('2026-06-01'),
        cmd_admin_approval_ref: 'ECL/HQ/LRE/COND-APPR/2026/410',
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
        project: { proj_name: 'Kottadih OCP' },
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('app-xvii-001')

      expect(result.fields.ProposalRef).toContain('PROP/KOC/2026/017')
      expect(result.fields.NomineeName).toBe('Tapan Ghosh')
      expect(result.fields.DgmsSafetyZoneDistanceMeters).toContain('500m')
      expect(result.fields.DangerZoneBlastingClearance).toContain('DGMS Regulation 164')
      expect(result.fields.SafetyComplianceFinding).toContain('complied with')

      expect(result.tables.ConditionalComplianceTable).toBeDefined()
      expect(result.tables.ConditionalComplianceTable.length).toBeGreaterThanOrEqual(5)
      expect(result.tables.ConditionalComplianceTable[0].ConditionDescription).toContain('DGMS')
    })
  })

  // =========================================================================
  // 7. FormXVIIIResolver Tests
  // =========================================================================
  describe('FormXVIIIResolver (Environmental & Forest Clearance / Patta Land Certificate)', () => {
    let resolver: FormXVIIIResolver

    beforeEach(() => {
      resolver = new FormXVIIIResolver()
    })

    it('resolves EC/FC clearance references and PattaLandTable', async () => {
      const mockProposal = {
        proposal_id: 'prop-xviii-001',
        proposal_no: 'PROP/KOC/2026/018',
        pr_scheme_ref_no: 'EC-KOC-EXP-2022',
        notification_dt: new Date('2022-04-18'),
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
        project: { proj_name: 'Kottadih OCP' },
        plot_schedule: [
          {
            schedule_id: 801,
            plot_no: '1904701LR801',
            to_be_acquired_area: 3.25,
            jl_no: '55',
            mouza: { mouza_name: 'Khottadih' },
          },
        ],
      }

      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('prop-xviii-001')

      expect(result.fields.ProposalRef).toContain('PROP/KOC/2026/018')
      expect(result.fields.EcClearanceRef).toContain('EC-KOC-EXP-2022')
      expect(result.fields.EcClearanceDate).toBe('18/04/2022')
      expect(result.fields.FcStageIClearanceRef).toBeDefined()
      expect(result.fields.FcStageIIClearanceRef).toBeDefined()
      expect(result.fields.PattaVestingStatus).toContain('Annulled')
      expect(result.fields.TotalLandOfferedAcres).toBe('3.2500')

      expect(result.tables.PattaLandTable).toBeDefined()
      expect(result.tables.PattaLandTable.length).toBe(1)
      expect(result.tables.PattaLandTable[0].PlotNo).toBe('LR 801')
      expect(result.tables.PattaLandTable[0].LandAreaAcres).toBe('3.2500')
    })
  })

  // =========================================================================
  // 8. FormXXIResolver Tests
  // =========================================================================
  describe('FormXXIResolver (Certificate for Verification of Originals / Board Sanction)', () => {
    let resolver: FormXXIResolver

    beforeEach(() => {
      resolver = new FormXXIResolver()
    })

    it('resolves verification of original deeds and OriginalDocumentsVerificationTable', async () => {
      const mockProposal = {
        proposal_id: 'prop-xxi-001',
        proposal_no: 'PROP/KOC/2026/021',
        cmd_admin_approval_ref: 'Agenda Item 310:CMD Sanction',
        notification_dt: new Date('2026-02-15'),
        tot_acq_area: 8.0,
        grand_total_cost_est: 4500000,
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
        project: { proj_name: 'Kottadih OCP' },
      }

      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('prop-xxi-001')

      expect(result.fields.ProposalRef).toBe('PROP/KOC/2026/021')
      expect(result.fields.ProjectName).toBe('Kottadih OCP')
      expect(result.fields.TotalLandAcquiredAcres).toBe('8.0000')
      expect(result.fields.TotalCompensationBudgetRs).toContain('45,00,000')
      expect(result.fields.CmdBoardSanctionAgendaItem).toBe('Agenda Item 310:CMD Sanction')
      expect(result.fields.CmdBoardApprovalDate).toBe('15/02/2026')
      expect(result.fields.VerificationOfOriginalDeedsCertified).toContain('Certified')

      expect(result.tables.OriginalDocumentsVerificationTable).toBeDefined()
      expect(result.tables.OriginalDocumentsVerificationTable.length).toBeGreaterThanOrEqual(4)
    })
  })

  // =========================================================================
  // 9. FormXXIIIResolver Tests
  // =========================================================================
  describe('FormXXIIIResolver (Female Nominee Counselling Report)', () => {
    let resolver: FormXXIIIResolver

    beforeEach(() => {
      resolver = new FormXXIIIResolver()
    })

    it('resolves female nominee counselling details and CounsellingAttendeesTable', async () => {
      const mockApp = {
        application_id: 'app-xxiii-001',
        application_code: 'EMP/KOC/2026/023',
        nominee_name: 'Aparna Mondal',
        entry_ts: new Date('2026-09-10'),
        form_v_data: {
          NomineeName: 'Aparna Mondal',
          NominatorName: 'Shambhu Mondal',
          PresentAddress: 'Vill: Pandaveswar',
          AadhaarNo: '112233445566',
        },
        form_vi_data: {
          Relationship: 'Daughter',
          LandOwnerName: 'Shambhu Mondal',
        },
        project: { proj_name: 'Kottadih OCP' },
        nominee_pool: {
          landowner_relation: 'Daughter',
          land_owner: {
            owner_name: 'Shambhu Mondal',
            father_name: 'Radheshyam Mondal',
          },
        },
      }

      const mockProposal = {
        proposal_id: 'prop-xxiii-001',
        area: { area_name: 'Pandaveswar Area' },
        mine: { mine_name: 'Kottadih Colliery' },
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('app-xxiii-001')

      expect(result.fields.CandidateName).toBe('Aparna Mondal')
      expect(result.fields.NominatorName).toContain('Shambhu Mondal')
      expect(result.fields.Relationship).toBe('Daughter')
      expect(result.fields.CounsellingDate).toBe('10/09/2026')
      expect(result.fields.CounsellingLocation).toContain('General Manager')
      expect(result.fields.UnderstandingOfMiningEnvironmentConfirmed).toContain('Confirmed')
      expect(result.fields.IndependentWillingnessCertified).toContain('Certified')
      expect(result.fields.FinancialConcurrenceStatus).toContain('Concurred')

      expect(result.tables.CounsellingAttendeesTable).toBeDefined()
      expect(result.tables.CounsellingAttendeesTable.length).toBe(4)
      expect(result.tables.CounsellingAttendeesTable[1].Name).toBe('Aparna Mondal')
    })
  })

  // =========================================================================
  // 10. FormXXIVResolver Tests
  // =========================================================================
  describe('FormXXIVResolver (CBA Act Section 14(1) Agreement / Final Vesting)', () => {
    let resolver: FormXXIVResolver

    beforeEach(() => {
      resolver = new FormXXIVResolver()
    })

    it('resolves Section 14(1) CBA Act agreement and AgreementPlotsTable', async () => {
      const mockApp = {
        application_id: 'app-xxiv-001',
        nominee_name: 'Bikash Mahato',
        form_v_data: {
          NomineeName: 'Bikash Mahato',
        },
        form_vi_data: {
          LandOwnerName: 'Dhirendra Mahato',
        },
        nominee_pool: {
          land_owner: {
            owner_name: 'Dhirendra Mahato',
            father_name: 'Khudi Mahato',
          },
        },
      }

      const mockProposal = {
        proposal_id: 'prop-xxiv-001',
        gazette_s4_ref: 'SO 101(E)',
        gazette_s4_dt: new Date('2018-02-10'),
        gazette_s7_ref: 'SO 202(E)',
        gazette_s7_dt: new Date('2019-01-15'),
        gazette_s9_ref: 'SO 303(E)',
        gazette_s9_dt: new Date('2020-03-20'),
        gazette_s11_ref: 'SO 404(E)',
        gazette_s11_dt: new Date('2021-05-25'),
        area: { area_name: 'Rajmahal Area' },
        plot_schedule: [
          {
            schedule_id: 901,
            plot_no: '1904701LR901',
            to_be_acquired_area: 2.0,
            total_ror_area: 2.0,
            mouza: { mouza_name: 'Simlong' },
          },
        ],
        compensation_payroll: [
          {
            total_award: 1200000,
          },
        ],
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.acq_proposal.findFirst).mockResolvedValue(mockProposal as any)

      const result = await resolver.resolve('app-xxiv-001')

      expect(result.fields.FirstPartEclRepresentative).toContain('Eastern Coalfields Limited')
      expect(result.fields.SecondPartLandloserName).toBe('Dhirendra Mahato')
      expect(result.fields.SecondPartFatherSpouse).toBe('Khudi Mahato')
      expect(result.fields.PermanentRelinquishmentClause).toContain('relinquishment')
      expect(result.fields.EmploymentTermsAgreement).toContain('CIL R&R Policy 2012')
      expect(result.fields.CbaSection4NotificationRef).toContain('SO 101(E)')
      expect(result.fields.CbaSection11NotificationRef).toContain('SO 404(E)')
      expect(result.fields.TotalAgreedCompensationRs).toContain('12,00,000')

      expect(result.tables.AgreementPlotsTable).toBeDefined()
      expect(result.tables.AgreementPlotsTable.length).toBe(1)
      expect(result.tables.AgreementPlotsTable[0].PlotNo).toBe('LR 901')
    })
  })

  // =========================================================================
  // 11. AttestationFormResolver Tests
  // =========================================================================
  describe('AttestationFormResolver (Statutory Attestation & Police Verification)', () => {
    let resolver: AttestationFormResolver

    beforeEach(() => {
      resolver = new AttestationFormResolver()
    })

    it('resolves candidate bio-data, 5-year residence, criminal declaration, and tables', async () => {
      const mockApp = {
        application_id: 'app-attest-001',
        nominee_name: 'Debasish Banerjee',
        nominee_dob: new Date('1997-11-20'),
        nominee_education: 'Graduate B.Com (Hons)',
        nominee_category: 'General',
        form_v_data: {
          NomineeName: 'Debasish Banerjee',
          FatherHusbandName: 'Late Somnath Banerjee',
          MotherName: 'Gita Banerjee',
          SpouseName: 'N/A',
          PresentAddress: 'Vill: Kajora, PO: Kajora Gram, Dist: Paschim Bardhaman, PIN: 713384',
          PermanentAddress: 'Vill: Kajora, PO: Kajora Gram, Dist: Paschim Bardhaman, PIN: 713384',
          Nationality: 'Indian',
          Religion: 'Hinduism',
          AadhaarNo: '123456789012',
          NomineePan: 'ABCDE1234F',
          MobileNo: '9876543210',
        },
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)

      const result = await resolver.resolve('app-attest-001')

      expect(result.fields.CandidateFullName).toBe('DEBASISH BANERJEE')
      expect(result.fields.FatherName).toBe('Late Somnath Banerjee')
      expect(result.fields.MotherName).toBe('Gita Banerjee')
      expect(result.fields.SpouseName).toBe('N/A')
      expect(result.fields.DateOfBirth).toBe('20/11/1997')
      expect(result.fields.PresentAddress).toContain('Kajora')
      expect(result.fields.PermanentAddress).toContain('Kajora')
      expect(result.fields.Nationality).toBe('Indian')
      expect(result.fields.Religion).toBe('Hinduism')
      expect(result.fields.CasteCategory).toBe('General')
      expect(result.fields.CriminalProceedingsDeclaration).toContain('None')
      expect(result.fields.AadhaarNo).toBe('•••• •••• 9012')
      expect(result.fields.PanNo).toBe('***-****-234F')

      expect(result.tables.FamilyMembersTable).toBeDefined()
      expect(result.tables.FamilyMembersTable.length).toBe(3)
      expect(result.tables.FamilyMembersTable[0].Relationship).toBe('Father')
      expect(result.tables.FamilyMembersTable[1].Relationship).toBe('Mother')
      expect(result.tables.FamilyMembersTable[2].Relationship).toBe('Self (Candidate)')

      expect(result.tables.EducationalQualificationsTable).toBeDefined()
      expect(result.tables.EducationalQualificationsTable.length).toBe(2)
      expect(result.tables.EducationalQualificationsTable[1].ExaminationPassed).toBe('Graduate B.Com (Hons)')
    })
  })
})
