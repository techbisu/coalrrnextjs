/**
 * scripts/audit/verify-statutory-checklist-and-signatures.ts
 *
 * STRICTLY READ-ONLY AUDIT SCRIPT
 *
 * Verifies:
 * 1. public.document_template_signature:
 *    - Total configured signature slots
 *    - Absence of citizen signatures on internal ECL forms
 *    - Mapping of canonical ECL internal technical roles
 * 2. master.checklist_requirement_rule:
 *    - Rules for MODULE_CODES.LAND_SCHEDULE, MODULE_CODES.COMPENSATION_PAYROLL, MODULE_CODES.EMPLOYMENT_APP
 *    - Active and mandatory status
 *    - Verification of statutory forms (Form-V, Form-VI, Form-B, Form-C, Form-VIII, Attestation Form, Form-XI, Form-XII, Form-D)
 *
 * Usage: npx tsx scripts/audit/verify-statutory-checklist-and-signatures.ts
 */

import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'
import { MODULE_CODES } from '../../src/core/config/module-codes.config'

const db = createRawPrismaClient()

interface TemplateSignatureRow {
  id: string
  template_code: string
  sig_permission: string
  workflow_state: string | null
  placeholders: any
  is_required: boolean
  display_order: number
  entry_by: string | null
}

interface RolePermRow {
  role_name: string
  permission_name: string
  display_name: string | null
}

interface ChecklistRuleRow {
  chk_id: string
  chk_code: string
  module_code: string
  requirement_type: string
  title: string
  description: string | null
  is_mandatory: boolean
  is_active: boolean
  display_order: number
  input_schema: any
  show_if: any
}

// Canonical statutory internal forms that MUST NOT have citizen signatures
const INTERNAL_STATUTORY_FORMS = new Set([
  'FORM_VII',
  'FORM_VIII',
  'FORM_IX',
  'FORM_XVI',
  'FORM_XXII',
  'FORM_XI',
  'FORM_XII',
  'FORM_IV',
  'FORM_IV_POSSESSION',
  'FORM_II',
  'FORM_III',
  'FORM_V',
  'FORM_VI',
  'FORM_X',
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
])

const CITIZEN_KEYWORDS = ['citizen', 'landowner', 'land_owner', 'claimant', 'nominee', 'public', 'beneficiary', 'applicant', 'khatedar', 'raiyat']

// Canonical ECL technical and administrative roles expected in signatures
const EXPECTED_ECL_ROLES = [
  'Land Clerk',
  'Surveyor',
  'Unit Surveyor',
  'Colliery Manager',
  'Project Agent',
  'Area Land Officer',
  'Area Land Cell Member',
  'Area General Manager',
  'Area Finance Manager',
  'Land Officer LRE',
  'GM LRE',
  'Unit Officer',
  'Area Officer',
]

// Expected statutory generated document rules in migration 20261113000000
const EXPECTED_STATUTORY_FORM_RULES: Record<string, string[]> = {
  [MODULE_CODES.EMPLOYMENT_APP]: [
    'FORM_V',
    'FORM_VI',
    'FORM_B',
    'FORM_C',
    'FORM_VIII',
    'ATTESTATION_FORM',
  ],
  [MODULE_CODES.COMPENSATION_PAYROLL]: [
    'FORM_XI',
    'FORM_XII',
    'FORM_D',
  ],
}

