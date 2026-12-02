import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'
import { ApproveClaimUseCase } from '@/application/use-cases/land-acquisition/claims/ApproveClaimUseCase'
import { ConvergenceService, CONVERGENCE_PILLARS } from '@/modules/disbursement/services/ConvergenceService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import {
  CLAIM_FALSE_CLAIM_DECLARATION_Q_NO,
  CLAIM_INACTIVE_STATES,
  CLAIM_MATCH_STATUS,
  CLAIM_OWNERSHIP_SOURCES,
  CLAIM_STATES,
  CLAIM_UNVERIFIED_OPEN_QUOTA,
} from '@/core/config/claims.config'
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
      count: vi.fn().mockResolvedValue(20),
      update: vi.fn(),
    },
    $queryRawUnsafe: vi.fn().mockResolvedValue([{ code: 'FORM1-2026-00021' }]),
  },
}))

import { db } from '@/lib/db'

describe('SubmitClaimUseCase — UNVERIFIED-Track Routing & BR-63 Guards', () => {
  const claimantPan = 'ABCDE1234F'
  const claimantPanHash = IdentityCryptoService.hashPAN(claimantPan)!
  const otherPanHash = IdentityCryptoService.hashPAN('ZZZZZ9999Z')!

  const mockClaimRepo = {
    create: vi.fn(),
    findByCitizenAndPlot: vi.fn(),
    findBlockingClaimForCitizenAndPlot: vi.fn(),
    findClaimById: vi.fn(),
    countOpenUnverifiedClaimsByPanAndProposal: vi.fn(),
    findShareRegisterWithKhatian: vi.fn(),
    findCandidateSharesForSchedule: vi.fn(),
    findPlotScheduleByNoOrId: vi.fn(),
    isProposalShareRegisterLocked: vi.fn(),
    linkShareToClaim: vi.fn(),
    upsertLandOwnerFromClaim: vi.fn().mockResolvedValue({}),
    allocateClaimCode: vi.fn().mockResolvedValue('FORM1-2026-00021'),
    findAccountByPanOrUserId: vi.fn().mockResolvedValue(null),
  } as any

  const mockPlotRepo = {
    findById: vi.fn().mockResolvedValue({ area_acres: 5.0, plot_number: 'PLOT-101' }),
  } as any

  const basePayload = {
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
    ;(db.share_register.findMany as any).mockResolvedValue([])
    ;(db.share_register.findFirst as any).mockResolvedValue(null)
    ;(db.$queryRawUnsafe as any).mockResolvedValue([{ code: 'FORM1-2026-00021' }])

    mockClaimRepo.findByCitizenAndPlot.mockResolvedValue(null)
    mockClaimRepo.findBlockingClaimForCitizenAndPlot.mockResolvedValue(null)
    mockClaimRepo.countOpenUnverifiedClaimsByPanAndProposal.mockResolvedValue(0)
    mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([])
    mockClaimRepo.isProposalShareRegisterLocked.mockResolvedValue(true)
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
    mockClaimRepo.create.mockImplementation(async (data: any) => ({
      ...data,
      id: data.id || 'claim-uuid-unv-1',
      claim_code: data.claim_code || 'FORM1-2026-00021',
      form_v_eligible: false,
      submitted_at: new Date('2026-12-01T10:00:00Z'),
      transparency_window_ends_at: new Date('2026-12-22T10:00:00Z'),
    }))
  })

  it('1. routes INHERITED claimant absent from locked share register at GazetteS9Published to UNVERIFIED without fabricating a share_register link', async () => {
    // Share register only contains another PAN (claimant PAN is absent)
    mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([
      {
        share_reg_id: 'SRG-OTHER-1',
        schedule_id: '101',
        khatian_id: 'KH-101',
        owner_id: 'owner-other',
        pan_hash: otherPanHash,
        share_status: 'UNCLAIMED',
        khatian_share: {
          share_acres: 2.0,
          khatian: { khatian_no: '101' },
          land_owner: { full_name: 'Other Landowner', pan_hash: otherPanHash },
        },
      },
    ])

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
    const result = await useCase.execute({
      ...basePayload,
      ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
      false_claim_declaration_accepted: true,
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.match_status).toBe(CLAIM_MATCH_STATUS.UNVERIFIED)
    expect(result.value.matched_share_id).toBeNull()

    const createPayload = mockClaimRepo.create.mock.calls[0][0]
    expect(createPayload.match_status).toBe(CLAIM_MATCH_STATUS.UNVERIFIED)
    expect(createPayload.share_reg_id).toBeNull()
    expect(createPayload.plots.every((p: any) => p.share_reg_id === null)).toBe(true)

    const q16 = createPayload.statutory_declarations.find(
      (d: any) => d.q_no === CLAIM_FALSE_CLAIM_DECLARATION_Q_NO
    )
    expect(q16).toBeDefined()
    expect(q16.answer_boolean).toBe(true)

    // Must never fabricate or mutate share_register rows
    expect(mockClaimRepo.linkShareToClaim).not.toHaveBeenCalled()
    expect(db.share_register.update).not.toHaveBeenCalled()
    expect(db.share_register.create).not.toHaveBeenCalled()
  })

  it('2. enforces CLAIM_UNVERIFIED_OPEN_QUOTA (rejects 4th open unverified claim when count === 3)', async () => {
    mockClaimRepo.countOpenUnverifiedClaimsByPanAndProposal.mockResolvedValue(
      CLAIM_UNVERIFIED_OPEN_QUOTA
    )

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
    const result = await useCase.execute({
      ...basePayload,
      ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
      false_claim_declaration_accepted: true,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('claims.unverified_claim_quota_exceeded')
    expect(mockClaimRepo.countOpenUnverifiedClaimsByPanAndProposal).toHaveBeenCalledWith({
      pan_hash: claimantPanHash,
      proposal_id: 'prop-cba-1',
      exclude_states: CLAIM_INACTIVE_STATES,
    })
    expect(mockClaimRepo.create).not.toHaveBeenCalled()
  })

  it('3. rejects non-unverified ownership_source when PAN is absent from share register', async () => {
    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)

    // Default / RECORDED_OWNER is not an unverified-track source
    const recordedResult = await useCase.execute({
      ...basePayload,
      ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
    })
    expect(recordedResult.isFailure).toBe(true)
    expect(recordedResult.error).toContain('claims.no_register_match_choose_track')
    expect(mockClaimRepo.create).not.toHaveBeenCalled()

    // Unlisted ownership source (e.g. legacy 'RECORDED_TENANT') is also rejected cleanly
    const legacyResult = await useCase.execute({
      ...basePayload,
      ownership_source: 'RECORDED_TENANT' as any,
    })
    expect(legacyResult.isFailure).toBe(true)
    expect(mockClaimRepo.create).not.toHaveBeenCalled()
  })

  it('4. allows re-file after rejection when findBlockingClaimForCitizenAndPlot returns null', async () => {
    // Legacy findByCitizenAndPlot would return the old rejected claim, while
    // findBlockingClaimForCitizenAndPlot filters CLAIM_INACTIVE_STATES and returns null.
    mockClaimRepo.findByCitizenAndPlot.mockResolvedValue({
      id: 'old-rejected-claim',
      claim_code: 'FORM1-2026-00009',
      state: CLAIM_STATES.REJECTED,
    })
    mockClaimRepo.findBlockingClaimForCitizenAndPlot.mockResolvedValue(null)
    mockClaimRepo.findClaimById.mockResolvedValue({
      id: 'old-rejected-claim',
      citizen_id_hash: claimantPanHash,
      state: CLAIM_STATES.REJECTED,
      form_i_claim_plot: [{ plot_schedule_id: '101', plot_no: 'PLOT-101' }],
    })

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
    const result = await useCase.execute({
      ...basePayload,
      ownership_source: CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT,
      false_claim_declaration_accepted: true,
      supersedes_claim_id: 'old-rejected-claim',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.match_status).toBe(CLAIM_MATCH_STATUS.UNVERIFIED)
    expect(mockClaimRepo.findBlockingClaimForCitizenAndPlot).toHaveBeenCalledWith(
      claimantPanHash,
      '101',
      CLAIM_INACTIVE_STATES
    )
    expect(mockClaimRepo.findByCitizenAndPlot).not.toHaveBeenCalled()
    expect(result.value.match_detail.supersedes_claim_id).toBe('old-rejected-claim')
  })

  it('5. routes registered citizen with MISMATCH khatian and POST_NOTIFICATION_TRANSFEREE + proof docs to UNVERIFIED', async () => {
    // Registered slice for claimant PAN has khatian '999', while citizen declares '101' -> ShareMatch MISMATCH
    mockClaimRepo.findCandidateSharesForSchedule.mockResolvedValue([
      {
        share_reg_id: 'SRG-PAN-MATCH',
        schedule_id: '101',
        proposal_id: 'prop-cba-1',
        khatian_id: 'KH-999',
        owner_id: 'owner-1',
        pan_hash: claimantPanHash,
        share_status: 'UNCLAIMED',
        khatian_share: {
          share_acres: 1.25,
          khatian: { khatian_no: '999' },
          land_owner: { full_name: 'Ramesh Kumar', pan_hash: claimantPanHash },
        },
      },
    ])

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
    const result = await useCase.execute({
      ...basePayload,
      ownership_source: CLAIM_OWNERSHIP_SOURCES.POST_NOTIFICATION_TRANSFEREE,
      false_claim_declaration_accepted: true,
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.match_status).toBe(CLAIM_MATCH_STATUS.UNVERIFIED)
    expect(result.value.matched_share_id).toBeNull()

    const createPayload = mockClaimRepo.create.mock.calls[0][0]
    expect(createPayload.share_reg_id).toBeNull()
    expect(
      createPayload.statutory_declarations.some(
        (d: any) => d.q_no === CLAIM_FALSE_CLAIM_DECLARATION_Q_NO
      )
    ).toBe(true)
    expect(mockClaimRepo.linkShareToClaim).not.toHaveBeenCalled()
  })

  it('6. aligns with M105/BR-63 lockout: submitted UNVERIFIED claim cannot be approved directly or clear Pillar 2 convergence', async () => {
    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
    const submitted = await useCase.execute({
      ...basePayload,
      ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
      false_claim_declaration_accepted: true,
    })
    expect(submitted.isSuccess).toBe(true)
    const createdClaim = mockClaimRepo.create.mock.calls[0][0]

    // Direct approval without AdjudicateUnverifiedClaimUseCase must fail
    mockClaimRepo.findClaimById.mockResolvedValue({
      ...createdClaim,
      form_i_claim_plot: [{ plot_schedule_id: '101', own_share_acres: '1.2500', share_reg_id: null }],
    })
    const approveUseCase = new ApproveClaimUseCase(
      { runInTransaction: vi.fn() } as any,
      undefined,
      mockClaimRepo
    )
    const approvalResult = await approveUseCase.execute({
      claim_id: createdClaim.id,
      approved_by: 'officer-1',
    })
    expect(approvalResult.isFailure).toBe(true)
    expect(String(approvalResult.error)).toContain('claims.adjudication_required')

    // ConvergenceService Pillar 2 lockout (mirrors M105 disbursement.check_convergence)
    const diagnosis = new ConvergenceService().evaluateCandidate({
      award_state: 'AwardPublished',
      claim_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      match_status: createdClaim.match_status,
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: ACQ_MODE_ID.CBA,
    })
    expect(diagnosis.is_converged).toBe(false)
    expect(diagnosis.details.claim_unverified).toBe(true)
    expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE)
  })
})
