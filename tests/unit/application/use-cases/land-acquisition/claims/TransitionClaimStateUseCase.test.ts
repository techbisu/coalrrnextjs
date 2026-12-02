import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TransitionClaimStateUseCase } from '@/application/use-cases/land-acquisition/claims/TransitionClaimStateUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { EventBus } from '@/core/notifications/EventBus'
import { CLAIM_STATES } from '@/core/config/claims.config'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('TransitionClaimStateUseCase', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fails if claim_id is missing', async () => {
    const mockClaimRepo = {} as unknown as IClaimRepository
    const useCase = new TransitionClaimStateUseCase(mockClaimRepo)

    const result = await useCase.execute({
      claim_id: '',
      new_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('validation.claim_id_required')
  })

  it('fails if new_state is missing', async () => {
    const mockClaimRepo = {} as unknown as IClaimRepository
    const useCase = new TransitionClaimStateUseCase(mockClaimRepo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      new_state: '',
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('validation.new_state_required')
  })

  it('fails if claim is not found', async () => {
    const mockClaimRepo = {
      findById: vi.fn().mockResolvedValue(null),
    } as unknown as IClaimRepository
    const useCase = new TransitionClaimStateUseCase(mockClaimRepo)

    const result = await useCase.execute({
      claim_id: 'nonexistent-claim',
      new_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('claim.not_found')
  })

  it('transitions claim to PAYMENT_ELIGIBLE, triggers PromoteVerifiedClaimantUseCase, and fires EventBus', async () => {
    const claim = {
      id: 'claim-100',
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      proj_cd: 'TEST',
      claimant_name: 'John Landowner',
      pan: 'ABCDE1234F',
      pan_hash: 'hash-abc',
      pan_last4: '1234',
      owner_id: 'owner-uuid-1',
      state: CLAIM_STATES.TITLE_SCRUTINY,
    }

    const mockClaimRepo = {
      findById: vi.fn().mockResolvedValue(claim),
      update: vi.fn().mockResolvedValue({ ...claim, state: CLAIM_STATES.PAYMENT_ELIGIBLE }),
    } as unknown as IClaimRepository

    const mockPromoteUseCase = {
      execute: vi.fn().mockResolvedValue(Ok({ paf_id: 'PAF/TEST/0010' })),
    } as any

    const useCase = new TransitionClaimStateUseCase(mockClaimRepo, mockPromoteUseCase)

    const result = await useCase.execute({
      claim_id: 'claim-100',
      new_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      actor_user_id: 'officer-77',
      remarks: 'All documents verified and approved',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.previous_state).toBe(CLAIM_STATES.TITLE_SCRUTINY)
    expect(result.value?.new_state).toBe(CLAIM_STATES.PAYMENT_ELIGIBLE)
    expect(result.value?.promoted_paf_id).toBe('PAF/TEST/0010')

    expect(mockClaimRepo.update).toHaveBeenCalledWith('claim-100', expect.objectContaining({
      state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      updt_by: 'officer-77',
    }))

    expect(mockPromoteUseCase.execute).toHaveBeenCalledWith({
      claim_id: 'claim-100',
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      proj_cd: 'TEST',
      actor_user_id: 'officer-77',
      idempotent: true,
    })

    expect(EventBus.publish).toHaveBeenCalledWith(expect.objectContaining({
      event_name: 'CLAIM_PAYMENT_ELIGIBLE',
      module: 'land-acquisition',
      entity_id: 'claim-100',
    }))
  })
})
