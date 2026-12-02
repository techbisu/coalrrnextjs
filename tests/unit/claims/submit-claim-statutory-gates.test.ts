import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

vi.mock('@/lib/db', () => ({
  db: {
    account: {
      findFirst: vi.fn(),
    },
    land_owner: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
    share_register: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    form_i_claim: {
      count: vi.fn().mockResolvedValue(12),
      update: vi.fn(),
    },
    $queryRawUnsafe: vi.fn().mockResolvedValue([{ code: 'FORM1-2026-00013' }]),
  },
}))

import { db } from '@/lib/db'

describe('SubmitClaimUseCase Statutory Verification Gates', () => {
  const claimantPan = 'ABCDE1234F'
  const claimantPanHash = IdentityCryptoService.hashPAN(claimantPan)

  const mockClaimRepo = {
    create: vi.fn(),
    findByCitizenAndPlot: vi.fn().mockResolvedValue(null),
    findShareRegisterWithKhatian: vi.fn(),
    findCandidateSharesForSchedule: vi.fn(),
    findPlotScheduleByNoOrId: vi.fn(),
    isProposalShareRegisterLocked: vi.fn(),
    linkShareToClaim: vi.fn(),
    upsertLandOwnerFromClaim: vi.fn().mockResolvedValue({}),
    allocateClaimCode: vi.fn().mockResolvedValue('FORM1-2026-00013'),
    findAccountByPanOrUserId: vi.fn().mockResolvedValue(null),
  } as any

  const mockPlotRepo = {
    findById: vi.fn().mockResolvedValue({ area_acres: 5.0, plot_number: 'PLOT-101' }),
  } as any

  const validPayload = {
    panNumber: claimantPan,
    claimant_name: 'Ramesh Kumar',
    father_husband_name: 'Late Suresh Kumar',
    pincode: '713301',
    present_address: '123 Colliery Road',
    permanent_address: '123 Colliery Road',
    occupation: 'Cultivator',
    gender: 'MALE',
    religion: 'HINDU',
    caste_category: 'GENERAL',
    photo_doc_id: 'doc-photo-1',
    magistrate_affidavit_doc_id: 'doc-affidavit-1',
    passbook_doc_id: 'doc-passbook-1',
    title_deed_doc_id: 'doc-title-1',
    plot_entries: [
      {
        plot_no: 'PLOT-101',
        plot_schedule_id: '101',
        plot_id: '101',
        khatian_no: '101',
        own_share_acres: '1.2500',
      },
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    ;(db.account.findFirst as any).mockResolvedValue(null)
    ;(db.land_owner.upsert as any).mockResolvedValue({})
    ;(db.$queryRawUnsafe as any).mockResolvedValue([{ code: 'FORM1-2026-00013' }])
    ;(db.form_i_claim.count as any).mockResolvedValue(12)

    mockClaimRepo.findByCitizenAndPlot.mockResolvedValue(null)
    mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
      schedule_id: '101',
      plot_no: 'PLOT-101',
      proposal_id: 'prop-cba-1',
      acq_status: 'PROPOSED',
      acq_proposal: {
        proposal_id: 'prop-cba-1',
        proposal_no: 'PROP/CBA/2026/01',
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        del_ts: null,
      },
    })
    mockClaimRepo.isProposalShareRegisterLocked.mockResolvedValue(true)
    mockClaimRepo.create.mockImplementation(async (data: any) => ({
      ...data,
      id: 'claim-uuid-001',
      claim_code: data.claim_code || 'FORM1-2026-00013',
      form_v_eligible: false,
      submitted_at: new Date('2026-11-24T10:00:00Z'),
      transparency_window_ends_at: new Date('2026-12-15T10:00:00Z'),
    }))
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Gate 1: Plot Acquisition Status Gate
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Gate 1: Plot Acquisition Status Gate', () => {
    it('rejects claim submission if plot is CANCELLED', async () => {
      mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
        schedule_id: '101',
        plot_no: 'PLOT-101',
        proposal_id: 'prop-cba-1',
        acq_status: 'CANCELLED',
        acq_proposal: {
          proposal_id: 'prop-cba-1',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        },
      })

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.plot_cancelled_or_withdrawn')
      expect(result.error).toContain('CANCELLED')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })

    it('rejects claim submission if plot is WITHDRAWN', async () => {
      mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
        schedule_id: '101',
        plot_no: 'PLOT-101',
        proposal_id: 'prop-cba-1',
        acq_status: 'WITHDRAWN',
        acq_proposal: {
          proposal_id: 'prop-cba-1',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        },
      })

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.plot_cancelled_or_withdrawn')
      expect(result.error).toContain('WITHDRAWN')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })

    it('rejects claim submission if plot is DROPPED', async () => {
      mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
        schedule_id: '101',
        plot_no: 'PLOT-101',
        proposal_id: 'prop-cba-1',
        acq_status: 'DROPPED',
        acq_proposal: {
          proposal_id: 'prop-cba-1',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        },
      })

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.plot_cancelled_or_withdrawn')
      expect(result.error).toContain('DROPPED')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Gate 2: Proposal Notification Status Gate
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Gate 2: Proposal Statutory Notification Status Gate', () => {
    it('rejects claim submission if proposal is not yet notified (Drafting state)', async () => {
      mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
        schedule_id: '101',
        plot_no: 'PLOT-101',
        proposal_id: 'prop-cba-1',
        acq_status: 'PROPOSED',
        acq_proposal: {
          proposal_id: 'prop-cba-1',
          proposal_no: 'PROP/CBA/2026/01',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.DRAFTING,
        },
      })

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.proposal_not_statutorily_notified')
      expect(result.error).toContain(WORKFLOW_STATES.LAND_SCHEDULE_CBA.DRAFTING)
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })

    it('rejects claim submission if proposal is in AreaVetting stage', async () => {
      mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
        schedule_id: '101',
        plot_no: 'PLOT-101',
        proposal_id: 'prop-cba-1',
        acq_status: 'PROPOSED',
        acq_proposal: {
          proposal_id: 'prop-cba-1',
          proposal_no: 'PROP/CBA/2026/01',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.AREA_VETTING,
        },
      })

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.proposal_not_statutorily_notified')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Gate 3: Share Register Lock Gate
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Gate 3: Share Register Lock Gate', () => {
    it('rejects claim submission if share register is not locked for CBA proposal', async () => {
      mockClaimRepo.isProposalShareRegisterLocked.mockResolvedValue(false)

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('claims.share_register_not_locked')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Gate 4: Citizen Entitlement Verification
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Gate 4: Citizen Entitlement Verification', () => {
    it('rejects claim submission if no matching unclaimed share exists for claimant PAN (different PAN bound)', async () => {
      const differentPanHash = IdentityCryptoService.hashPAN('ZZZZZ9999Z')

      // Share register entry belongs to another citizen
      mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([
        {
          share_reg_id: 'SRG-CONFLICT',
          schedule_id: '101',
          khatian_id: 'KH-101',
          owner_id: 'owner-other-1',
          pan_hash: differentPanHash, // Conflicting PAN
          share_status: 'UNCLAIMED',
          khatian_share: {
            share_acres: 1.2500,
            khatian: { khatian_no: '101' },
            land_owner: { full_name: 'Other Citizen', pan_hash: differentPanHash },
          },
        },
      ])

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.no_register_match_choose_track')
      expect(result.error).toContain('UNREGISTERED_CLAIMANT')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })

    it('rejects claim submission if the share record is already CLAIMED', async () => {
      // Already claimed share
      mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([
        {
          share_reg_id: 'SRG-ALREADY-CLAIMED',
          schedule_id: '101',
          khatian_id: 'KH-101',
          owner_id: 'owner-ror-1',
          pan_hash: claimantPanHash,
          share_status: 'CLAIMED', // Not UNCLAIMED
          khatian_share: {
            share_acres: 1.2500,
            khatian: { khatian_no: '101' },
            land_owner: { full_name: 'Ramesh Kumar', pan_hash: claimantPanHash },
          },
        },
      ])

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.no_register_match_choose_track')
      expect(result.error).toContain('UNREGISTERED_CLAIMANT')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })

    it('rejects claim submission if no share register records exist for this plot', async () => {
      mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([])

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('claims.no_register_match_choose_track')
      expect(result.error).toContain('UNREGISTERED_CLAIMANT')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // Happy Path: Accepted when all statutory prerequisites are met
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Happy Path: Accepted when all statutory prerequisites are met', () => {
    it('successfully accepts claim, allocates deterministic claim code, and links share register', async () => {
      const validShare = {
        share_reg_id: 'SRG-101',
        schedule_id: '101',
        proposal_id: 'prop-cba-1',
        khatian_id: 'KH-101',
        owner_id: 'owner-ror-verified',
        pan_hash: claimantPanHash,
        share_status: 'UNCLAIMED',
        khatian_share: {
          share_acres: 1.2500,
          khatian: { khatian_no: '101' },
          land_owner: { full_name: 'Ramesh Kumar', pan_hash: claimantPanHash },
        },
      }

      mockClaimRepo.findShareRegisterWithKhatian.mockResolvedValue(validShare)
      mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([validShare])

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute({
        ...validPayload,
        share_reg_id: 'SRG-101',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value.claim_code).toBe('FORM1-2026-00013')
      expect(result.value.match_status).toBe('MATCH')
      expect(result.value.matched_share_id).toBe('SRG-101')

      // Verify atomic creation called with verified owner_id and share_reg_id
      expect(mockClaimRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          claim_code: 'FORM1-2026-00013',
          share_reg_id: 'SRG-101',
          owner_id: 'owner-ror-verified',
        })
      )

      // Verify share_register linkage
      expect(mockClaimRepo.linkShareToClaim).toHaveBeenCalledWith(
        'SRG-101',
        expect.objectContaining({
          claimId: 'claim-uuid-001',
          ownerId: 'owner-ror-verified',
        })
      )
    })
  })
})
