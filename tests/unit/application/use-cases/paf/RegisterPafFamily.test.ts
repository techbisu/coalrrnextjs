import { describe, it, expect, vi } from 'vitest'
import { RegisterPafFamilyUseCase } from '@/application/use-cases/paf/RegisterPafFamilyUseCase'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

const VALID_PROPOSAL_ID = '123e4567-e89b-42d3-a456-426614174000'
const VALID_PAN = 'ABCPD1234F'

describe('RegisterPafFamilyUseCase', () => {
  it('fails if PAN is a duplicate in the same proposal', async () => {
    const mockRepo = {
      findDuplicatePan: vi.fn().mockResolvedValue({ status: 'DUPLICATE_IN_PROPOS', existing_paf_id: 'PAF/TEST/0001' }),
      allocatePafId: vi.fn(),
      create: vi.fn(),
    } as unknown as IPafFamilyRepository

    const useCase = new RegisterPafFamilyUseCase(mockRepo)

    const result = await useCase.execute({
      proposal_id: VALID_PROPOSAL_ID,
      proj_cd: 'TEST',
      actor_user_id: '1',
      client_ts: Date.now(),
      step1: {
        family_head_name: 'John Doe',
        pan: VALID_PAN,
        pan_verified: true,
        category: 'TENANT',
        is_bpl: false,
        is_female_headed: false,
        has_disabled_member: false,
      }
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('paf.duplicate_pan_in_proposal:PAF/TEST/0001')
  })

  it('allocates PAF ID and successfully registers if PAN is unique', async () => {
    const mockRepo = {
      findDuplicatePan: vi.fn().mockResolvedValue({ status: 'ok' }),
      allocatePafId: vi.fn().mockResolvedValue(Ok('PAF/TEST/0002')),
      create: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new RegisterPafFamilyUseCase(mockRepo)

    // Mock the workflow service
    vi.mock('@/modules/paf/services/PafWorkflowService', () => ({
      pafWorkflowService: {
        initPafWorkflow: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { instanceId: 'inst-1' } })
      }
    }))

    const result = await useCase.execute({
      proposal_id: VALID_PROPOSAL_ID,
      proj_cd: 'TEST',
      actor_user_id: '1',
      client_ts: Date.now(),
      step1: {
        family_head_name: 'John Doe',
        pan: VALID_PAN,
        pan_verified: true,
        category: 'TENANT',
        is_bpl: false,
        is_female_headed: false,
        has_disabled_member: false,
      }
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.paf_id).toBe('PAF/TEST/0002')
    expect(mockRepo.create).toHaveBeenCalled()
  })

  it('fails if category is OTHER and category_description is missing', async () => {
    const mockRepo = {} as unknown as IPafFamilyRepository
    const useCase = new RegisterPafFamilyUseCase(mockRepo)

    const result = await useCase.execute({
      proposal_id: VALID_PROPOSAL_ID,
      proj_cd: 'TEST',
      actor_user_id: '1',
      client_ts: Date.now(),
      step1: {
        family_head_name: 'John Doe',
        pan: VALID_PAN,
        category: 'OTHER',
        is_bpl: false,
        is_female_headed: false,
        // missing category_description
      }
    } as any)

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('validation.category_description_required')
  })

  it('routes to MergeCensusIntoPafUseCase when duplicate in proposal is FORM_I_VERIFIED in AWAITING_CENSUS', async () => {
    const existingPaf = {
      paf_id: 'PAF/TEST/0001',
      source: 'FORM_I_VERIFIED',
      census_state: 'AWAITING_CENSUS',
      socioeconomic: {},
      assets: [],
      members: [],
    }

    const mockRepo = {
      findDuplicatePan: vi.fn().mockResolvedValue({
        status: 'DUPLICATE_IN_PROPOS',
        existing_paf_id: 'PAF/TEST/0001',
      }),
      findById: vi.fn().mockResolvedValue(existingPaf),
      saveDraft: vi.fn().mockResolvedValue(Ok(undefined)),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new RegisterPafFamilyUseCase(mockRepo)

    const result = await useCase.execute({
      proposal_id: VALID_PROPOSAL_ID,
      proj_cd: 'TEST',
      actor_user_id: 'surveyor-1',
      client_ts: Date.now(),
      step1: {
        family_head_name: 'John Doe',
        pan: VALID_PAN,
        pan_verified: true,
        category: 'LANDOWNER',
        is_bpl: false,
        is_female_headed: false,
        has_disabled_member: false,
      },
      step4: {
        income_source: 'Agriculture',
        monthly_income_band: '10000_25000',
        dependency_years: 0,
        land_elsewhere: false,
        house_type: 'OWNED_PACCA',
        socioeconomic: { note: 'Merged from register flow' },
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.paf_id).toBe('PAF/TEST/0001')
    expect(mockRepo.updateCensusState).toHaveBeenCalledWith('PAF/TEST/0001', 'VERIFICATION', 'surveyor-1')
  })
})
