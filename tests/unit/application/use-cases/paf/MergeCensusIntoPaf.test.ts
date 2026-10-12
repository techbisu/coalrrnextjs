import { describe, it, expect, vi } from 'vitest'
import { MergeCensusIntoPafUseCase } from '@/application/use-cases/paf/MergeCensusIntoPafUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

const VALID_PAF_ID = 'PAF/TEST/0005'
const VALID_OWNER_ID = '333e4567-e89b-42d3-a456-426614174002'
const MEMBER_OWNER_ID = '444e4567-e89b-42d3-a456-426614174003'
const MEMBER_PAN = 'XYZPD9876E'

describe('MergeCensusIntoPafUseCase', () => {
  it('fails if PAF record is not found', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue(null),
    } as unknown as IPafFamilyRepository

    const useCase = new MergeCensusIntoPafUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: 'PAF/NONEXISTENT/0001',
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.not_found')
  })

  it('fails if PAF is not in AWAITING_CENSUS state', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue({
        paf_id: VALID_PAF_ID,
        census_state: 'INTAKE',
        source: 'FIELD_APP',
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new MergeCensusIntoPafUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: 'user-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.invalid_state_for_merge')
  })

  it('merges members, assets, socio-economic, auto-links member owner_id, and transitions to VERIFICATION', async () => {
    const existingPaf = {
      paf_id: VALID_PAF_ID,
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      proj_cd: 'TEST',
      family_head_name: 'Original Claimant',
      pan_hash: 'mock_pan_hash_123',
      pan_last4: '1234',
      pan_verified: true,
      owner_id: VALID_OWNER_ID,
      category: 'LANDOWNER',
      census_state: 'AWAITING_CENSUS',
      source: 'FORM_I_VERIFIED',
      socioeconomic: { initial_field: 'initial_value' },
      assets: [],
      members: [],
    }

    let savedMembers: any[] = []
    let savedAssets: any[] = []
    let draftPatch: any = null
    let updatedState: string | null = null

    const mockRepo = {
      findById: vi.fn().mockResolvedValue(existingPaf),
      findLandOwnerByPanHash: vi.fn().mockImplementation((panHash: string) => {
        // Return owner_id when matching member's pan
        return Promise.resolve({ owner_id: MEMBER_OWNER_ID })
      }),
      saveMembers: vi.fn().mockImplementation((pafId, members) => {
        savedMembers = members
        return Promise.resolve(Ok(undefined))
      }),
      saveAssets: vi.fn().mockImplementation((pafId, assets) => {
        savedAssets = assets
        return Promise.resolve(Ok(undefined))
      }),
      saveDraft: vi.fn().mockImplementation((pafId, patch) => {
        draftPatch = patch
        return Promise.resolve(Ok(undefined))
      }),
      updateCensusState: vi.fn().mockImplementation((pafId, state) => {
        updatedState = state
        return Promise.resolve(Ok(undefined))
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new MergeCensusIntoPafUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: 'surveyor-12',
      step2: {
        members: [
          {
            member_name: 'Jane Doe',
            relation: 'SPOUSE',
            age: 38,
            gender: 'F',
            is_dependent: true,
            pan: MEMBER_PAN,
          },
        ],
      },
      step3: {
        assets: [
          {
            asset_class: 'STRUCTURE',
            asset_type: 'RESIDENTIAL',
            quantity: 1,
            unit: 'SQFT',
            description: 'Main house',
          } as any,
        ],
      },
      step4: {
        income_source: 'Agriculture',
        dependency_years: 0,
        land_elsewhere: false,
        monthly_income_band: '10000_25000',
        house_type: 'OWNED_PACCA',
        socioeconomic: { surveyed_by: 'surveyor-12' },
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.paf_id).toBe(VALID_PAF_ID)

    // Verify member auto-link with land_owner
    expect(savedMembers.length).toBe(1)
    expect(savedMembers[0].member_name).toBe('Jane Doe')
    expect(savedMembers[0].owner_id).toBe(MEMBER_OWNER_ID)

    // Verify assets saved
    expect(savedAssets.length).toBe(1)
    expect(savedAssets[0].asset_class).toBe('STRUCTURE')

    // Verify socio-economic merged
    expect(draftPatch).not.toBeNull()
    expect(draftPatch.socioeconomic.initial_field).toBe('initial_value')
    expect(draftPatch.socioeconomic.surveyed_by).toBe('surveyor-12')
    expect(draftPatch.socioeconomic.house_type).toBe('OWNED_PACCA')

    // Verify transition to VERIFICATION
    expect(updatedState).toBe('VERIFICATION')
  })

  it('strictly preserves identity fields (pan_hash, pan_last4, owner_id, category, source) on merge', async () => {
    const existingPaf = {
      paf_id: VALID_PAF_ID,
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      proj_cd: 'TEST',
      family_head_name: 'Original Claimant',
      pan_hash: 'immutable_pan_hash_999',
      pan_last4: '9999',
      pan_verified: true,
      owner_id: VALID_OWNER_ID,
      category: 'LANDOWNER',
      census_state: 'AWAITING_CENSUS',
      source: 'FORM_I_VERIFIED',
      socioeconomic: {},
      assets: [],
      members: [],
    }

    let capturedPatch: any = null

    const mockRepo = {
      findById: vi.fn().mockResolvedValue(existingPaf),
      findLandOwnerByPanHash: vi.fn().mockResolvedValue(null),
      saveMembers: vi.fn().mockResolvedValue(Ok(undefined)),
      saveAssets: vi.fn().mockResolvedValue(Ok(undefined)),
      saveDraft: vi.fn().mockImplementation((pafId, patch) => {
        capturedPatch = patch
        return Promise.resolve(Ok(undefined))
      }),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new MergeCensusIntoPafUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: 'surveyor-99',
      step4: {
        income_source: 'Agriculture',
        dependency_years: 5,
        land_elsewhere: true,
        monthly_income_band: '25000_50000',
        house_type: 'OWNED_PACCA',
        socioeconomic: { survey_notes: 'Verified on ground' },
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(capturedPatch).not.toBeNull()

    // Identity fields MUST NOT be present in draft patch to avoid overwriting immutable Form-I identity
    expect(capturedPatch.pan_hash).toBeUndefined()
    expect(capturedPatch.pan_last4).toBeUndefined()
    expect(capturedPatch.owner_id).toBeUndefined()
    expect(capturedPatch.category).toBeUndefined()
    expect(capturedPatch.source).toBeUndefined()
    expect(capturedPatch.family_head_name).toBeUndefined()
  })

  it('preserves freeze_status and justification flags for existing assets', async () => {
    const existingAsset = {
      asset_id: 'asset-struct-1',
      paf_id: VALID_PAF_ID,
      asset_class: 'STRUCTURE',
      asset_type: 'RESIDENTIAL',
      quantity: 1,
      unit: 'SQFT',
      freeze_status: 'FLAGGED',
      justification: 'Approved boundary deviation by Competent Authority',
      asset_state: 'ACTIVE',
      entry_ts: BigInt(1000),
      entry_by: 'officer-1',
    }

    const existingPaf = {
      paf_id: VALID_PAF_ID,
      proposal_id: '123e4567-e89b-42d3-a456-426614174000',
      proj_cd: 'TEST',
      family_head_name: 'Original Claimant',
      pan_hash: 'mock_pan_hash_123',
      pan_last4: '1234',
      pan_verified: true,
      owner_id: VALID_OWNER_ID,
      category: 'LANDOWNER',
      census_state: 'AWAITING_CENSUS',
      source: 'FORM_I_VERIFIED',
      socioeconomic: {},
      assets: [existingAsset],
      members: [],
    }

    let savedAssets: any[] = []

    const mockRepo = {
      findById: vi.fn().mockResolvedValue(existingPaf),
      saveMembers: vi.fn().mockResolvedValue(Ok(undefined)),
      saveAssets: vi.fn().mockImplementation((pafId, assets) => {
        savedAssets = assets
        return Promise.resolve(Ok(undefined))
      }),
      saveDraft: vi.fn().mockResolvedValue(Ok(undefined)),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new MergeCensusIntoPafUseCase(mockRepo)

    // Merge incoming asset with matching asset_id but without freeze_status or justification
    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      actor_user_id: 'surveyor-12',
      step3: {
        assets: [
          {
            asset_id: 'asset-struct-1',
            asset_class: 'STRUCTURE',
            asset_type: 'RESIDENTIAL',
            quantity: 1200,
            unit: 'SQFT',
            description: 'Updated plinth measurement',
          } as any,
        ],
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(savedAssets.length).toBe(1)
    expect(savedAssets[0].asset_id).toBe('asset-struct-1')
    // Flag & justification preserved from existing asset
    expect(savedAssets[0].freeze_status).toBe('FLAGGED')
    expect(savedAssets[0].justification).toBe('Approved boundary deviation by Competent Authority')
  })
})
