import { describe, it, expect, vi } from 'vitest'
import { IntakePAFUseCase } from '@/application/use-cases/paf/IntakePAFUseCase'
import { PAF_CENSUS_SCHEMA } from '@/shared/schemas/paf-census.schema'

describe('IntakePAFUseCase & PAF_CENSUS_SCHEMA', () => {
  const validPayload = {
    proposal_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
    proj_cd: 'PROJ-01',
    step1: {
      family_head_name: 'Ramesh Kumar',
      gender: 'M' as const,
      date_of_birth: '1980-01-01',
      category: 'GEN' as const,
      pan: 'ABCPD1234E',
      pan_verified: true,
      is_bpl: false,
      has_disabled_member: false,
    },
    step2: { members: [] },
    step3: { structures: [], trees: [], wells: [], improvements: [] },
    step4: {
      displacement_status: 'AFFECTED' as const,
      is_vulnerable_family: false,
      vulnerability_reasons: [],
      homestead_lost: false,
      agricultural_land_lost: false,
      commercial_residence_use: 'RESIDENTIAL' as const,
    },
    step5: {
      consent_declaration: true,
    },
    census_state: 'SUBMITTED' as const,
  }

  it('PAF_CENSUS_SCHEMA is exported and validates valid intake payload', () => {
    const result = PAF_CENSUS_SCHEMA.safeParse(validPayload)
    expect(result.success).toBe(true)
  })

  it('rejects invalid payload without required fields', async () => {
    const mockRegister = {
      execute: vi.fn(),
    } as any
    const useCase = new IntakePAFUseCase(mockRegister)

    const invalidPayload: any = {
      proposal_id: 'not-a-uuid',
      proj_cd: '',
    }

    const result = await useCase.execute(invalidPayload)
    expect(result.isFailure).toBe(true)
    expect(mockRegister.execute).not.toHaveBeenCalled()
  })

  it('delegates valid payload to registerCensusUseCase', async () => {
    const mockRegister = {
      execute: vi.fn().mockResolvedValue({
        isSuccess: true,
        value: {
          paf_id: 'PAF-123',
          family_head_name: 'Ramesh Kumar',
          census_state: 'SUBMITTED',
          members_count: 0,
          assets_count: 0,
        },
      }),
    } as any

    const useCase = new IntakePAFUseCase(mockRegister)

    const requestPayload = {
      ...validPayload,
      actor_user_id: 'user-1',
    }

    const result = await useCase.execute(requestPayload)
    expect(result.isSuccess).toBe(true)
    expect(mockRegister.execute).toHaveBeenCalledWith(requestPayload)
  })
})
