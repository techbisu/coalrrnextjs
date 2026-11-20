import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ShareMatchService } from '@/modules/claims/services/ShareMatchService'
import { ClaimTallyService } from '@/domain/services/claims/ClaimTallyService'
import { ApproveClaimUseCase } from '@/application/use-cases/land-acquisition/claims/ApproveClaimUseCase'
import { MaterializeClaimUseCase } from '@/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase'
import { EventBus } from '@/core/notifications/EventBus'

vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: {
      findUnique: vi.fn(),
    },
    account: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(),
  },
}))

import { db } from '@/lib/db'

describe('Title Scrutiny Tally Engine & First-Write-Wins Backfill', () => {
  describe('ShareMatchService - Hard Statutory Keys vs Informational Name Triage', () => {
    it('evaluates exact khatian + exact acres with low name similarity (0.72) as Tier 1 MATCH (1.0000)', () => {
      const result = ShareMatchService.matchSingle(
        {
          khatian_no: '105',
          claimed_area: '0.4500',
          claimant_name: 'Binod Bihari Mahato', // Middle name variation yields ~0.73 similarity
          ownership_source: 'RECORDED_OWNER',
        },
        {
          share_reg_id: 'SRG-001',
          khatian_no: '105',
          share_area: '0.4500',
          owner_name: 'Binod Mahato', // RoR recorded without middle name
          share_status: 'UNCLAIMED',
        }
      )

      expect(result.tally_status).toBe('MATCH')
      expect(result.tally_score).toBe(1.0000)
      expect(result.match_detail.tier).toBe(1)
      expect(result.matched_share_id).toBe('SRG-001')
      expect(result.match_detail.khatian).toBe('exact')
      expect(result.match_detail.acres).toBe('exact')
      expect(result.match_detail.name_similarity).toBeLessThan(0.9)

      // Verify name variation is captured as informational triage note, NOT fatal blocker
      const infoReason = result.discrepancy_reasons.find((r) => r.includes('Informational triage only'))
      expect(infoReason).toBeDefined()
      expect(infoReason).toContain('Name variation noted')
    })

    it('routes INHERITED claims with exact khatian and acres to Tier 2 PENDING_REVIEW', () => {
      const result = ShareMatchService.matchSingle(
        {
          khatian_no: '105',
          claimed_area: '0.4500',
          claimant_name: 'Suresh Mahato',
          ownership_source: 'INHERITED',
        },
        {
          share_reg_id: 'SRG-002',
          khatian_no: '105',
          share_area: '0.4500',
          owner_name: 'Late Haradhan Mahato',
          share_status: 'UNCLAIMED',
        }
      )

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.match_detail.tier).toBe(2)
      expect(result.matched_share_id).toBeNull() // Not auto-matched until legal officer scrutiny
      expect(result.discrepancy_reasons).toContain(
        'Inherited claim: requires BL&LRO authentication and genealogical chart'
      )
    })

    it('routes PURCHASED claims with exact khatian and acres to Tier 2 PENDING_REVIEW', () => {
      const result = ShareMatchService.matchSingle(
        {
          khatian_no: '202',
          claimed_area: '1.2000',
          claimant_name: 'Ajay Roy',
          ownership_source: 'PURCHASED',
        },
        {
          share_reg_id: 'SRG-003',
          khatian_no: '202',
          share_area: '1.2000',
          owner_name: 'Naren Roy',
          share_status: 'UNCLAIMED',
        }
      )

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.match_detail.tier).toBe(2)
      expect(result.matched_share_id).toBeNull()
      expect(result.discrepancy_reasons).toContain(
        'Purchased claim: requires registered sale deed title verification'
      )
    })

    it('supports Direct Purchase deed-based matching when khatian is absent', () => {
      const result = ShareMatchService.matchSingle(
        {
          khatian_no: null,
          deed_reg_no: 'DEED-2026-WB-991',
          claimed_area: '0.7500',
          claimant_name: 'Binod Agarwal',
          ownership_source: 'PURCHASED',
        },
        {
          share_reg_id: 'SRG-DP-01',
          khatian_no: null,
          deed_reg_no: 'DEED-2026-WB-991',
          share_area: '0.7500',
          owner_name: 'Binod Agarwal',
          share_status: 'UNCLAIMED',
        }
      )

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.match_detail.tier).toBe(2)
      expect(result.match_detail.khatian).toBe('exact') // Deed matched
      expect(result.match_detail.acres).toBe('exact')
    })
  })

  describe('ClaimTallyService - Domain Verification Alignment', () => {
    it('evaluates exact khatian + acres as Tier 1 MATCH and records informational triage note for minor name variation', () => {
      const result = ClaimTallyService.evaluateMatch(
        {
          khatian_no: '305',
          own_share_acres: 0.8200,
          claimant_name: 'Gopal Chandra Mukherjee',
          ownership_source: 'RECORDED_OWNER',
        },
        {
          khatian_no: '305',
          share_acres: 0.8200,
          owner_name: 'Gopal Mukhopadhyay', // Vernacular surname divergence
          share_status: 'UNCLAIMED',
        }
      )

      expect(result.match_status).toBe('MATCH')
      expect(result.match_score).toBe(1.0000)
      expect(result.match_detail.tier).toBe(1)
      expect(result.match_detail.notes).toContain('Informational triage only')
    })
  })

  describe('ApproveClaimUseCase - Heir Scrutiny Guard & First-Write-Wins PAN Backfill', () => {
    const mockTx = {
      share_register: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      land_owner: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      },
      account: {
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      form_i_claim: {
        update: vi.fn(),
      },
      form_i_claim_plot: {
        update: vi.fn(),
      },
      bank_account: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    }

    const mockTxManager = {
      runInTransaction: vi.fn(async (cb) => cb(mockTx)),
    } as any

    const mockMaterializeClaimUseCase = {
      execute: vi.fn(),
    } as any

    beforeEach(() => {
      vi.clearAllMocks()
      mockTx.land_owner.create.mockImplementation(async ({ data }: any) => ({
        owner_id: data.owner_id || 'generated-owner-id',
        ...data,
      }))
    })

    it('rejects INHERITED claim when legal heir succession documents are missing (ERR_HEIR_DOCUMENT_REQUIRED)', async () => {
      ;(db.form_i_claim.findUnique as any).mockResolvedValue({
        id: 'claim-inherited-err',
        claim_code: 'CLAIM-2026-INH-01',
        ownership_source: 'INHERITED',
        magistrate_affidavit_doc_id: null,
        title_deed_doc_id: null,
        form_i_claim_plot: [],
      })

      const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
      const result = await useCase.execute({ claim_id: 'claim-inherited-err' })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('ERR_HEIR_DOCUMENT_REQUIRED')
      expect(mockTxManager.runInTransaction).not.toHaveBeenCalled()
    })

    it('approves INHERITED claim when magistrate affidavit succession document is present', async () => {
      const claimantPanHash = 'c'.repeat(64)
      ;(db.form_i_claim.findUnique as any).mockResolvedValue({
        id: 'claim-inherited-ok',
        claim_code: 'CLAIM-2026-INH-02',
        ownership_source: 'INHERITED',
        magistrate_affidavit_doc_id: 'DOC-MAGISTRATE-AFFIDAVIT-77',
        share_reg_id: 'SRG-INH-01',
        citizen_id_hash: claimantPanHash,
        claimant_name: 'Anjali Soren',
        form_i_claim_plot: [{ id: 'p-1', share_reg_id: 'SRG-INH-01' }],
      })

      mockTx.share_register.findUnique.mockResolvedValue({
        share_reg_id: 'SRG-INH-01',
        owner_id: 'owner-ror-inh',
        share_status: 'UNCLAIMED',
      })

      mockTx.land_owner.findUnique.mockResolvedValue({
        owner_id: 'owner-ror-inh',
        full_name: 'Late Chunaram Soren',
        pan_hash: null,
      })

      const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
      const result = await useCase.execute({ claim_id: 'claim-inherited-ok', approved_by: 'LEGAL_OFFICER_1' })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.ecl_approval_status).toBe('APPROVED')
    })

    it('approves INHERITED claim without ERR_IDENTITY_CONFLICT when recorded owner has different PAN, preserving ancestor PAN and creating heir land_owner', async () => {
      const ancestorPanHash = '4'.repeat(64)
      const claimantPlainPan = 'ABCDX1890T'

      ;(db.form_i_claim.findUnique as any).mockResolvedValue({
        id: 'claim-inherited-diff-pan',
        claim_code: 'CLAIM-2026-INH-DIFF',
        ownership_source: 'INHERITED',
        magistrate_affidavit_doc_id: 'DOC-MAGISTRATE-AFFIDAVIT-88',
        share_reg_id: 'SRG-INH-DIFF-01',
        claimant_name: 'Rohit Soren',
        meta: { pan: claimantPlainPan },
        form_i_claim_plot: [{ id: 'p-diff-1', share_reg_id: 'SRG-INH-DIFF-01' }],
      })

      mockTx.share_register.findUnique.mockResolvedValue({
        share_reg_id: 'SRG-INH-DIFF-01',
        owner_id: 'ancestor-owner-4404',
        share_status: 'UNCLAIMED',
      })

      mockTx.land_owner.findUnique.mockResolvedValue({
        owner_id: 'ancestor-owner-4404',
        full_name: 'Late Birendra Soren',
        pan_hash: ancestorPanHash,
        pan_last4: '4404',
      })

      mockTx.land_owner.findFirst.mockResolvedValue(null)

      const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
      const result = await useCase.execute({
        claim_id: 'claim-inherited-diff-pan',
        approved_by: 'LEGAL_OFFICER_HEIR',
        heir_verified: true,
      })

      // Must succeed without throwing ERR_IDENTITY_CONFLICT
      expect(result.isSuccess).toBe(true)
      expect(result.value!.ecl_approval_status).toBe('APPROVED')
      expect(result.value!.owner_id).not.toBe('ancestor-owner-4404')

      // Recorded owner's record must NOT be updated (ancestor's PAN remains intact)
      expect(mockTx.land_owner.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          where: { owner_id: 'ancestor-owner-4404' },
        })
      )

      // Legal heir's land_owner record must be created with heir's PAN ending in 890T
      expect(mockTx.land_owner.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            pan_last4: '890T',
            full_name: 'Rohit Soren',
            owner_type: 'PERSON',
          }),
        })
      )

      // Share register must link to the legal heir's resolved owner_id
      expect(mockTx.share_register.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { share_reg_id: 'SRG-INH-DIFF-01' },
          data: expect.objectContaining({
            owner_id: result.value!.owner_id,
            share_status: 'CLAIMED',
          }),
        })
      )
    })

    it('fails loud on PAN collision with ERR_IDENTITY_CONFLICT when recorded owner already has a different PAN', async () => {
      const claimantPanHash = '1'.repeat(64)
      const existingPanHash = '2'.repeat(64)

      ;(db.form_i_claim.findUnique as any).mockResolvedValue({
        id: 'claim-collision',
        claim_code: 'CLAIM-2026-COL-01',
        ownership_source: 'RECORDED_OWNER',
        share_reg_id: 'SRG-EXISTING',
        citizen_id_hash: claimantPanHash,
        claimant_name: 'Fraudulent Claimant',
        form_i_claim_plot: [{ id: 'p-2', share_reg_id: 'SRG-EXISTING' }],
      })

      mockTx.share_register.findUnique.mockResolvedValue({
        share_reg_id: 'SRG-EXISTING',
        owner_id: 'owner-verified-already',
      })

      mockTx.land_owner.findUnique.mockResolvedValue({
        owner_id: 'owner-verified-already',
        full_name: 'Original Real Owner',
        pan_hash: existingPanHash,
        pan_last4: '2222',
      })

      const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
      const result = await useCase.execute({ claim_id: 'claim-collision', approved_by: 'LEGAL_OFFICER_2' })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('ERR_IDENTITY_CONFLICT')
      expect(mockTx.land_owner.update).not.toHaveBeenCalled()
    })

    it('performs atomic First-Write-Wins in-place update on virgin land_owner row', async () => {
      const claimantPanHash = '9'.repeat(64)

      ;(db.form_i_claim.findUnique as any).mockResolvedValue({
        id: 'claim-fww',
        claim_code: 'CLAIM-2026-FWW-01',
        ownership_source: 'RECORDED_OWNER',
        share_reg_id: 'SRG-VIRGIN-01',
        citizen_id_hash: claimantPanHash,
        claimant_name: 'Dilip Ghosh',
        form_i_claim_plot: [{ id: 'p-3', share_reg_id: 'SRG-VIRGIN-01' }],
      })

      mockTx.share_register.findUnique.mockResolvedValue({
        share_reg_id: 'SRG-VIRGIN-01',
        owner_id: 'owner-unverified-ror',
        share_status: 'UNCLAIMED',
      })

      mockTx.land_owner.findUnique.mockResolvedValue({
        owner_id: 'owner-unverified-ror',
        full_name: 'Land Owner',
        pan_hash: null, // Virgin RoR row
      })

      const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
      const result = await useCase.execute({ claim_id: 'claim-fww', approved_by: 'LEGAL_OFFICER_3' })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.owner_id).toBe('owner-unverified-ror')

      // Assert in-place atomic update occurred
      expect(mockTx.land_owner.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { owner_id: 'owner-unverified-ror' },
          data: expect.objectContaining({
            pan_hash: claimantPanHash,
            full_name: 'Dilip Ghosh',
          }),
        })
      )

      // Assert no duplicate land_owner entity created
      expect(mockTx.land_owner.create).not.toHaveBeenCalled()

      // Assert share_register updated to CLAIMED
      expect(mockTx.share_register.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { share_reg_id: 'SRG-VIRGIN-01' },
          data: expect.objectContaining({
            share_status: 'CLAIMED',
            pan_hash: claimantPanHash,
          }),
        })
      )
    })
  })

  describe('MaterializeClaimUseCase - Case B Direct Purchase khatian_id = NULL Invariant', () => {
    it('materializes Direct Purchase claims with khatian_id = NULL on claims.share_register', async () => {
      const mockShareRegisterRepo = {
        create: vi.fn().mockResolvedValue({ share_reg_id: 'SRG-D001' }),
      } as any

      const mockKhatianShareRepo = {
        create: vi.fn().mockResolvedValue({ share_id: 'SH-001' }),
      } as any

      const mockTx = {
        form_i_claim: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'claim-dp-case-b',
            claim_code: 'CLAIM-DP-2026-001',
            acq_mode_id: BigInt(6), // Direct Purchase mode
            village_lgd: '1928001',
            citizen_id_hash: 'd'.repeat(64),
            claimant_name: 'Tapan Kumar Roy',
            form_i_claim_plot: [
              {
                id: 'plot-dp-1',
                plot_no: '881',
                khatian_no: null,
                khatian_type: '1',
                own_share_acres: '1.5000',
                plot_schedule_id: null,
              },
            ],
          }),
          update: vi.fn(),
        },
        land_plot: {
          findFirst: vi.fn().mockResolvedValue({
            plot_id: BigInt(19280011881),
            mouza_lgd: BigInt(1928001),
          }),
        },
        khatian: {
          findFirst: vi.fn().mockResolvedValue({
            khatian_id: '192800111',
          }),
        },
        khatian_plot: {
          findFirst: vi.fn().mockResolvedValue({
            khatian_plot_id: 'KP-001',
          }),
        },
        land_owner: {
          findFirst: vi.fn().mockResolvedValue({
            owner_id: 'LO-DP-001',
          }),
        },
        khatian_share: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        form_i_claim_plot: {
          update: vi.fn(),
        },
        account: {
          update: vi.fn(),
        },
      }

      const mockKhatianRepo = {
        getOrCreate: vi.fn().mockResolvedValue({ khatian_id: '192800111' }),
      } as any

      const mockKhatianPlotRepo = {
        getOrCreate: vi.fn().mockResolvedValue({ khatian_plot_id: 'KP-001' }),
      } as any

      const mockTxManager = {
        runInTransaction: vi.fn(async (cb) => cb(mockTx)),
      } as any

      const materializeUseCase = new MaterializeClaimUseCase(
        mockTxManager,
        mockKhatianRepo,
        mockKhatianPlotRepo,
        mockKhatianShareRepo,
        mockShareRegisterRepo
      )

      const result = await materializeUseCase.execute({
        claim_id: 'claim-dp-case-b',
        actor: 'TEST_LAWYER',
      })

      expect(result.isSuccess).toBe(true)

      // Contract check: khatianId MUST be null for Direct Purchase claims (mode_id = 6)
      expect(mockShareRegisterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          acqModeId: BigInt(6),
          khatianId: null, // Critical Contract C4 invariant
          ownerType: 'CITIZEN',
          shareStatus: 'CLAIMED',
        }),
        mockTx
      )

      // Also plot entry updated with khatian_id = null
      expect(mockTx.form_i_claim_plot.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            khatian_id: null,
            title_approval_status: 'CLEAR',
          }),
        })
      )
    })
  })
})
