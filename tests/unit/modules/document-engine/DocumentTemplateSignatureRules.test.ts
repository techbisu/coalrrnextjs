import { describe, it, expect, vi } from 'vitest'
import { DOCUMENT_TEMPLATE_SIGNATURES } from '../../../../prisma/seed/document_template_signature.seed'
import { CANONICAL_PERMS, roleDefinitions } from '../../../../prisma/seed/role.seed'
import { DocumentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import type { IDocumentTemplateRepository } from '@/modules/document-engine/domain/IDocumentTemplateRepository'

/**
 * All 30 canonical document template codes in COALRR.
 */
const EXPECTED_30_TEMPLATE_CODES = [
  'FORM_VII',
  'FORM_XVI',
  'FORM_XXII',
  'FORM_I',
  'FORM_II',
  'FORM_III',
  'FORM_IV',
  'FORM_IV_POSSESSION',
  'FORM_V',
  'FORM_VI',
  'FORM_VIII',
  'FORM_IX',
  'FORM_X',
  'FORM_XI',
  'FORM_XII',
  'FORM_XIII',
  'FORM_XIV',
  'FORM_XV',
  'FORM_XVA',
  'FORM_XVII',
  'FORM_XVIII',
  'FORM_XIX',
  'FORM_XXI',
  'FORM_XXIII',
  'FORM_XXIV',
  'FORM_A',
  'FORM_B',
  'FORM_C',
  'FORM_D',
  'ATTESTATION_FORM',
] as const

describe('Statutory Document Template Signatures & Role Permissions (Strict ECL Internal Only)', () => {
  describe('1. Template Coverage across all 30 Statutory Documents', () => {
    it('contains signature rules for all 30 statutory document templates', () => {
      const configuredTemplates = new Set(DOCUMENT_TEMPLATE_SIGNATURES.map((s) => s.template_code))

      for (const code of EXPECTED_30_TEMPLATE_CODES) {
        expect(configuredTemplates.has(code), `Missing signature rules for template: ${code}`).toBe(true)
      }

      expect(configuredTemplates.size).toBe(30)
    })

    it('configures statutory workflow states across all templates (mode-scoped for Form-VII, Form-XVI, Form-XXII; canonical states for remaining templates)', () => {
      const modeScopedTemplates = new Set(['FORM_VII', 'FORM_XVI', 'FORM_XXII'])

      for (const sig of DOCUMENT_TEMPLATE_SIGNATURES) {
        if (modeScopedTemplates.has(sig.template_code)) {
          expect(sig.workflow_state, `Template ${sig.template_code} must have mode-scoped workflow_state`).not.toBeNull()
          expect(
            sig.workflow_state?.startsWith('CBA_') ||
            sig.workflow_state?.startsWith('DP_') ||
            sig.workflow_state?.startsWith('RFCTLARR_'),
            `Mode-scoped template ${sig.template_code} has invalid state: ${sig.workflow_state}`
          ).toBe(true)
        } else {
          expect(sig.workflow_state, `Template ${sig.template_code} must have canonical workflow_state`).not.toBeNull()
          expect(
            [
              WORKFLOW_STAGE.DRAFTING,
              WORKFLOW_STAGE.UNIT_SUBMITTED,
              WORKFLOW_STAGE.AREA_VETTING,
              WORKFLOW_STAGE.HQ_VETTING,
              WORKFLOW_STAGE.BOARD_ESCALATION,
            ].includes(sig.workflow_state!),
            `Template ${sig.template_code} has non-canonical workflow_state: ${sig.workflow_state}`
          ).toBe(true)
        }
      }
    })
  })

  describe('2. Statutory Invariant: ZERO Citizen / Nominee Signatures (ECL Internal Roles Only)', () => {
    const FORBIDDEN_CITIZEN_SUBSTRINGS = ['citizen', 'nominee', 'landowner', 'land_owner', 'claimant']

    it('ensures ZERO signature permission codes reference citizen, nominee, or landowner', () => {
      for (const sig of DOCUMENT_TEMPLATE_SIGNATURES) {
        const permLower = sig.sig_permission.toLowerCase()
        for (const forbidden of FORBIDDEN_CITIZEN_SUBSTRINGS) {
          expect(
            permLower.includes(forbidden),
            `Signature rule ${sig.sig_permission} on ${sig.template_code} violates the internal ECL constraint (${forbidden})`
          ).toBe(false)
        }
      }
    })

    it('ensures ZERO placeholder labels reference citizen, nominee, or landowner signature', () => {
      for (const sig of DOCUMENT_TEMPLATE_SIGNATURES) {
        const labelLower = sig.placeholders.label.toLowerCase()
        for (const forbidden of FORBIDDEN_CITIZEN_SUBSTRINGS) {
          expect(
            labelLower.includes(forbidden),
            `Placeholder label '${sig.placeholders.label}' on ${sig.template_code} contains forbidden substring '${forbidden}'`
          ).toBe(false)
        }
      }
    })

    it('ensures the Citizen role has ZERO statutory signing permissions', () => {
      const citizenPerms = roleDefinitions['Citizen']?.permissions || []
      const signingPerms = citizenPerms.filter((p) => p.includes('.sign.'))
      expect(signingPerms, 'Citizen role must have ZERO signing permissions').toEqual([])
    })

    it('ensures every signature permission is registered in CANONICAL_PERMS in role.seed.ts', () => {
      const canonicalSet = new Set<string>(CANONICAL_PERMS)
      for (const sig of DOCUMENT_TEMPLATE_SIGNATURES) {
        expect(
          canonicalSet.has(sig.sig_permission),
          `Permission '${sig.sig_permission}' for template '${sig.template_code}' is missing from CANONICAL_PERMS`
        ).toBe(true)
      }
    })

    it('ensures every signature permission is granted to at least one authorized internal ECL role', () => {
      const ECL_INTERNAL_ROLES = [
        'Land Clerk',
        'Surveyor',
        'Colliery Manager',
        'Project Agent',
        'Unit Officer',
        'Area Land Officer',
        'Area Land Cell Member',
        'Area General Manager',
        'Area Finance Manager',
        'Area Officer',
        'Land Officer LRE',
        'GM LRE',
      ]

      const internalGrantedPerms = new Set<string>()
      for (const roleName of ECL_INTERNAL_ROLES) {
        const def = roleDefinitions[roleName]
        if (def) {
          for (const p of def.permissions) {
            internalGrantedPerms.add(p)
          }
        }
      }

      for (const sig of DOCUMENT_TEMPLATE_SIGNATURES) {
        expect(
          internalGrantedPerms.has(sig.sig_permission),
          `Permission '${sig.sig_permission}' on template '${sig.template_code}' must be granted to at least one ECL internal role`
        ).toBe(true)
      }
    })
  })

  describe('3. DocumentSignatureRequirementResolver Integration with Seeded Rules', () => {
    function createMockRepo(): IDocumentTemplateRepository {
      return {
        findByCode: vi.fn(async () => null),
        findAll: vi.fn(async () => []),
        findSignatureRules: vi.fn(async (templateCode: string) => {
          return DOCUMENT_TEMPLATE_SIGNATURES.filter((s) => s.template_code === templateCode).map((s) => ({
            id: 'mock-id',
            template_code: s.template_code,
            sig_permission: s.sig_permission,
            workflow_state: s.workflow_state,
            display_order: s.display_order,
            is_required: s.is_required,
            placeholders: s.placeholders,
            entry_ts: new Date(),
            updt_ts: new Date(),
            entry_by: 'system',
            updt_by: null,
          } as any))
        }),
      }
    }

    it('resolves statutory staged signature rules for Form-I across workflow transitions', async () => {
      const repo = createMockRepo()
      const resolver = new DocumentSignatureRequirementResolver(repo)

      // Initial state in Drafting: only Stage 1 (Clerk & Surveyor) are required (totalRequired = 2)
      // Manager is in UNIT_SUBMITTED (downstream stage)
      const res1 = await resolver.resolve('FORM_I', [], WORKFLOW_STAGE.DRAFTING)
      expect(res1.hasSignatureRules).toBe(true)
      expect(res1.allRules).toHaveLength(3)
      expect(res1.totalRequired).toBe(2)
      expect(res1.completedCount).toBe(0)
      expect(res1.fullyCompleted).toBe(false)
      expect(res1.allCurrentStageSatisfied).toBe(false)
      expect(res1.nextPendingRule?.sig_permission).toBe('form_i.sign.land_clerk')

      // Citizen cannot sign any slot
      const citizenPerms = roleDefinitions['Citizen'].permissions
      expect(res1.currentUserCanSign(citizenPerms, ['Citizen'])).toBe(false)

      // Land Clerk can sign slot 1
      const landClerkPerms = roleDefinitions['Land Clerk'].permissions
      expect(res1.currentUserCanSign(landClerkPerms, ['Land Clerk'])).toBe(true)

      // Step 2: Land Clerk signs
      const appliedAfterClerk = [
        {
          sig_permission: 'form_i.sign.land_clerk',
          signed_at: new Date().toISOString(),
          signer_name: 'Babu Lal',
        },
      ]
      const res2 = await resolver.resolve('FORM_I', appliedAfterClerk, WORKFLOW_STAGE.DRAFTING)
      expect(res2.completedCount).toBe(1)
      expect(res2.nextPendingRule?.sig_permission).toBe('form_i.sign.surveyor')
      const surveyorPerms = roleDefinitions['Surveyor'].permissions
      expect(res2.currentUserCanSign(surveyorPerms, ['Surveyor'])).toBe(true)

      // Step 3: Surveyor signs -> Drafting stage satisfied!
      const appliedAfterSurveyor = [
        ...appliedAfterClerk,
        {
          sig_permission: 'form_i.sign.surveyor',
          signed_at: new Date().toISOString(),
          signer_name: 'S. K. Verma',
        },
      ]
      const res3 = await resolver.resolve('FORM_I', appliedAfterSurveyor, WORKFLOW_STAGE.DRAFTING)
      expect(res3.completedCount).toBe(2)
      expect(res3.allCurrentStageSatisfied).toBe(true)
      expect(res3.fullyCompleted).toBe(false) // Downstream Manager signature still pending!

      // Step 4: Advance to UNIT_SUBMITTED stage -> Colliery Manager is required
      const res4 = await resolver.resolve('FORM_I', appliedAfterSurveyor, WORKFLOW_STAGE.UNIT_SUBMITTED)
      expect(res4.totalRequired).toBe(1)
      expect(res4.completedCount).toBe(0)
      expect(res4.nextPendingRule?.sig_permission).toBe('form_i.sign.colliery_manager')

      // Colliery Manager can sign slot 3
      const managerPerms = roleDefinitions['Colliery Manager'].permissions
      expect(res4.currentUserCanSign(managerPerms, ['Colliery Manager'])).toBe(true)

      // Step 5: Colliery Manager signs -> complete across all stages
      const appliedAll = [
        ...appliedAfterSurveyor,
        {
          sig_permission: 'form_i.sign.colliery_manager',
          signed_at: new Date().toISOString(),
          signer_name: 'Dr. A. Roy',
        },
      ]
      const res5 = await resolver.resolve('FORM_I', appliedAll, WORKFLOW_STAGE.UNIT_SUBMITTED)
      expect(res5.completedCount).toBe(1)
      expect(res5.fullyCompleted).toBe(true)
      expect(res5.allCurrentStageSatisfied).toBe(true)
      expect(res5.nextPendingRule).toBeNull()
    })

    it('resolves Form-IV Possession with 4 internal ECL roles across Unit and Area stages', async () => {
      const repo = createMockRepo()
      const resolver = new DocumentSignatureRequirementResolver(repo)

      const res = await resolver.resolve('FORM_IV_POSSESSION', [], WORKFLOW_STAGE.UNIT_SUBMITTED)
      expect(res.hasSignatureRules).toBe(true)
      expect(res.allRules).toHaveLength(4)
      expect(res.allRules.map((r) => r.sig_permission)).toEqual([
        'form_iv_possession.sign.colliery_manager',
        'form_iv_possession.sign.project_agent',
        'form_iv_possession.sign.area_land_officer',
        'form_iv_possession.sign.area_gm',
      ])
      // In UNIT_SUBMITTED, Manager and Agent are required (totalRequired = 2)
      expect(res.totalRequired).toBe(2)
    })

    it('resolves Form-V with strictly internal ECL signatures staged across Unit and Area', async () => {
      const repo = createMockRepo()
      const resolver = new DocumentSignatureRequirementResolver(repo)

      const res = await resolver.resolve('FORM_V', [], WORKFLOW_STAGE.DRAFTING)
      expect(res.hasSignatureRules).toBe(true)
      expect(res.allRules).toHaveLength(3)
      expect(res.allRules.map((r) => r.sig_permission)).toEqual([
        'form_v.sign.land_clerk',
        'form_v.sign.colliery_manager',
        'form_v.sign.area_land_officer',
      ])
      // In DRAFTING, only Land Clerk is required (totalRequired = 1)
      expect(res.totalRequired).toBe(1)
    })

    it('resolves Form-D with 5 internal ECL roles properly staged', async () => {
      const repo = createMockRepo()
      const resolver = new DocumentSignatureRequirementResolver(repo)

      const res = await resolver.resolve('FORM_D', [], WORKFLOW_STAGE.DRAFTING)
      expect(res.hasSignatureRules).toBe(true)
      expect(res.allRules).toHaveLength(5)
      expect(res.allRules.map((r) => r.sig_permission)).toEqual([
        'form_d.sign.surveyor',
        'form_d.sign.colliery_manager',
        'form_d.sign.project_agent',
        'form_d.sign.area_land_officer',
        'form_d.sign.area_finance_manager',
      ])
      // In DRAFTING, only Surveyor is required (totalRequired = 1)
      expect(res.totalRequired).toBe(1)
    })

    it('resolves Attestation Form with 2 internal ECL authorities in Area stage', async () => {
      const repo = createMockRepo()
      const resolver = new DocumentSignatureRequirementResolver(repo)

      const res = await resolver.resolve('ATTESTATION_FORM', [], WORKFLOW_STAGE.AREA_VETTING)
      expect(res.hasSignatureRules).toBe(true)
      expect(res.allRules).toHaveLength(2)
      expect(res.allRules.map((r) => r.sig_permission)).toEqual([
        'attestation_form.sign.area_land_officer',
        'attestation_form.sign.area_gm',
      ])
      // In AREA_VETTING, both Area Land Officer and Area GM are required (totalRequired = 2)
      expect(res.totalRequired).toBe(2)
    })
  })
})