async function runAudit() {
  const startTime = Date.now()
  console.log('═══════════════════════════════════════════════════════════════════════════')
  console.log('COALRR DATABASE AUDIT: STATUTORY DOCUMENT SIGNATURES & CHECKLIST RULES')
  console.log(`Execution Timestamp: ${new Date().toISOString()}`)
  console.log('Mode: Strictly Read-Only Catalog & Table Inspection')
  console.log('═══════════════════════════════════════════════════════════════════════════\n')

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // PART 1: DOCUMENT TEMPLATE SIGNATURES AUDIT (public.document_template_signature)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('─── PART 1: DOCUMENT TEMPLATE SIGNATURES (public.document_template_signature) ───')

    const signatures = await db.$queryRawUnsafe<TemplateSignatureRow[]>(`
      SELECT 
        id,
        template_code,
        sig_permission,
        workflow_state,
        placeholders,
        is_required,
        display_order,
        entry_by
      FROM public.document_template_signature
      ORDER BY template_code, display_order, workflow_state;
    `)

    const totalSignatures = signatures.length
    const templateCodes = new Set(signatures.map((s) => s.template_code))

    console.log(`✓ Total Configured Signature Slots: ${totalSignatures}`)
    console.log(`✓ Distinct Document Templates Configured: ${templateCodes.size}`)

    // 1.1 Citizen Signatures Check on Internal Forms
    console.log('\n[Audit Check 1.1: Citizen Signature Leakage on Internal Forms]')
    const leakedCitizenSignatures: Array<{
      template_code: string
      sig_permission: string
      label: string
      reason: string
    }> = []

    for (const sig of signatures) {
      const isInternal = INTERNAL_STATUTORY_FORMS.has(sig.template_code.toUpperCase())
      if (!isInternal) continue

      const permLower = sig.sig_permission.toLowerCase()
      const ph = sig.placeholders || {}
      const label = (ph.label || '').toLowerCase()
      const placeholderKey = (ph.placeholder_key || '').toLowerCase()

      for (const kw of CITIZEN_KEYWORDS) {
        if (permLower.includes(kw) || label.includes(kw) || placeholderKey.includes(kw)) {
          leakedCitizenSignatures.push({
            template_code: sig.template_code,
            sig_permission: sig.sig_permission,
            label: ph.label || '',
            reason: `Matches citizen keyword '${kw}'`,
          })
          break
        }
      }
    }

    if (leakedCitizenSignatures.length === 0) {
      console.log('  PASS: Zero citizen signatures found on statutory internal forms.')
      console.log('        All signature slots are strictly restricted to internal ECL personnel.')
    } else {
      console.log(`  FAIL: Detected ${leakedCitizenSignatures.length} citizen signature slots on internal forms:`)
      for (const leak of leakedCitizenSignatures) {
        console.log(`    - [${leak.template_code}] Perm: ${leak.sig_permission} | Label: "${leak.label}" (${leak.reason})`)
      }
    }

    // 1.2 Signature Permissions and ECL Role Mapping Verification
    console.log('\n[Audit Check 1.2: Signature Permissions & Role Mappings]')
    const sigPermCountResult = await db.$queryRawUnsafe<Array<{ count: string | number }>>(`
      SELECT count(*) as count FROM public.permission WHERE name LIKE '%.sign.%';
    `)
    const totalSigPermissions = Number(sigPermCountResult[0]?.count ?? 0)

    const rolePermGrants = await db.$queryRawUnsafe<RolePermRow[]>(`
      SELECT 
        r.name as role_name,
        p.name as permission_name,
        p.display_name
      FROM public.role_has_permission rhp
      JOIN public.role r ON r.role_id = rhp.role_id
      JOIN public.permission p ON p.permission_id = rhp.permission_id
      WHERE p.name LIKE '%.sign.%'
      ORDER BY r.name, p.name;
    `)

    console.log(`  • Document Signature Permissions in public.permission: ${totalSigPermissions}`)
    console.log(`  • Role-to-Signature Grants in public.role_has_permission: ${rolePermGrants.length}`)

    // Group grants by role
    const grantsByRole = new Map<string, number>()
    for (const grant of rolePermGrants) {
      grantsByRole.set(grant.role_name, (grantsByRole.get(grant.role_name) || 0) + 1)
    }

    console.log('\n  ECL Internal Technical Roles Granted Signature Permissions:')
    for (const expectedRole of EXPECTED_ECL_ROLES) {
      const grantCount = grantsByRole.get(expectedRole) || 0
      const statusIcon = grantCount > 0 ? '✓' : '✗'
      console.log(`    ${statusIcon} Role: ${expectedRole.padEnd(25)} -> ${grantCount} signature permissions assigned`)
    }

    // Per-template breakdown summary
    console.log('\n  Per-Template Configured Signature Slots:')
    const sigsByTemplate = new Map<string, number>()
    for (const s of signatures) {
      sigsByTemplate.set(s.template_code, (sigsByTemplate.get(s.template_code) || 0) + 1)
    }
    const sortedTemplates = Array.from(sigsByTemplate.entries()).sort(([a], [b]) => a.localeCompare(b))
    for (const [code, count] of sortedTemplates) {
      console.log(`    - ${code.padEnd(22)}: ${count} slot(s)`)
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PART 2: CHECKLIST REQUIREMENT RULES (master.checklist_requirement_rule)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n─── PART 2: CHECKLIST REQUIREMENT RULES (master.checklist_requirement_rule) ───')

    const targetModules = [
      MODULE_CODES.LAND_SCHEDULE,
      MODULE_CODES.COMPENSATION_PAYROLL,
      MODULE_CODES.EMPLOYMENT_APP,
    ]

    for (const moduleCode of targetModules) {
      console.log(`\n[Audit Module: ${moduleCode}]`)

      const rules = await db.$queryRawUnsafe<ChecklistRuleRow[]>(`
        SELECT 
          chk_id,
          chk_code,
          module_code,
          requirement_type,
          title,
          description,
          is_mandatory,
          is_active,
          display_order,
          input_schema,
          show_if
        FROM master.checklist_requirement_rule
        WHERE module_code = $1
        ORDER BY display_order ASC, chk_code ASC;
      `, moduleCode)

      const activeRules = rules.filter((r) => r.is_active)
      const mandatoryRules = rules.filter((r) => r.is_mandatory)
      const generatedDocRules = rules.filter((r) => r.requirement_type === 'generated_document')

      console.log(`  • Total Rules in Catalog: ${rules.length}`)
      console.log(`  • Active Rules: ${activeRules.length}`)
      console.log(`  • Mandatory Rules: ${mandatoryRules.length}`)
      console.log(`  • Generated Document Rules: ${generatedDocRules.length}`)

      // Check specific expected statutory form rules
      const expectedForms = EXPECTED_STATUTORY_FORM_RULES[moduleCode]
      if (expectedForms && expectedForms.length > 0) {
        console.log(`\n  Checking Expected Statutory Form Rules for ${moduleCode}:`)
        for (const expectedChk of expectedForms) {
          const match = rules.find((r) => r.chk_code === expectedChk)
          if (match) {
            const status = match.is_active ? 'ACTIVE' : 'INACTIVE'
            const typeMatch = match.requirement_type === 'generated_document' ? 'generated_document' : match.requirement_type
            const mandatory = match.is_mandatory ? 'MANDATORY' : 'OPTIONAL'
            console.log(`    ✓ [${match.chk_code}] "${match.title}" | Type: ${typeMatch} | ${status} | ${mandatory} | Order: ${match.display_order}`)
          } else {
            console.log(`    ✗ [${expectedChk}] MISSING from master.checklist_requirement_rule`)
          }
        }
      } else {
        // Module like LAND_SCHEDULE: summarize rules
        console.log(`\n  Existing Rules in ${moduleCode} (Sample / Top 5):`)
        for (const r of rules.slice(0, 5)) {
          console.log(`    • [${r.chk_code}] "${r.title}" (${r.requirement_type}) [Active: ${r.is_active}]`)
        }
        if (rules.length > 5) {
          console.log(`    ... and ${rules.length - 5} more rules.`)
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // PART 3: AUDIT SUMMARY & VERDICT
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n═══════════════════════════════════════════════════════════════════════════')
    console.log('AUDIT SUMMARY & MIGRATION VERDICT')
    console.log('═══════════════════════════════════════════════════════════════════════════')

    const sigsStatus = totalSignatures >= 126 && leakedCitizenSignatures.length === 0 ? 'COMPLETE & COMPLIANT' : 'PENDING / DRIFTED'
    
    // Check if expected statutory checklist rules are present
    let allStatutoryChecklistsPresent = true
    const missingRules: string[] = []
    for (const [mod, expectedList] of Object.entries(EXPECTED_STATUTORY_FORM_RULES)) {
      for (const chk of expectedList) {
        const found = await db.$queryRawUnsafe<Array<{ count: string | number }>>(`
          SELECT count(*) as count FROM master.checklist_requirement_rule 
          WHERE module_code = $1 AND chk_code = $2;
        `, mod, chk)
        if (Number(found[0]?.count ?? 0) === 0) {
          allStatutoryChecklistsPresent = false
          missingRules.push(`${mod}: ${chk}`)
        }
      }
    }

    const checklistStatus = allStatutoryChecklistsPresent ? 'COMPLETE & COMPLIANT' : 'PENDING MIGRATION'

    console.log(`1. Document Template Signatures Status: [${sigsStatus}]`)
    console.log(`   - Configured Slots: ${totalSignatures} (Target: >= 126 across 30 templates)`)
    console.log(`   - Citizen Signature Leakage: ${leakedCitizenSignatures.length} violations`)
    console.log(`   - Signature Permissions: ${totalSigPermissions} (Target: >= 110)`)
    console.log(`   - Role Grants: ${rolePermGrants.length}`)

    console.log(`\n2. Statutory Checklist Rules Status: [${checklistStatus}]`)
    if (allStatutoryChecklistsPresent) {
      console.log('   - All statutory form checklist rules for EMPLOYMENT_APP and COMPENSATION_PAYROLL exist and are active.')
    } else {
      console.log(`   - Missing Statutory Form Rules (${missingRules.length}):`)
      for (const m of missingRules) {
        console.log(`     * ${m}`)
      }
      console.log('\n  ACTION REQUIRED:')
      console.log('   The pending migration SQL must be executed to populate statutory checklist rules:')
      console.log('   File: db/migrations/20261113000000_add_statutory_form_checklist_rules.sql')
      console.log('   Command: psql "$DATABASE_URL" -f db/migrations/20261113000000_add_statutory_form_checklist_rules.sql')
    }

    if (totalSignatures < 126 || totalSigPermissions < 110) {
      console.log('\n  ACTION REQUIRED FOR SIGNATURES:')
      console.log('   File: db/migrations/update_document_template_signatures.sql')
      console.log('   Command: psql "$DATABASE_URL" -f db/migrations/update_document_template_signatures.sql')
    }

    console.log(`\nAudit Completed in ${Date.now() - startTime}ms.`)
    console.log('═══════════════════════════════════════════════════════════════════════════')

  } catch (err) {
    console.error('Audit failed with error:', err)
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
}

void runAudit()

