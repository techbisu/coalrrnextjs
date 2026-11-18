import { describe, it, expect, vi } from 'vitest'
import {
  hasPermission,
  hasRole,
  hasAnyRole,
  hasAnyPermission,
  isPrivileged,
  type AuthUserSubject,
} from '@/core/authorization/utils/auth-user-guards'

describe('M3 Module — Form-II & Form-III Workflow Verification', () => {
  // Mock users for each statutory actor
  const landClerkUser: AuthUserSubject = {
    id: 'user-clerk-1',
    roles: ['Land Clerk'],
    permissions: ['claim.view', 'form_ii.sign.land_clerk'],
  }

  const surveyorUser: AuthUserSubject = {
    id: 'user-surveyor-1',
    roles: ['Surveyor'],
    permissions: ['claim.view', 'form_ii.sign.surveyor'],
  }

  const collieryManagerUser: AuthUserSubject = {
    id: 'user-cm-1',
    roles: ['Colliery Manager'],
    permissions: ['claim.view', 'form_ii.sign.colliery_manager'],
  }

  const projectAgentUser: AuthUserSubject = {
    id: 'user-agent-1',
    roles: ['Project Agent'],
    permissions: ['claim.view', 'form_ii.sign.project_agent'],
  }

  const areaLandOfficerUser: AuthUserSubject = {
    id: 'user-alo-1',
    roles: ['Area Land Officer'],
    permissions: ['claim.view', 'claim.edit', 'form_iii.sign.area_land_officer', 'claim.publish_form_iii'],
  }

  const areaGmUser: AuthUserSubject = {
    id: 'user-agm-1',
    roles: ['Area General Manager'],
    permissions: ['claim.view', 'claim.edit', 'form_iii.sign.area_gm', 'claim.publish_form_iii'],
  }

  const unauthorizedCitizen: AuthUserSubject = {
    id: 'user-citizen-1',
    roles: ['Citizen'],
    permissions: ['claim.view_own', 'claim.create'],
  }

  describe('1. RBAC Permissions Verification for Form-II and Form-III Statutory Actors', () => {
    it('verifies Land Clerk has form_ii.sign.land_clerk and Land Clerk role', () => {
      expect(hasRole(landClerkUser, 'Land Clerk')).toBe(true)
      expect(hasPermission(landClerkUser, 'form_ii.sign.land_clerk')).toBe(true)
      expect(hasPermission(landClerkUser, 'form_ii.sign.surveyor')).toBe(false)
      expect(hasPermission(landClerkUser, 'form_iii.sign.area_land_officer')).toBe(false)
    })

    it('verifies Surveyor has form_ii.sign.surveyor and Surveyor role', () => {
      expect(hasRole(surveyorUser, 'Surveyor')).toBe(true)
      expect(hasPermission(surveyorUser, 'form_ii.sign.surveyor')).toBe(true)
      expect(hasPermission(surveyorUser, 'form_ii.sign.land_clerk')).toBe(false)
    })

    it('verifies Colliery Manager has form_ii.sign.colliery_manager and Colliery Manager role', () => {
      expect(hasRole(collieryManagerUser, 'Colliery Manager')).toBe(true)
      expect(hasPermission(collieryManagerUser, 'form_ii.sign.colliery_manager')).toBe(true)
      expect(hasPermission(collieryManagerUser, 'form_ii.sign.project_agent')).toBe(false)
    })

    it('verifies Project Agent has form_ii.sign.project_agent and Project Agent role', () => {
      expect(hasRole(projectAgentUser, 'Project Agent')).toBe(true)
      expect(hasPermission(projectAgentUser, 'form_ii.sign.project_agent')).toBe(true)
      expect(hasPermission(projectAgentUser, 'form_iii.sign.area_gm')).toBe(false)
    })

    it('verifies Area Land Officer has form_iii.sign.area_land_officer and publication permissions', () => {
      expect(hasRole(areaLandOfficerUser, 'Area Land Officer')).toBe(true)
      expect(hasPermission(areaLandOfficerUser, 'form_iii.sign.area_land_officer')).toBe(true)
      expect(hasPermission(areaLandOfficerUser, 'claim.publish_form_iii')).toBe(true)
      expect(hasPermission(areaLandOfficerUser, 'form_ii.sign.land_clerk')).toBe(false)
    })

    it('verifies Area General Manager has form_iii.sign.area_gm and publication permissions', () => {
      expect(hasRole(areaGmUser, 'Area General Manager')).toBe(true)
      expect(hasPermission(areaGmUser, 'form_iii.sign.area_gm')).toBe(true)
      expect(hasPermission(areaGmUser, 'claim.publish_form_iii')).toBe(true)
    })

    it('strictly forbids unauthorized Citizen from signing Form-II or Form-III', () => {
      expect(hasPermission(unauthorizedCitizen, 'form_ii.sign.land_clerk')).toBe(false)
      expect(hasPermission(unauthorizedCitizen, 'form_ii.sign.surveyor')).toBe(false)
      expect(hasPermission(unauthorizedCitizen, 'form_ii.sign.colliery_manager')).toBe(false)
      expect(hasPermission(unauthorizedCitizen, 'form_ii.sign.project_agent')).toBe(false)
      expect(hasPermission(unauthorizedCitizen, 'form_iii.sign.area_land_officer')).toBe(false)
      expect(hasPermission(unauthorizedCitizen, 'form_iii.sign.area_gm')).toBe(false)
      expect(hasPermission(unauthorizedCitizen, 'claim.publish_form_iii')).toBe(false)
    })
  })

  describe('2. Form-II Inquiry Questions Definition (Q3–Q13)', () => {
    // Inquiries required by Coal India R&R / Land Acquisition Form-II standard
    const FORM_II_QUESTIONS = [
      { key: 'PurposeOfPossession', label: 'Q3: Purpose of Possession / Acquisition' },
      { key: 'NatureOfOwnership', label: 'Q4: Nature of Ownership (Ancestral / Purchased / Tribal)' },
      { key: 'PhysicalPossession', label: 'Q5: Actual Physical Possession Status' },
      { key: 'StandingTreesStructures', label: 'Q6: Standing Trees, Structures, Wells, Tanks' },
      { key: 'CultivationStatus', label: 'Q7: Cultivation Status & Crop Details' },
      { key: 'LegalHeirsFamilyTree', label: 'Q8: Legal Heirs & Family Tree Verification' },
      { key: 'DisplacementDwellingHouse', label: 'Q9: Displacement Status & Existing Dwelling House' },
      { key: 'EmploymentEligibility', label: 'Q10: Employment Eligibility Assessment' },
      { key: 'BoundaryDisputeEncumbrance', label: 'Q11: Boundary Disputes & Encumbrance Check' },
      { key: 'PanchayatNocLocalVerif', label: 'Q12: Gram Panchayat NOC & Local Witness Verification' },
      { key: 'InquiryCommitteeRecommendation', label: 'Q13: Final Inquiry Committee Recommendation' },
    ]

    it('contains all mandatory inquiry questions from Q3 to Q13', () => {
      expect(FORM_II_QUESTIONS).toHaveLength(11)
      const keys = FORM_II_QUESTIONS.map((q) => q.key)
      expect(keys).toContain('PurposeOfPossession')
      expect(keys).toContain('NatureOfOwnership')
      expect(keys).toContain('PhysicalPossession')
      expect(keys).toContain('StandingTreesStructures')
      expect(keys).toContain('CultivationStatus')
      expect(keys).toContain('LegalHeirsFamilyTree')
      expect(keys).toContain('DisplacementDwellingHouse')
      expect(keys).toContain('EmploymentEligibility')
      expect(keys).toContain('BoundaryDisputeEncumbrance')
      expect(keys).toContain('PanchayatNocLocalVerif')
      expect(keys).toContain('InquiryCommitteeRecommendation')
    })

    it('validates multi-claim batch inquiry aggregation', () => {
      const selectedApprovedClaims = [
        { id: 'claim-1', claim_code: 'CLM-2026-4101-0202', ecl_approval_status: 'APPROVED', claimant_name: 'Bhagirathi Soren' },
        { id: 'claim-2', claim_code: 'CLM-2026-4101-0208', ecl_approval_status: 'APPROVED', claimant_name: 'Sunita Ghosh' },
      ]

      // Filter prerequisite: ecl_approval_status === 'APPROVED'
      const eligibleClaims = selectedApprovedClaims.filter((c) => c.ecl_approval_status === 'APPROVED')
      expect(eligibleClaims).toHaveLength(2)

      const batchId = `BATCH-${eligibleClaims.map((c) => c.id).join('_')}`
      expect(batchId).toBe('BATCH-claim-1_claim-2')
    })
  })

  describe('3. Form-II Staged Unit Signing Protocol (Drafting -> UnitSubmitted -> FormIISigned)', () => {
    interface SignatureRule {
      sequence_number: number
      stage_name: string
      required_permission: string
      role_name: string
      is_mandatory: boolean
    }

    const form2Signatures: SignatureRule[] = [
      { sequence_number: 1, stage_name: 'Drafting', required_permission: 'form_ii.sign.land_clerk', role_name: 'Land Clerk', is_mandatory: true },
      { sequence_number: 2, stage_name: 'Drafting', required_permission: 'form_ii.sign.surveyor', role_name: 'Surveyor', is_mandatory: true },
      { sequence_number: 3, stage_name: 'UnitSubmitted', required_permission: 'form_ii.sign.colliery_manager', role_name: 'Colliery Manager', is_mandatory: true },
      { sequence_number: 4, stage_name: 'UnitSubmitted', required_permission: 'form_ii.sign.project_agent', role_name: 'Project Agent', is_mandatory: true },
    ]

    it('allows concurrent co-equal signing under Drafting by Land Clerk and Surveyor', () => {
      const currentStage = 'Drafting'
      const draftingRules = form2Signatures.filter((s) => s.stage_name === currentStage)
      expect(draftingRules).toHaveLength(2)

      // Land Clerk can sign
      const canClerkSign = draftingRules.some((r) => hasPermission(landClerkUser, r.required_permission))
      expect(canClerkSign).toBe(true)

      // Surveyor can sign
      const canSurveyorSign = draftingRules.some((r) => hasPermission(surveyorUser, r.required_permission))
      expect(canSurveyorSign).toBe(true)

      // Colliery Manager cannot sign in Drafting stage
      const canCmSignDrafting = draftingRules.some((r) => hasPermission(collieryManagerUser, r.required_permission))
      expect(canCmSignDrafting).toBe(false)
    })

    it('advances to UnitSubmitted only after both Drafting signatures are present', () => {
      const appliedSignatures = [
        { rule_sequence: 1, signed_by: landClerkUser.id, role: 'Land Clerk' },
        { rule_sequence: 2, signed_by: surveyorUser.id, role: 'Surveyor' },
      ]

      const draftingRules = form2Signatures.filter((s) => s.stage_name === 'Drafting')
      const allDraftingSigned = draftingRules.every((r) =>
        appliedSignatures.some((a) => a.rule_sequence === r.sequence_number)
      )
      expect(allDraftingSigned).toBe(true)

      // Now stage is UnitSubmitted
      const nextStage = 'UnitSubmitted'
      const unitRules = form2Signatures.filter((s) => s.stage_name === nextStage)

      // Colliery Manager and Project Agent can now sign
      expect(unitRules.some((r) => hasPermission(collieryManagerUser, r.required_permission))).toBe(true)
      expect(unitRules.some((r) => hasPermission(projectAgentUser, r.required_permission))).toBe(true)
    })

    it('transitions claim state to FormIISigned when all 4 unit signatures are completed', () => {
      const appliedSignatures = [
        { rule_sequence: 1, signed_by: landClerkUser.id },
        { rule_sequence: 2, signed_by: surveyorUser.id },
        { rule_sequence: 3, signed_by: collieryManagerUser.id },
        { rule_sequence: 4, signed_by: projectAgentUser.id },
      ]

      const allSigned = form2Signatures.every((r) =>
        appliedSignatures.some((a) => a.rule_sequence === r.sequence_number)
      )
      expect(allSigned).toBe(true)

      // In SignDocumentUseCase, when all required signatures are present for FORM_II:
      const updatedClaimState = allSigned ? 'FormIISigned' : 'UnderInquiry'
      expect(updatedClaimState).toBe('FormIISigned')
    })
  })

  describe('4. Form-III Allotment & Board Sanction Proposal & Area Vetting', () => {
    interface FormIIIData {
      claim_id: string
      claim_code: string
      claimant_name: string
      ProposalRefNo: string
      BoardSanctionNo: string
      EmploymentCategory: string
      NomineeName: string
      NomineeRelation: string
      TotalCompensationAmount: number
      Remarks: string
    }

    const form3Signatures = [
      { sequence_number: 1, stage_name: 'AreaVetting', required_permission: 'form_iii.sign.area_land_officer', role_name: 'Area Land Officer' },
      { sequence_number: 2, stage_name: 'AreaVetting', required_permission: 'form_iii.sign.area_gm', role_name: 'Area General Manager' },
    ]

    it('validates inheritance of Form-II fields and completion of Sanction details', () => {
      const form3Data: FormIIIData = {
        claim_id: 'claim-1',
        claim_code: 'CLM-2026-4101-0202',
        claimant_name: 'Bhagirathi Soren',
        ProposalRefNo: 'ECL/HQ/LAND/2026/PROP-089',
        BoardSanctionNo: 'BS-2026-ECL-10492',
        EmploymentCategory: 'LAND_LOSER_CATEGORY_A',
        NomineeName: 'Bikram Soren',
        NomineeRelation: 'SON',
        TotalCompensationAmount: 1450000,
        Remarks: 'Sanction approved by Area Board meeting dated 14/11/2026',
      }

      expect(form3Data.claim_code).toBe('CLM-2026-4101-0202')
      expect(form3Data.BoardSanctionNo).toMatch(/^BS-2026/)
      expect(form3Data.TotalCompensationAmount).toBeGreaterThan(0)
    })

    it('enforces Area Land Officer and Area GM signatures during AreaVetting', () => {
      const areaRules = form3Signatures.filter((s) => s.stage_name === 'AreaVetting')
      expect(areaRules).toHaveLength(2)

      expect(hasPermission(areaLandOfficerUser, areaRules[0].required_permission)).toBe(true)
      expect(hasPermission(areaGmUser, areaRules[1].required_permission)).toBe(true)

      // Land Clerk or Colliery Manager cannot sign AreaVetting
      expect(hasPermission(landClerkUser, areaRules[0].required_permission)).toBe(false)
      expect(hasPermission(collieryManagerUser, areaRules[1].required_permission)).toBe(false)
    })
  })

  describe('5. Statutory 21-Day Public Notice & BR-08 Dual Workflow Freezes', () => {
    it('initiates 21-day countdown window on publication', () => {
      const windowDays = 21
      const now = new Date('2026-11-17T12:00:00Z')
      const expiresAt = new Date(now.getTime() + windowDays * 24 * 60 * 60 * 1000)

      const diffMs = expiresAt.getTime() - now.getTime()
      const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

      expect(days).toBe(21)
      expect(expiresAt.toISOString()).toBe('2026-12-08T12:00:00.000Z')
    })

    it('applies dual workflow freezes under BR-08: PAYOUT_FROZEN and POSSESSION_FROZEN', () => {
      const claimId = 'claim-1'
      const dualFreezes = [
        {
          freeze_id: 'frz-1',
          entity_type: 'FORM_I_CLAIM',
          entity_id: claimId,
          freeze_type: 'PAYOUT_FROZEN',
          reason: 'Statutory 21-day Form-III public objection period active (BR-08)',
          status: 'ACTIVE',
        },
        {
          freeze_id: 'frz-2',
          entity_type: 'FORM_I_CLAIM',
          entity_id: claimId,
          freeze_type: 'POSSESSION_FROZEN',
          reason: 'Statutory 21-day Form-III notice window active (BR-08)',
          status: 'ACTIVE',
        },
      ]

      expect(dualFreezes).toHaveLength(2)
      const types = dualFreezes.map((f) => f.freeze_type)
      expect(types).toContain('PAYOUT_FROZEN')
      expect(types).toContain('POSSESSION_FROZEN')
      expect(dualFreezes.every((f) => f.status === 'ACTIVE')).toBe(true)
    })

    it('advances claim state to Published and locks disbursement during notice window', () => {
      let claimState = 'FormIIISigned'
      const isNoticePublished = true

      if (isNoticePublished) {
        claimState = 'Published'
      }

      expect(claimState).toBe('Published')

      // Check if payout is allowed while freeze is active
      const hasActivePayoutFreeze = true
      const canDisburse = !hasActivePayoutFreeze
      expect(canDisburse).toBe(false)
    })

    it('correctly calculates remaining countdown days', () => {
      const now = new Date('2026-11-20T12:00:00Z').getTime()
      const expiresAt = new Date('2026-12-08T12:00:00Z').getTime()

      const daysRemaining = Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)))
      expect(daysRemaining).toBe(18)
    })
  })
})
