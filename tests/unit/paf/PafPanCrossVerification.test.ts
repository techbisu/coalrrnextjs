import { describe, it, expect, vi, beforeEach } from 'vitest'
import { pafFamilyFlow, PAF_FAMILY_STATES } from '@/core/workflow/flows/paf.flow'
import { PrismaPafFamilyRepository } from '@/infrastructure/persistence/repositories/PrismaPafFamilyRepository'
import { Step1Schema, PanCheckResponseSchema } from '@/shared/schemas/paf.schema'
import { RegisterPafCensusUseCase } from '@/application/use-cases/paf/RegisterPafCensusUseCase'
import { TransitionRouter, loadEntityScope } from '@/core/workflow/services/TransitionRouter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { db } from '@/lib/db'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    paf_family: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    project_mine: {
      findFirst: vi.fn(),
    },
    process: {
      findFirst: vi.fn(),
    },
    user_org_scope: {
      findMany: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
    model_has_role: {
      findMany: vi.fn(),
    },
    permission: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    role_hierarchy_flattened: {
      findMany: vi.fn(),
    },
    role_hierarchy_edge: {
      findMany: vi.fn(),
    },
  },
}))

function getQueryText(query: any): string {
  if (Array.isArray(query)) {
    return query.join(' ')
  }
  if (typeof query === 'string') {
    return query
  }
  if (query?.strings && Array.isArray(query.strings)) {
    return query.strings.join(' ')
  }
  return String(query)
}

