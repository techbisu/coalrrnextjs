import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CLAIM_STATES } from '@/core/config/claims.config'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn(async () => undefined) },
}))

import { RejectClaimUseCase } from '@/application/use-cases/land-acquisition/claims/RejectClaimUseCase'
import { AdjudicateUnverifiedClaimUseCase } from '@/application/use-cases/land-acquisition/claims/AdjudicateUnverifiedClaimUseCase'

function makeClaim(overrides: Record<string, any> = {}) {
  return {
    id: 'claim-1',
    claim_code: 'FORM1-2026-00001',
    state: CLAIM_STATES.UNIT_SUBMITTED,
    match_status: 'UNVERIFIED',
    citizen_id_hash: 'pan-hash-abc',
    owner_id: null,
    proposal_id: 'prop-1',
    match_detail: { track: 'UNREGISTERED' },
    form_i_claim_plot: [
      { id: 'plot-row-1', plot_schedule_id: '101', own_share_acres: '1.0000' },
    ],
    ...overrides,
  }
}

function makeRepo(claim: any) {
  return {
    findById: vi.fn(async () => claim),
    findClaimById: vi.fn(async () => claim),
    update: vi.fn(async (_id: string, data: any) => data),
    linkShareToClaim: vi.fn(async () => undefined),
    findShareRegisterWithKhatian: vi.fn(async () => null),
    countPayrollLinesForClaim: vi.fn(async () => 0),
    releaseClaimedShareSlice: vi.fn(async () => true),
  } as any
}

