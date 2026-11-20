import { describe, it, expect, vi, beforeEach } from 'vitest'
import { RegisterPafCensusUseCase } from '@/application/use-cases/paf/RegisterPafCensusUseCase'
import { validateVerhoeff } from '@/shared/utils/Verhoeff'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('RegisterPafCensusUseCase (Wave 2 - M6 5-Step Stepper)', () => {
  let mockPrisma: any
  let useCase: RegisterPafCensusUseCase

  const sampleValidRequest: any = {
    proposal_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
    proj_cd: '4101',
    actor_user_id: 'usr-surveyor-01',
    census_state: 'SUBMITTED',
    step1: {
      family_head_name: 'Rameshwar Kumar Mahato',
      father_spouse_name: 'Late Birendra Mahato',
      gender: 'M',
      date_of_birth: '1978-05-12',
      category: 'OBC',
      is_bpl: true,
      has_disabled_member: false,
      contact_number: '9876543210',
      pan: 'ABCPD1234E',
      aadhaar_ref: '234567890123',
      bank_name: 'State Bank of India',
      bank_account: '30987654321',
      ifsc_code: 'SBIN0001234',
    },
    step2: {
      members: [
        {
          member_name: 'Sunita Devi',
          relation: 'SPOUSE',
          gender: 'F',
          age: 42,
          marital_status: 'MARRIED',
          is_dependent: true,
        },
        {
          member_name: 'Amit Kumar Mahato',
          relation: 'SON',
          gender: 'M',
          age: 20,
          marital_status: 'UNMARRIED',
          pan: 'BCDPF2345F',
          is_dependent: true,
          employment_eligible: true,
        },
      ],
    },
    step3: {
      structures: [
        {
          structure_type: 'Residential House',
          plinth_area_sqm: 120.5,
          construction_type: 'PUCCA',
          storeys: 1,
          remarks: 'Brick masonry with RCC roof',
        },
      ],
      trees: [
        {
          species: 'Mango (Mangifera indica)',
          tree_count: 5,
          girth_class: '60-90cm',
          is_fruit_bearing: true,
        },
      ],
      wells: [
        {
          well_type: 'DUG_WELL',
          depth_m: 12.0,
          diameter_m: 2.5,
          in_use: true,
        },
      ],
      improvements: [
        {
          description: 'Boundary Wall',
          quantity: 45,
          unit: 'M',
          estimated_value: 35000,
        },
      ],
    },
    step4: {
      displacement_status: 'DISPLACED',
      is_vulnerable_family: true,
      vulnerability_reasons: ['BPL'],
      homestead_lost: true,
      agricultural_land_lost: false,
      commercial_residence_use: 'RESIDENTIAL',
      residence_years: 25,
    },
    step5: {
      consent_declaration: true,
      surveyor_remarks: 'Physical ground verification completed at site.',
      surveyor_name: 'S. K. Verma',
      survey_date: '2026-10-25',
    },
  }

  beforeEach(() => {
    mockPrisma = {
      entitlement_ledger: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      paf_family: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve(data)),
      },
      paf_family_member: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      paf_asset: {
        createMany: vi.fn().mockResolvedValue({ count: 4 }),
      },
      $transaction: vi.fn().mockImplementation(async (cb) => cb(mockPrisma)),
    }

    useCase = new RegisterPafCensusUseCase(mockPrisma)
  })

  describe('1. Happy Path: 5-Step Registration & Atomicity', () => {
    it('successfully registers family with members and assets, returning a 16-digit Verhoeff PAF ID', async () => {
      const result = await useCase.execute(sampleValidRequest)

      expect(result.isSuccess).toBe(true)
      if (!result.isSuccess) throw new Error('Registration failed')
      const data = result.value
      expect(data.family_head_name).toBe('Rameshwar Kumar Mahato')
      expect(data.census_state).toBe('SUBMITTED')
      expect(data.members_count).toBe(2)
      expect(data.assets_count).toBe(4)

      // Verify PAF ID is exact 16-digit Verhoeff code
      expect(data.paf_id).toMatch(/^\d{16}$/)
      expect(validateVerhoeff(data.paf_id)).toBe(true)

      // Verify atomic transaction was executed
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
      expect(mockPrisma.paf_family.create).toHaveBeenCalledTimes(1)
      expect(mockPrisma.paf_family_member.createMany).toHaveBeenCalledTimes(1)
      expect(mockPrisma.paf_asset.createMany).toHaveBeenCalledTimes(1)

      // Inspect created family data
      const createdFamily = mockPrisma.paf_family.create.mock.calls[0][0].data
      expect(createdFamily.pan_last4).toBe('234E')
      expect(createdFamily.pan_hash).toHaveLength(64)
      expect(createdFamily.pan_hash).not.toBe('ABCPD1234E') // Plaintext PAN never stored
      expect(createdFamily.sc_st_obc).toBe('OBC')

      // Inspect encrypted bank account
      const bankDetails = createdFamily.socioeconomic.bank_details
      expect(bankDetails.bank_account_last4).toBe('4321')
      expect(bankDetails.bank_account_enc).not.toBeNull()
      expect(bankDetails.bank_account_enc).not.toBe('30987654321')

      // Decrypt and assert match
      const decrypted = IdentityCryptoService.decrypt(bankDetails.bank_account_enc)
      expect(decrypted).toBe('30987654321')
    })
  })

  describe('2. BR-1 Statutory Invariant: One Job per PAN & Duplicate Prevention', () => {
    it('fails if Head of Family PAN has already consumed a job (BR-1)', async () => {
      mockPrisma.entitlement_ledger.findFirst.mockResolvedValueOnce({
        entry_id: 'ent-123',
        delta_type: 'JOB_CONSUMED',
        payee_pan_hash: IdentityCryptoService.hashPAN('ABCPD1234E'),
      })

      const result = await useCase.execute(sampleValidRequest)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('employment.pan_already_appointed_job')
      expect(mockPrisma.paf_family.create).not.toHaveBeenCalled()
    })

    it('fails if a family member PAN has already consumed a job (BR-1)', async () => {
      // First call for head returns null, second call for member returns JOB_CONSUMED
      mockPrisma.entitlement_ledger.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          entry_id: 'ent-456',
          delta_type: 'JOB_CONSUMED',
          payee_pan_hash: IdentityCryptoService.hashPAN('BCDPF2345F'),
        })

      const result = await useCase.execute(sampleValidRequest)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('employment.pan_already_appointed_job')
      expect(mockPrisma.paf_family.create).not.toHaveBeenCalled()
    })

    it('fails if Head PAN already registered under the same proposal', async () => {
      mockPrisma.paf_family.findFirst.mockResolvedValueOnce({
        paf_id: '4101999999999999',
      })

      const result = await useCase.execute(sampleValidRequest)

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('paf.duplicate_pan_in_proposal')
      expect(mockPrisma.paf_family.create).not.toHaveBeenCalled()
    })

    it('fails if a member PAN is identical to the Head PAN', async () => {
      const collidingRequest = {
        ...sampleValidRequest,
        step2: {
          members: [
            {
              member_name: 'Colliding Member',
              relation: 'SON',
              gender: 'M',
              age: 22,
              pan: 'ABCPD1234E', // Same as head
            },
          ],
        },
      }

      const result = await useCase.execute(collidingRequest)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('paf.duplicate_pan_in_family')
    })

    it('fails if duplicate PAN exists among family members', async () => {
      const duplicateMembersRequest = {
        ...sampleValidRequest,
        step2: {
          members: [
            {
              member_name: 'Member 1',
              relation: 'SON',
              gender: 'M',
              age: 22,
              pan: 'XYZPA5678G',
            },
            {
              member_name: 'Member 2',
              relation: 'BROTHER',
              gender: 'M',
              age: 28,
              pan: 'XYZPA5678G', // Duplicate among members
            },
          ],
        },
      }

      const result = await useCase.execute(duplicateMembersRequest)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('paf.duplicate_pan_among_members')
    })
  })

  describe('3. Validation Failures', () => {
    it('fails if PAN holder is not an individual (4th char must be P)', async () => {
      const nonIndividualPan = {
        ...sampleValidRequest,
        step1: {
          ...sampleValidRequest.step1,
          pan: 'ABCDE1234C', // Company PAN
        },
      }

      const result = await useCase.execute(nonIndividualPan)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.pan_holder_type_must_be_individual')
    })

    it('fails if consent declaration is false', async () => {
      const noConsent = {
        ...sampleValidRequest,
        step5: {
          ...sampleValidRequest.step5,
          consent_declaration: false,
        },
      }

      const result = await useCase.execute(noConsent as any)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.consent_declaration_required')
    })
  })
})