describe('Module 7 PAF Census — Cross-DB Verification, Auto-Attestation & Workflow Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. Cross-DB PAN Verification & Auto-Attestation in PrismaPafFamilyRepository', () => {
    const repo = new PrismaPafFamilyRepository()
    const testProposalId = 'a1111111-1111-1111-1111-111111111111'
    const testPanHash = 'c6902ecbc4d2f099c2ea5b2d2a45050bf99ef0ef12df231c5ee8be7a003f4f18'

    it('auto-attests identity and extracts profile when matched in master.land_owner', async () => {
      const mockQueryRaw = vi.fn().mockImplementation((query: any) => {
        const text = getQueryText(query)
        if (text.includes('paf.paf_family') && text.includes('proposal_id =')) {
          return [] // No same-proposal duplicate
        }
        if (text.includes('paf.paf_family') && text.includes('proposal_id <>')) {
          return [] // No cross-proposal duplicate
        }
        if (text.includes('master.land_owner')) {
          return [
            {
              owner_id: 'owner-uuid-1',
              full_name: 'RAMESHWAR MAHATO',
              caste_category: 'OBC',
              occupation: 'FARMER',
              present_address: 'Village Pandabeswar, Raniganj',
              permanent_address: 'Village Pandabeswar, Raniganj',
            },
          ]
        }
        return []
      })
      ;(db.$queryRaw as any) = mockQueryRaw

      const result = await repo.findDuplicatePan(testProposalId, testPanHash)

      expect(result.status).toBe('ok')
      expect(result.is_preverified).toBe(true)
      expect(result.matched_source).toBe('LAND_OWNER')
      expect(result.matched_owner_id).toBe('owner-uuid-1')
      expect(result.profile?.family_head_name).toBe('RAMESHWAR MAHATO')
      expect(result.profile?.caste_category).toBe('OBC')
      expect(result.profile?.occupation).toBe('FARMER')
      expect(result.profile?.address).toBe('Village Pandabeswar, Raniganj')
    })

    it('auto-attests identity, decrypts mobile, and extracts profile from citizen.account', async () => {
      const encryptedMobile = IdentityCryptoService.encrypt('9876543210')

      const mockQueryRaw = vi.fn().mockImplementation((query: any) => {
        const text = getQueryText(query)
        if (text.includes('paf.paf_family')) return []
        if (text.includes('master.land_owner')) return []
        if (text.includes('citizen.account')) {
          return [
            {
              id: 'citizen-uuid-1',
              owner_id: 'linked-owner-uuid',
              full_name: 'SUNITA DEVI',
              mobile_number_enc: encryptedMobile,
              date_of_birth: '1985-06-15',
              father_husband_name: 'LATE HARI MAHATO',
              gender: 'F',
              status: 'ACTIVE',
            },
          ]
        }
        return []
      })
      ;(db.$queryRaw as any) = mockQueryRaw

      const result = await repo.findDuplicatePan(testProposalId, testPanHash)

      expect(result.status).toBe('ok')
      expect(result.is_preverified).toBe(true)
      expect(result.matched_source).toBe('CITIZEN')
      expect(result.matched_owner_id).toBe('linked-owner-uuid')
      expect(result.profile?.family_head_name).toBe('SUNITA DEVI')
      expect(result.profile?.gender).toBe('F')
      expect(result.profile?.contact_number).toBe('9876543210')
      expect(result.profile?.date_of_birth).toBe('1985-06-15')
      expect(result.profile?.father_spouse_name).toBe('LATE HARI MAHATO')
    })

    it('auto-attests identity and extracts profile from employment.application / nominee_pool', async () => {
      const mockQueryRaw = vi.fn().mockImplementation((query: any) => {
        const text = getQueryText(query)
        if (text.includes('paf.paf_family')) return []
        if (text.includes('master.land_owner')) return []
        if (text.includes('citizen.account')) return []
        if (text.includes('employment.application')) {
          return [
            {
              application_id: 'app-uuid-1',
              nominee_name: 'ANIL KUMAR MAHATO',
              nominee_gender: 'M',
              nominee_category: 'OBC',
              nominee_dob: new Date('1998-04-20'),
              nominee_address: 'Plot 45, Raniganj',
              nominee_phone: '9832109876',
              nominee_owner_id: 'nominee-owner-uuid',
            },
          ]
        }
        return []
      })
      ;(db.$queryRaw as any) = mockQueryRaw

      const result = await repo.findDuplicatePan(testProposalId, testPanHash)

      expect(result.status).toBe('ok')
      expect(result.is_preverified).toBe(true)
      expect(result.matched_source).toBe('NOMINEE')
      expect(result.matched_owner_id).toBe('nominee-owner-uuid')
      expect(result.profile?.family_head_name).toBe('ANIL KUMAR MAHATO')
      expect(result.profile?.gender).toBe('M')
      expect(result.profile?.caste_category).toBe('OBC')
      expect(result.profile?.contact_number).toBe('9832109876')
      expect(result.profile?.date_of_birth).toBe('1998-04-20')
    })

    it('auto-attests identity and extracts bank details from claims.form_i_claim / share_register', async () => {
      const mockQueryRaw = vi.fn().mockImplementation((query: any) => {
        const text = getQueryText(query)
        if (text.includes('paf.paf_family')) return []
        if (text.includes('master.land_owner')) return []
        if (text.includes('citizen.account')) return []
        if (text.includes('employment.application')) return []
        if (text.includes('employment.nominee_pool')) return []
        if (text.includes('claims.share_register')) {
          return [
            {
              id: 'claim-123',
              claimant_name: 'BIKASH MANDAL',
              owner_id: 'claim-owner-1',
              caste_category: 'GEN',
              occupation: 'BUSINESS',
              present_address: 'Andal Gram',
              permanent_address: 'Andal Gram',
              bank_name: 'STATE BANK OF INDIA',
              bank_branch: 'ANDAL',
              bank_account_number: '31098765432',
              bank_ifsc: 'SBIN0001234',
            },
          ]
        }
        return []
      })
      ;(db.$queryRaw as any) = mockQueryRaw

      const result = await repo.findDuplicatePan(testProposalId, testPanHash)

      expect(result.status).toBe('ok')
      expect(result.is_preverified).toBe(true)
      expect(result.matched_source).toBe('CLAIM')
      expect(result.matched_owner_id).toBe('claim-owner-1')
      expect(result.profile?.family_head_name).toBe('BIKASH MANDAL')
      expect(result.profile?.bank_details?.bank_name).toBe('STATE BANK OF INDIA')
      expect(result.profile?.bank_details?.account_number).toBe('31098765432')
      expect(result.profile?.bank_details?.ifsc_code).toBe('SBIN0001234')
    })

    it('auto-attests from paf.paf_family where pan_verified = true', async () => {
      const mockQueryRaw = vi.fn().mockImplementation((query: any) => {
        const text = getQueryText(query)
        if (text.includes('paf.paf_family') && text.includes('proposal_id =')) return []
        if (text.includes('paf.paf_family') && text.includes('proposal_id <>')) {
          return [{ paf_id: 'PAF/2026/0099' }] // soft duplicate in another proposal
        }
        if (text.includes('master.land_owner')) return []
        if (text.includes('citizen.account')) return []
        if (text.includes('employment.application')) return []
        if (text.includes('employment.nominee_pool')) return []
        if (text.includes('claims.share_register')) return []
        if (text.includes('pan_verified = true')) {
          return [
            {
              paf_id: 'PAF/2026/0099',
              family_head_name: 'GEETA HANSDA',
              gender: 'F',
              sc_st_obc: 'ST',
              occupation: 'AGRICULTURE',
              owner_id: 'st-owner-uuid',
              socioeconomic: {
                contact_number: '9845012345',
                date_of_birth: '1979-11-04',
                father_spouse_name: 'SOMRA HANSDA',
                bank_details: {
                  bank_name: 'PUNJAB NATIONAL BANK',
                  account_number: '123456789012',
                  ifsc_code: 'PUNB0123400',
                  branch_name: 'ASANSOL',
                  account_type: 'SAVINGS',
                },
              },
              is_female_headed: true,
            },
          ]
        }
        return []
      })
      ;(db.$queryRaw as any) = mockQueryRaw

      const result = await repo.findDuplicatePan(testProposalId, testPanHash)

      expect(result.status).toBe('WARNING_CROSS_PROJECT')
      expect(result.is_preverified).toBe(true)
      expect(result.matched_source).toBe('PAF')
      expect(result.matched_owner_id).toBe('st-owner-uuid')
      expect(result.profile?.family_head_name).toBe('GEETA HANSDA')
      expect(result.profile?.gender).toBe('F')
      expect(result.profile?.caste_category).toBe('ST')
      expect(result.profile?.bank_details?.bank_name).toBe('PUNJAB NATIONAL BANK')
      expect(result.profile?.bank_details?.account_number).toBe('123456789012')
    })
  })

  describe('2. Schema & Wizard Step 1 Auto-Fill Validation', () => {
    it('Step1Schema accepts and preserves auto-attestation fields', () => {
      const validData = {
        family_head_name: 'Rameshwar Mahato',
        gender: 'M',
        pan: 'AAAPM1234K',
        category: 'LANDOWNER',
        sc_st_obc: 'OBC',
        is_bpl: false,
        is_female_headed: false,
        has_disabled_member: false,
        pan_verified: true,
        is_preverified: true,
        matched_source: 'LAND_OWNER',
        owner_id: 'a1111111-1111-1111-1111-111111111111',
      }

      const parsed = Step1Schema.safeParse(validData)
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.pan_verified).toBe(true)
        expect(parsed.data.is_preverified).toBe(true)
        expect(parsed.data.matched_source).toBe('LAND_OWNER')
        expect(parsed.data.owner_id).toBe('a1111111-1111-1111-1111-111111111111')
      }
    })

    it('PanCheckResponseSchema parses preverified response correctly', () => {
      const responseData = {
        status: 'ok',
        is_preverified: true,
        matched_source: 'CITIZEN',
        matched_owner_id: 'owner-uuid-1',
        profile: {
          family_head_name: 'Sunita Devi',
          gender: 'F',
          contact_number: '9876543210',
          address: 'Raniganj Village',
          date_of_birth: '1985-06-15',
          caste_category: 'OBC',
          occupation: 'HOMEMAKER',
          bank_details: {
            bank_name: 'SBI',
            account_number: '1234567890',
            ifsc_code: 'SBIN0001234',
            branch_name: 'Raniganj',
            account_type: 'SAVINGS',
          },
        },
      }

      const parsed = PanCheckResponseSchema.safeParse(responseData)
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.is_preverified).toBe(true)
        expect(parsed.data.matched_source).toBe('CITIZEN')
        expect(parsed.data.profile?.contact_number).toBe('9876543210')
      }
    })
  })

  describe('3. RegisterPafCensusUseCase — Atomic Cross-DB Auto-Attestation', () => {
    it('sets pan_verified = true, pan_verified_by and links owner_id when step1.pan_verified is true', async () => {
      let savedFamilyData: any = null
      const mockRepo = {
        checkJobConsumed: vi.fn().mockResolvedValue(false),
        findDuplicatePanInProposal: vi.fn().mockResolvedValue(null),
        findFamilyById: vi.fn().mockResolvedValue(null),
        saveCensusRecord: vi.fn().mockImplementation(async ({ familyData }: any) => {
          savedFamilyData = familyData
        }),
      }

      const useCase = new RegisterPafCensusUseCase(mockRepo)
      const result = await useCase.execute({
        actor_user_id: 'surveyor-user-42',
        proposal_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
        proj_cd: '4101',
        step1: {
          family_head_name: 'RAMESHWAR MAHATO',
          gender: 'M',
          date_of_birth: '1975-01-01',
          category: 'GEN',
          pan: 'AAAPM1234K',
          is_bpl: false,
          has_disabled_member: false,
          pan_verified: true,
          owner_id: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6e',
        },
        step2: { members: [] },
        step3: { structures: [], trees: [], wells: [], improvements: [] },
        step4: {
          displacement_status: 'AFFECTED',
          is_vulnerable_family: false,
          vulnerability_reasons: [],
          homestead_lost: false,
          agricultural_land_lost: false,
          commercial_residence_use: 'RESIDENTIAL',
        },
        step5: { consent_declaration: true },
        census_state: 'SUBMITTED',
      })

      expect(result.isSuccess).toBe(true)
      expect(savedFamilyData).toBeDefined()
      expect(savedFamilyData.pan_verified).toBe(true)
      expect(savedFamilyData.pan_verified_by).toBe('surveyor-user-42')
      expect(savedFamilyData.pan_verified_ts).toBeDefined()
      expect(savedFamilyData.owner_id).toBe('a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6e')
    })
  })

  describe('4. Workflow Forward/Return, Assigned Roles & TransitionRouter', () => {
    it('pafFamilyFlow defines canonical assignedRole on every state', () => {
      expect(pafFamilyFlow.states[PAF_FAMILY_STATES.INTAKE].assignedRole).toBe('Surveyor')
      expect(pafFamilyFlow.states[PAF_FAMILY_STATES.FIELDSURVEY].assignedRole).toBe('Surveyor')
      expect(pafFamilyFlow.states[PAF_FAMILY_STATES.VERIFICATION].assignedRole).toBe('Area Land Officer')
      expect(pafFamilyFlow.states[PAF_FAMILY_STATES.LOCKED].assignedRole).toBe('Area General Manager')
    })

    it('pafPanVerified is removed from FIELDSURVEY -> VERIFICATION and strictly retained on VERIFICATION -> LOCKED', () => {
      const forwardToVerification = pafFamilyFlow.transitions.find(
        (t) => t.from === PAF_FAMILY_STATES.FIELDSURVEY && t.to === PAF_FAMILY_STATES.VERIFICATION && t.action === 'PAF_FORWARD_VERIFICATION'
      )
      expect(forwardToVerification).toBeDefined()
      expect(forwardToVerification?.guards).not.toContain('pafPanVerified')
      expect(forwardToVerification?.guards).toContain('pafAssetsRecorded')
      expect(forwardToVerification?.guards).toContain('checklistComplete')

      const lockTransition = pafFamilyFlow.transitions.find(
        (t) => t.from === PAF_FAMILY_STATES.VERIFICATION && t.to === PAF_FAMILY_STATES.LOCKED && t.action === 'PAF_LOCK_CENSUS_RECORD'
      )
      expect(lockTransition).toBeDefined()
      expect(lockTransition?.guards).toContain('pafPanVerified')
      expect(lockTransition?.guards).toContain('pafMembersVerified')
      expect(lockTransition?.guards).toContain('pafAssetsRecorded')
    })

    it('loadEntityScope resolves scope for CHECKABLE_ENTITY_TYPES.PAF_FAMILY via proposal', async () => {
      ;(db.paf_family.findUnique as any).mockResolvedValue({
        proposal_id: 'prop-uuid-99',
        proj_cd: 'ECL99',
      })
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        area_cd: 'ECL_SALANPUR',
        mine_cd: 'MINE_01',
        cross_colliery_cds: ['MINE_02'],
      })

      const scope = await loadEntityScope('PAF/2026/0001', CHECKABLE_ENTITY_TYPES.PAF_FAMILY)
      expect(scope.areaCd).toBe('ECL_SALANPUR')
      expect(scope.mineCd).toBe('MINE_01')
      expect(scope.crossCollieryCds).toEqual(['MINE_02'])
    })

    it('TransitionRouter.resolveDeskForRole passes entityType to loadEntityScope', async () => {
      ;(db.paf_family.findUnique as any).mockResolvedValue({
        proposal_id: 'prop-uuid-99',
        proj_cd: 'ECL99',
      })
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        area_cd: 'ECL_SALANPUR',
        mine_cd: 'MINE_01',
        cross_colliery_cds: [],
      })
      ;((db as any).role_hierarchy_edge.findMany as any).mockResolvedValue([])
      ;((db as any).role_hierarchy_flattened.findMany as any).mockResolvedValue([])
      ;(db.user_org_scope.findMany as any).mockResolvedValue([])
      ;((db as any).model_has_role.findMany as any).mockResolvedValue([])
      ;((db as any).permission.findMany as any).mockResolvedValue([])

      const router = new TransitionRouter()
      const desk = await router.resolveDeskForRole({
        role: 'Area Land Officer',
        entityId: 'PAF/2026/0001',
        entityType: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
      })

      expect(desk).toBeDefined()
      expect(desk.role).toBe('Area Land Officer')
      expect(desk.scope.level).toBe('AREA')
      expect(desk.scope.areaCd).toBe('ECL_SALANPUR')
    })
  })
})
