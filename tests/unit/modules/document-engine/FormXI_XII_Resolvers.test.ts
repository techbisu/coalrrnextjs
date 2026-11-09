import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormXIResolver } from '@/modules/document-engine/application/resolvers/FormXIResolver'
import { FormXIIResolver } from '@/modules/document-engine/application/resolvers/FormXIIResolver'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findFirst: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
    },
    account: {
      findFirst: vi.fn(),
    },
    land_owner: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
    },
    acq_proposal: {
      findMany: vi.fn(),
    },
    record: {
      findMany: vi.fn(),
    },
    mutation: {
      findMany: vi.fn(),
    },
    $queryRawUnsafe: vi.fn(),
  },
}))

describe('Statutory Form-XI and Form-XII Document Resolvers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('FormXIResolver', () => {
    let resolver: FormXIResolver

    beforeEach(() => {
      resolver = new FormXIResolver()
    })

    it('resolves header fields, summary totals, and 36-column table rows from application and nominee pool', async () => {
      const mockApp = {
        application_id: 'app-xi-001',
        application_code: 'EMP/KOC/2026/001',
        job_serial_no: 42,
        job_serial_code: 'EMP-PROP-42',
        nominee_name: 'Subhas Chandra Bose',
        entry_ts: BigInt(1762416000), // ~Nov 2025/2026 epoch
        form_v_data: {
          NomineeName: 'Subhas Chandra Bose',
          FatherHusbandName: 'Janakinath Bose',
          NomineePan: 'ABCDE1234F',
        },
        form_vi_data: {
          Relationship: 'Son',
        },
        nominee_pool: {
          pool_id: 'pool-xi-001',
          pooled_acreage: '2.5000',
          nominee_name: 'Subhas Chandra Bose',
          relationship_with_landloser: 'Son',
          nominee_pool_contribution: [
            {
              id: 'contrib-1',
              share_acres: '1.5000',
              plot_id: '101',
              form_i_claim_id: 'claim-1',
              share_register: {
                proposal_id: 'prop-001',
                acq_mode_id: 1, // CBA Act
                plot_no: '101',
                landowner_name: 'Janakinath Bose',
                mouza: 'Kunustoria',
                khatian_no: '55/1',
              },
            },
            {
              id: 'contrib-2',
              share_acres: '1.0000',
              plot_id: '102',
              form_i_claim_id: 'claim-2',
              share_register: {
                proposal_id: 'prop-002',
                acq_mode_id: 6, // Direct Purchase
                plot_no: '102',
                landowner_name: 'Prabhabati Bose',
                mouza: 'Kunustoria',
                khatian_no: '60/2',
              },
            },
          ],
        },
        project: {
          projNm: 'Kunustoria OCP',
          area: 'Eastern Coalfields Limited - Area 1',
        },
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        {
          id: 'claim-1',
          claimant_name: 'Janakinath Bose',
          father_husband_name: 'Harish Chandra Bose',
          form_i_claim_plot: [
            {
              plot_no: '101',
              mouza: 'Kunustoria',
              total_ror_area: '3.0000',
              own_share_acres: '1.5000',
              khatian_no: '55/1',
            },
          ],
        },
        {
          id: 'claim-2',
          claimant_name: 'Prabhabati Bose',
          father_husband_name: 'Janakinath Bose',
          form_i_claim_plot: [
            {
              plot_no: '102',
              mouza: 'Kunustoria',
              total_ror_area: '2.0000',
              own_share_acres: '1.0000',
              khatian_no: '60/2',
              link_deed_no: '9876/2024',
            },
          ],
        },
      ] as any)

      const result = await resolver.resolve('app-xi-001')

      // 1. Verify Header fields
      expect(result).toBeDefined()
      expect(result.fields.AreaName).toBe('Eastern Coalfields Limited - Area 1')
      expect(result.fields.ProjectName).toBe('Kunustoria OCP')
      expect(result.fields.NomineeName).toBe('Subhas Chandra Bose')
      expect(result.fields.NomineeFatherName).toBe('Janakinath Bose')
      expect(result.fields.NomineePAN).toBe('***-****-1234')
      expect(result.fields.ProposalRefNo).toBe('EMP-PROP-42')
      expect(result.fields.EmploymentSerialNo).toBe('42')
      expect(result.fields.TotalAcreagePooled).toBe('2.5000')

      // 2. Verify Summary Totals
      expect(result.fields.TotalOfferedCBA).toBe('1.5000')
      expect(result.fields.TotalOfferedDirectPurchase).toBe('1.0000')
      expect(result.fields.GrandTotalOfferedArea).toBe('2.5000')
      expect(result.fields.TotalApprovedCBA).toBe('1.5000')
      expect(result.fields.TotalApprovedDirectPurchase).toBe('1.0000')
      expect(result.fields.GrandTotalApprovedArea).toBe('2.5000')

      // 3. Verify Signatures & Placeholders
      expect(result.fields.ClerkSignaturePlaceholder).toContain('Clerk/Amin/Rev. Inspector')
      expect(result.fields.SurveyorSignaturePlaceholder).toContain('Surveyor/Survey Officer')
      expect(result.fields.ManagerSignaturePlaceholder).toContain('Manager')
      expect(result.fields.AgentSignaturePlaceholder).toContain('Agent')
      expect(result.fields.AreaLandDealingOfficerSignaturePlaceholder).toContain('Area Land Dealing Officer')
      expect(result.signatures).toHaveLength(5)

      // 4. Verify Table structure and aliases
      expect(result.tables.LandSummaryTable).toBeDefined()
      expect(result.tables.CompositeLandSchedule).toBe(result.tables.LandSummaryTable)
      expect(result.tables.Plots).toBe(result.tables.LandSummaryTable)
      expect(result.tables.LandSummaryTable).toHaveLength(2)

      // 5. Verify all 36 columns on Row 1 (CBA Act)
      const row1 = result.tables.LandSummaryTable[0]
      expect(row1.SlNo).toBe(1)
      expect(row1.LandownerName).toBe('Janakinath Bose')
      expect(row1.RelationshipWithNominee).toBe('Son')
      expect(row1.Mouza).toBe('Kunustoria')
      expect(row1.PlotNo).toBeDefined()
      expect(row1.TotalPlotArea).toBe('3.0000')
      expect(row1.ApprovedCBAArea).toBe('1.5000')
      expect(row1.ApprovedLAArea).toBe('0.0000')
      expect(row1.ApprovedDirectPurchaseArea).toBe('0.0000')
      expect(row1.TotalApprovedArea).toBe('1.5000')
      expect(row1.LegalInstrumentsRef).toBeDefined()
      expect(row1.LRKhatianNo).toBe('55/1')
      expect(row1.ShareInKhatian).toBeDefined()
      expect(row1.LandShareAcres).toBe('1.5000')
      expect(row1.AcquiredCBAArea).toBe('1.5000')
      expect(row1.AcquiredLAArea).toBe('0.0000')
      expect(row1.AcquiredDirectPurchaseArea).toBe('0.0000')
      expect(row1.TotalAcquiredArea).toBe('1.5000')
      expect(row1.AcquisitionRefCBA).toBeDefined()
      expect(row1.AcquisitionRefLA).toBe('NA')
      expect(row1.AcquisitionRefDirectPurchase).toBe('NA')
      expect(row1.OfferedCBAArea).toBe('1.5000')
      expect(row1.OfferedLAArea).toBe('0.0000')
      expect(row1.OfferedDirectPurchaseArea).toBe('0.0000')
      expect(row1.TotalOfferedArea).toBe('1.5000')
      expect(row1.PastOfferedCBAArea).toBe('0.0000')
      expect(row1.PastOfferedLAArea).toBe('0.0000')
      expect(row1.PastOfferedDirectPurchaseArea).toBe('0.0000')
      expect(row1.TotalPastOfferedArea).toBe('0.0000')
      expect(row1.BalanceLandArea).toBe('1.5000')
      expect(row1.ECLKhatianNo).toBeDefined()
      expect(row1.PossessionDate).toBeDefined()
      expect(row1.DateOfUse).toBeDefined()
      expect(row1.PurposeOfAcquisition).toBeDefined()
      expect(row1.BoardMeetingRef).toBeDefined()
      expect(row1.Remarks).toBeDefined()

      // 6. Verify Row 2 (Direct Purchase)
      const row2 = result.tables.LandSummaryTable[1]
      expect(row2.SlNo).toBe(2)
      expect(row2.LandownerName).toBe('Prabhabati Bose')
      expect(row2.ApprovedCBAArea).toBe('0.0000')
      expect(row2.ApprovedDirectPurchaseArea).toBe('1.0000')
      expect(row2.TotalApprovedArea).toBe('1.0000')
      expect(row2.OfferedDirectPurchaseArea).toBe('1.0000')
      expect(row2.TotalOfferedArea).toBe('1.0000')
      expect(row2.LegalInstrumentsRef).toContain('9876/2024')
    })

    it('returns graceful fallback when application or pool is not found', async () => {
      vi.mocked(db.application.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)

      const result = await resolver.resolve('non-existent-id')

      expect(result).toBeDefined()
      expect(result.fields.Status).toBe('NOT_FOUND')
      expect(result.fields.NomineeName).toBe('N/A')
      expect(result.tables.LandSummaryTable).toEqual([])
      expect(result.tables.CompositeLandSchedule).toEqual([])
      expect(result.tables.Plots).toEqual([])
      expect(result.signatures).toHaveLength(5)
    })
  })

  describe('FormXIIResolver', () => {
    let resolver: FormXIIResolver

    beforeEach(() => {
      resolver = new FormXIIResolver()
    })

    it('resolves header fields, aggregates quantum of land by landowner, and computes grand totals', async () => {
      const mockApp = {
        application_id: 'app-xii-001',
        application_code: 'EMP/KOC/2026/002',
        job_serial_no: 77,
        job_serial_code: 'EMP-PROP-77',
        nominee_name: 'Birsa Munda',
        entry_ts: BigInt(1762416000),
        form_v_data: {
          NomineeName: 'Birsa Munda',
          FatherHusbandName: 'Sugana Munda',
          NomineePan: 'PQRST5678K',
        },
        nominee_pool: {
          pool_id: 'pool-xii-001',
          pooled_acreage: '3.2000',
          nominee_name: 'Birsa Munda',
          relationship_with_landloser: 'Son',
          threshold_met: true,
          nominee_pool_contribution: [
            {
              id: 'c-1',
              share_acres: '1.2000',
              plot_id: '201',
              form_i_claim_id: 'c-claim-1',
              share_register: {
                acq_mode_id: 1, // CBA
                plot_no: '201',
                landowner_name: 'Sugana Munda',
                mouza: 'Chalkad',
                khatian_no: '10',
              },
            },
            {
              id: 'c-2',
              share_acres: '0.8000',
              plot_id: '202',
              form_i_claim_id: 'c-claim-1',
              share_register: {
                acq_mode_id: 6, // Direct Purchase
                plot_no: '202',
                landowner_name: 'Sugana Munda', // Same landowner, different plot/mode
                mouza: 'Chalkad',
                khatian_no: '10',
              },
            },
            {
              id: 'c-3',
              share_acres: '1.2000',
              plot_id: '301',
              form_i_claim_id: 'c-claim-2',
              share_register: {
                acq_mode_id: 2, // LA
                plot_no: '301',
                landowner_name: 'Karmi Hatu', // Second landowner
                mouza: 'Chalkad',
                khatian_no: '25',
              },
            },
          ],
        },
        project: {
          projNm: 'Urimari Colliery',
          area: 'Barkasayal Area',
        },
      }

      vi.mocked(db.application.findFirst).mockResolvedValue(mockApp as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        {
          id: 'c-claim-1',
          claimant_name: 'Sugana Munda',
          form_i_claim_plot: [
            { plot_no: '201', mouza: 'Chalkad', khatian_no: '10' },
            { plot_no: '202', mouza: 'Chalkad', khatian_no: '10' },
          ],
        },
        {
          id: 'c-claim-2',
          claimant_name: 'Karmi Hatu',
          form_i_claim_plot: [
            { plot_no: '301', mouza: 'Chalkad', khatian_no: '25' },
          ],
        },
      ] as any)

      const result = await resolver.resolve('app-xii-001')

      // 1. Verify Header fields
      expect(result).toBeDefined()
      expect(result.fields.AreaName).toBe('Barkasayal Area')
      expect(result.fields.ProjectName).toBe('Urimari Colliery')
      expect(result.fields.NomineeName).toBe('Birsa Munda')
      expect(result.fields.NomineeFatherName).toBe('Sugana Munda')
      expect(result.fields.NomineePAN).toBe('***-****-5678')
      expect(result.fields.ProposalRefNo).toBe('EMP-PROP-77')
      expect(result.fields.EmploymentSerialNo).toBe('77')
      expect(result.fields.TotalLandOffered).toBe('3.2000')

      // 2. Verify Summary Totals
      expect(result.fields.TotalOfferedCBA).toBe('1.2000')
      expect(result.fields.TotalOfferedLA).toBe('1.2000')
      expect(result.fields.TotalOfferedDirectPurchase).toBe('0.8000')
      expect(result.fields.GrandTotalOfferedAcres).toBe('3.2000')
      expect(result.fields.ThresholdMet).toBe('Yes')

      // 3. Verify Table structure and aliases
      expect(result.tables.QuantumLandTable).toBeDefined()
      expect(result.tables.LandownerQuantumList).toBe(result.tables.QuantumLandTable)
      expect(result.tables.Rows).toBe(result.tables.QuantumLandTable)

      // 4. Verify Grouping: 2 distinct landowners
      expect(result.tables.QuantumLandTable).toHaveLength(2)

      // Landowner 1: Sugana Munda (CBA 1.2000 + Direct 0.8000 = Grand Total 2.0000)
      const owner1 = result.tables.QuantumLandTable.find((r: any) => r.LandownerName === 'Sugana Munda')
      expect(owner1).toBeDefined()
      expect(owner1.OfferedCBAArea).toBe('1.2000')
      expect(owner1.OfferedLAArea).toBe('0.0000')
      expect(owner1.OfferedDirectPurchaseArea).toBe('0.8000')
      expect(owner1.GrandTotalArea).toBe('2.0000')
      expect(owner1.ECLMutationRef).toContain('Chalkad')

      // Landowner 2: Karmi Hatu (LA 1.2000 = Grand Total 1.2000)
      const owner2 = result.tables.QuantumLandTable.find((r: any) => r.LandownerName === 'Karmi Hatu')
      expect(owner2).toBeDefined()
      expect(owner2.OfferedCBAArea).toBe('0.0000')
      expect(owner2.OfferedLAArea).toBe('1.2000')
      expect(owner2.OfferedDirectPurchaseArea).toBe('0.0000')
      expect(owner2.GrandTotalArea).toBe('1.2000')

      // 5. Verify Signatories
      expect(result.fields.LandClerkSignaturePlaceholder).toContain('Land Clerk/Amin/Rev.Inspector')
      expect(result.fields.ManagerSignaturePlaceholder).toContain('Manager')
      expect(result.fields.AgentSignaturePlaceholder).toContain('P.O./Agent')
      expect(result.fields.AreaLandDealingOfficerSignaturePlaceholder).toContain('Area Land Dealing Officer')
      expect(result.fields.AreaPersonnelManagerSignaturePlaceholder).toContain('Area Personnel Manager')
      expect(result.signatures).toHaveLength(5)
    })

    it('returns graceful fallback when application or pool is not found', async () => {
      vi.mocked(db.application.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)

      const result = await resolver.resolve('missing-pool-id')

      expect(result).toBeDefined()
      expect(result.fields.Status).toBe('NOT_FOUND')
      expect(result.fields.ThresholdMet).toBe('No')
      expect(result.tables.QuantumLandTable).toEqual([])
      expect(result.tables.LandownerQuantumList).toEqual([])
      expect(result.tables.Rows).toEqual([])
      expect(result.signatures).toHaveLength(5)
    })
  })

  describe('ResolverRegistry', () => {
    it('registers and retrieves FormXIResolver and FormXIIResolver', () => {
      const registry = new ResolverRegistry()

      expect(registry.hasResolver('FORM_XI')).toBe(true)
      expect(registry.hasResolver('FORM_XII')).toBe(true)

      const formXI = registry.getResolver('FORM_XI')
      expect(formXI).toBeInstanceOf(FormXIResolver)

      const formXII = registry.getResolver('FORM_XII')
      expect(formXII).toBeInstanceOf(FormXIIResolver)
    })
  })
})