describe('RejectClaimUseCase', () => {
  beforeEach(() => vi.clearAllMocks())

  it('records an audited rejection, flips match_status to REJECTED and releases the slice', async () => {
    const claim = makeClaim()
    const repo = makeRepo(claim)
    const useCase = new RejectClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: claim.id,
      reason_code: 'TITLE_DEFECT',
      remarks: 'Sale deed does not establish title.',
      actor_user_id: 'officer-1',
    })

    expect(result.isSuccess).toBe(true)
    const updateArg = repo.update.mock.calls[0][1]
    expect(updateArg.state).toBe(CLAIM_STATES.REJECTED)
    expect(updateArg.match_status).toBe('REJECTED')
    expect(updateArg.match_detail.rejection.reason_code).toBe('TITLE_DEFECT')
    expect(updateArg.match_detail.track).toBe('UNREGISTERED')
    expect(repo.releaseClaimedShareSlice).toHaveBeenCalledWith(claim.id)
  })

  it('rejects an unknown reason code without touching the claim', async () => {
    const repo = makeRepo(makeClaim())
    const useCase = new RejectClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      reason_code: 'NOT_A_REASON',
      remarks: 'x',
      actor_user_id: 'officer-1',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('claims.invalid_rejection_reason')
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('blocks rejection once the claim is PaymentEligible', async () => {
    const repo = makeRepo(makeClaim({ state: CLAIM_STATES.PAYMENT_ELIGIBLE }))
    const useCase = new RejectClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      reason_code: 'TITLE_DEFECT',
      remarks: 'late defect',
      actor_user_id: 'officer-1',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('claims.rejection_blocked_after_payment_eligibility')
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('blocks rejection when a payroll line already exists', async () => {
    const repo = makeRepo(makeClaim())
    repo.countPayrollLinesForClaim.mockResolvedValue(1)
    const useCase = new RejectClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      reason_code: 'DUPLICATE_CLAIM',
      remarks: 'duplicate',
      actor_user_id: 'officer-1',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('claims.rejection_blocked_after_payment_eligibility')
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('returns window_closed and freezes_cleared false when no Form-III artefacts exist', async () => {
    const claim = makeClaim()
    const repo = makeRepo(claim)
    // ensure the repo does NOT expose closeFinalisedClaimNoticeAndFreezes — that path is tested in integration.
    const useCase = new RejectClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: claim.id,
      reason_code: 'TITLE_DEFECT',
      remarks: 'no Form-III published yet',
      actor_user_id: 'officer-1',
    })

    expect(result.isSuccess).toBe(true)
    if (result.isSuccess) {
      expect(result.value!.window_closed).toBe(false)
      expect(result.value!.freezes_cleared).toBe(false)
    }
  })
})

describe('AdjudicateUnverifiedClaimUseCase', () => {
  beforeEach(() => vi.clearAllMocks())

  it('refuses when no register slice is supplied (amendment required)', async () => {
    const repo = makeRepo(makeClaim())
    const useCase = new AdjudicateUnverifiedClaimUseCase(repo)

    const result = await useCase.execute({ claim_id: 'claim-1', actor_user_id: 'officer-1' })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('claims.share_register_amendment_required')
    expect(repo.linkShareToClaim).not.toHaveBeenCalled()
    expect(repo.update).not.toHaveBeenCalled()
  })

  it('refuses a slice that is not UNCLAIMED', async () => {
    const repo = makeRepo(makeClaim())
    repo.findShareRegisterWithKhatian.mockResolvedValue({
      share_reg_id: 'SRG-1',
      schedule_id: 101,
      share_status: 'CLAIMED',
      khatian_share: { share_acres: '1.0000' },
    })
    const useCase = new AdjudicateUnverifiedClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      share_reg_id: 'SRG-1',
      actor_user_id: 'officer-1',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('claims.share_register_slice_not_available')
    expect(repo.linkShareToClaim).not.toHaveBeenCalled()
  })

  it('links the slice, flips match_status to MATCH and delegates title clearance', async () => {
    const repo = makeRepo(makeClaim())
    repo.findShareRegisterWithKhatian.mockResolvedValue({
      share_reg_id: 'SRG-1',
      schedule_id: 101,
      share_status: 'UNCLAIMED',
      pan_hash: 'pan-hash-abc',
      owner_id: 'owner-9',
      khatian_share: { share_acres: '1.5000' },
    })
    const approve = { execute: vi.fn(async () => ({ isSuccess: true, isFailure: false, value: {} })) } as any
    const useCase = new AdjudicateUnverifiedClaimUseCase(repo, approve)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      share_reg_id: 'SRG-1',
      remarks: 'verified against ROR',
      actor_user_id: 'officer-1',
    })

    expect(result.isSuccess).toBe(true)
    // Writes happen inside ApproveClaimUseCase's transaction, never half-committed here.
    expect(repo.linkShareToClaim).not.toHaveBeenCalled()
    expect(repo.update).not.toHaveBeenCalled()
    expect(approve.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        claim_id: 'claim-1',
        approved_by: 'officer-1',
        adjudication: expect.objectContaining({ share_reg_id: 'SRG-1' }),
      })
    )
    expect(approve.execute.mock.calls[0][0].adjudication.provenance.share_reg_id).toBe('SRG-1')
  })

  it('refuses when the declared share exceeds the slice acreage', async () => {
    const repo = makeRepo(makeClaim())
    repo.findShareRegisterWithKhatian.mockResolvedValue({
      share_reg_id: 'SRG-1',
      schedule_id: 101,
      share_status: 'UNCLAIMED',
      pan_hash: 'pan-hash-abc',
      khatian_share: { share_acres: '0.5000' },
    })
    const useCase = new AdjudicateUnverifiedClaimUseCase(repo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      share_reg_id: 'SRG-1',
      actor_user_id: 'officer-1',
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('claims.adjudication_area_exceeds_slice')
  })

  it('performs no partial writes when title clearance fails (atomic adjudication)', async () => {
    const repo = makeRepo(makeClaim())
    repo.findShareRegisterWithKhatian.mockResolvedValue({
      share_reg_id: 'SRG-1',
      schedule_id: 101,
      share_status: 'UNCLAIMED',
      pan_hash: 'pan-hash-abc',
      khatian_share: { share_acres: '1.5000' },
    })
    const approve = {
      execute: vi.fn(async () => ({
        isSuccess: false,
        isFailure: true,
        error: 'ERR_IDENTITY_CONFLICT',
      })),
    } as any
    const useCase = new AdjudicateUnverifiedClaimUseCase(repo, approve)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      share_reg_id: 'SRG-1',
      actor_user_id: 'officer-1',
    })

    expect(result.isFailure).toBe(true)
    expect(repo.linkShareToClaim).not.toHaveBeenCalled()
    expect(repo.update).not.toHaveBeenCalled()
  })
})
