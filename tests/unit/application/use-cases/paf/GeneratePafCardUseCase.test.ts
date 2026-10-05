import { nowEpoch } from '@/shared/utils/epoch';
import { describe, it, expect, vi } from 'vitest'
import { GeneratePafCardUseCase } from '@/application/use-cases/paf/GeneratePafCardUseCase'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository, PafCardRow } from '@/modules/paf/interfaces/IPafFamilyRepository'

const VALID_PAF_ID = 'PAF/TEST/0001'
const PROPOSAL_ID = '123e4567-e89b-42d3-a456-426614174000'
const ACTOR_USER_ID = 'officer-42'

describe('GeneratePafCardUseCase', () => {
  it('fails if paf_id is missing', async () => {
    const mockRepo = {} as unknown as IPafFamilyRepository
    const useCase = new GeneratePafCardUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: '',
      version: 'IDENTITY',
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('validation.paf_id_required')
  })

  it('fails if family is not found', async () => {
    const mockRepo = {
      findById: vi.fn().mockResolvedValue(null),
    } as unknown as IPafFamilyRepository
    const useCase = new GeneratePafCardUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: 'PAF/NONEXISTENT/9999',
      version: 'IDENTITY',
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('paf.not_found')
  })

  it('generates IDENTITY card with masked PAN, project code, and signature hash (no members/assets needed)', async () => {
    const familyDetail = {
      paf_id: VALID_PAF_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: 'TEST',
      family_head_name: 'Rajesh Kumar',
      pan_last4: '4321',
      pan_verified: true,
      category: 'LANDOWNER',
      census_state: 'AWAITING_CENSUS',
      assets: [],
      members: [],
    }

    let createdDto: any = null
    const mockRepo = {
      findById: vi.fn().mockResolvedValue(familyDetail),
      getActiveCard: vi.fn().mockResolvedValue(null),
      getActiveCardByPafId: vi.fn().mockResolvedValue(null),
      createCard: vi.fn().mockImplementation((dto) => {
        createdDto = dto
        return Promise.resolve(Ok(dto))
      }),
      supersedeCard: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new GeneratePafCardUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      version: 'IDENTITY',
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isSuccess).toBe(true)
    const card = result.value!

    expect(card.version).toBe('IDENTITY')
    expect(card.card_status).toBe('ACTIVE')
    expect(card.card_type).toBe('ORIGINAL')
    expect(card.card_no).toMatch(/^PAF-CARD-TEST-/)

    expect(createdDto).not.toBeNull()
    expect(createdDto.card_data.version).toBe('IDENTITY')
    expect(createdDto.card_data.family_head_name).toBe('Rajesh Kumar')
    expect(createdDto.card_data.pan_masked).toBe('••••4321')
    expect(createdDto.card_data.proj_cd).toBe('TEST')
    expect(createdDto.card_data.digital_signature_hash).toBeDefined()

    // QR Code data check
    expect(card.qr_code_data).not.toBeNull()
    const parsedQr = JSON.parse(card.qr_code_data!)
    expect(parsedQr.paf_id).toBe(VALID_PAF_ID)
    expect(parsedQr.head).toBe('Rajesh Kumar')
    expect(parsedQr.pan_last4).toBe('4321')
    expect(parsedQr.version).toBe('IDENTITY')
    expect(parsedQr.sig).toBeDefined()
  })

  it('generates FULL card with member roster summary and asset summary breakdown', async () => {
    const familyDetail = {
      paf_id: VALID_PAF_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: 'TEST',
      family_head_name: 'Rajesh Kumar',
      pan_last4: '4321',
      pan_verified: true,
      category: 'LANDOWNER',
      census_state: 'VERIFICATION',
      members: [
        {
          member_id: 'm-1',
          member_name: 'Sunita Kumar',
          relation: 'SPOUSE',
          age: 40,
          gender: 'F',
          pan_last4: '8888',
          is_dependent: true,
        },
        {
          member_id: 'm-2',
          member_name: 'Amit Kumar',
          relation: 'SON',
          age: 18,
          gender: 'M',
          pan_last4: null,
          is_dependent: true,
        },
      ],
      assets: [
        { asset_id: 'a-1', asset_class: 'STRUCTURE', asset_type: 'RESIDENTIAL', quantity: 1 },
        { asset_id: 'a-2', asset_class: 'TREE', asset_type: 'FRUIT', quantity: 10 },
        { asset_id: 'a-3', asset_class: 'TREE', asset_type: 'TIMBER', quantity: 5 },
      ],
    }

    let createdDto: any = null
    const mockRepo = {
      findById: vi.fn().mockResolvedValue(familyDetail),
      getActiveCard: vi.fn().mockResolvedValue(null),
      createCard: vi.fn().mockImplementation((dto) => {
        createdDto = dto
        return Promise.resolve(Ok(dto))
      }),
      supersedeCard: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    const useCase = new GeneratePafCardUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      version: 'FULL',
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isSuccess).toBe(true)
    const card = result.value!
    expect(card.version).toBe('FULL')

    const data = createdDto.card_data
    expect(data.verified_family_members_count).toBe(2)
    expect(data.member_roster_summary.length).toBe(2)
    expect(data.member_roster_summary[0].member_name).toBe('Sunita Kumar')
    expect(data.member_roster_summary[0].pan_masked).toBe('••••8888')

    expect(data.asset_summaries.total_assets).toBe(3)
    expect(data.asset_summaries.by_class.STRUCTURE).toBe(1)
    expect(data.asset_summaries.by_class.TREE).toBe(2)
  })

  it('supersedes previous active card and sets new card as REPLACEMENT', async () => {
    const previousCard: PafCardRow = {
      card_id: 'old-card-uuid-1',
      paf_id: VALID_PAF_ID,
      card_no: 'PAF-CARD-TEST-0001-I-ORIG',
      card_type: 'ORIGINAL',
      card_status: 'ACTIVE',
      issued_ts: nowEpoch() - BigInt(100000),
      issued_by: 'officer-1',
      card_data: { version: 'IDENTITY' },
      qr_code_data: null,
      superseded_by: null,
      entry_by: 'officer-1',
      entry_ts: nowEpoch() - BigInt(100000),
    }

    const familyDetail = {
      paf_id: VALID_PAF_ID,
      proposal_id: PROPOSAL_ID,
      proj_cd: 'TEST',
      family_head_name: 'Rajesh Kumar',
      pan_last4: '4321',
      pan_verified: true,
      category: 'LANDOWNER',
      census_state: 'LOCKED',
      assets: [],
      members: [],
    }

    let supersededArgs: { oldId: string; newId: string; updtBy: string } | null = null

    const mockRepo = {
      findById: vi.fn().mockResolvedValue(familyDetail),
      getActiveCard: vi.fn().mockResolvedValue(previousCard),
      createCard: vi.fn().mockImplementation((dto) => Promise.resolve(Ok(dto))),
      supersedeCard: vi.fn().mockImplementation((oldId, newId, updtBy) => {
        supersededArgs = { oldId, newId, updtBy }
        return Promise.resolve(Ok(undefined))
      }),
    } as unknown as IPafFamilyRepository

    const useCase = new GeneratePafCardUseCase(mockRepo)

    const result = await useCase.execute({
      paf_id: VALID_PAF_ID,
      version: 'FULL',
      actor_user_id: ACTOR_USER_ID,
    })

    expect(result.isSuccess).toBe(true)
    const newCard = result.value!

    expect(newCard.card_type).toBe('REPLACEMENT')
    expect(supersededArgs).not.toBeNull()
    expect(supersededArgs!.oldId).toBe('old-card-uuid-1')
    expect(supersededArgs!.newId).toBe(newCard.card_id)
    expect(supersededArgs!.updtBy).toBe(ACTOR_USER_ID)
  })
})
