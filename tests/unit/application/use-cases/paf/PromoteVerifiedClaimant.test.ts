import { describe, it, expect, vi } from 'vitest'
import { PromoteVerifiedClaimantUseCase } from '@/application/use-cases/paf/PromoteVerifiedClaimantUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

const VALID_PROPOSAL_ID = '123e4567-e89b-42d3-a456-426614174000'
const VALID_PAN = 'ABCPD1234F'
const VALID_OWNER_ID = '223e4567-e89b-42d3-a456-426614174001'

describe('PromoteVerifiedClaimantUseCase', () => {
  it('fails if claim is not found', async () => {
    const mockClaimRepo = {
      findById: vi.fn().mockResolvedValue(null),
    } as unknown as IClaimRepository

    const mockPafRepo = {} as unknown as IPafFamilyRepository

    const useCase = new PromoteVerifiedClaimantUseCase(mockClaimRepo, mockPafRepo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      proposal_id: VALID_PROPOSAL_ID,
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('claim.not_found')
  })

  it('fails if claim state is not PaymentEligible', async () => {
    const mockClaimRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 'claim-1',
        state: 'TitleScrutiny',
        claimant_name: 'John Landowner',
      }),
    } as unknown as IClaimRepository

    const mockPafRepo = {} as unknown as IPafFamilyRepository

    const useCase = new PromoteVerifiedClaimantUseCase(mockClaimRepo, mockPafRepo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      proposal_id: VALID_PROPOSAL_ID,
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('claim.not_payment_eligible')
  })

  it('fails if duplicate PAN exists in same proposal', async () => {
    const mockClaimRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 'claim-1',
        state: 'PaymentEligible',
        claimant_name: 'John Landowner',
        pan: VALID_PAN,
        owner_id: VALID_OWNER_ID,
      }),
    } as unknown as IClaimRepository

    const mockPafRepo = {
      findDuplicatePan: vi.fn().mockResolvedValue({
        status: 'DUPLICATE_IN_PROPOS',
        existing_paf_id: 'PAF/TEST/0001',
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new PromoteVerifiedClaimantUseCase(mockClaimRepo, mockPafRepo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      proposal_id: VALID_PROPOSAL_ID,
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('paf.duplicate_pan_in_proposal:PAF/TEST/0001')
  })

  it('promotes verified claimant to PAF with AWAITING_CENSUS and FORM_I_VERIFIED', async () => {
    const mockClaimRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 'claim-1',
        state: 'PaymentEligible',
        claimant_name: 'John Landowner',
        pan: VALID_PAN,
        owner_id: VALID_OWNER_ID,
      }),
    } as unknown as IClaimRepository

    let createdProps: any = null
    const mockPafRepo = {
      findDuplicatePan: vi.fn().mockResolvedValue({ status: 'ok' }),
      allocatePafId: vi.fn().mockResolvedValue(Ok('PAF/TEST/0010')),
      create: vi.fn().mockImplementation((props) => {
        createdProps = props
        return Promise.resolve(Ok(props))
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new PromoteVerifiedClaimantUseCase(mockClaimRepo, mockPafRepo)

    const result = await useCase.execute({
      claim_id: 'claim-1',
      proposal_id: VALID_PROPOSAL_ID,
      proj_cd: 'TEST',
      actor_user_id: 'officer-99',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.paf_id).toBe('PAF/TEST/0010')

    expect(createdProps).not.toBeNull()
    expect(createdProps.paf_id).toBe('PAF/TEST/0010')
    expect(createdProps.source).toBe('FORM_I_VERIFIED')
    expect(createdProps.census_state).toBe('AWAITING_CENSUS')
    expect(createdProps.category).toBe('LANDOWNER')
    expect(createdProps.pan_verified).toBe(true)
    expect(createdProps.owner_id).toBe(VALID_OWNER_ID)
    expect(createdProps.family_head_name).toBe('John Landowner')
    expect(createdProps.pan_last4).toBe('234F')
  })
})
