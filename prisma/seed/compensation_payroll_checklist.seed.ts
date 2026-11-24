import type { PrismaClient } from '@/lib/generated/prisma/client'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export async function seedCompensationPayrollChecklist(db: PrismaClient) {
  console.log('🌱 Seeding checklist_requirement_rule [COMPENSATION_PAYROLL]...')

  // 1. Ensure master.app_modules entry exists
  await db.app_modules.upsert({
    where: { module_code: MODULE_CODES.COMPENSATION_PAYROLL },
    update: { name: 'Land Compensation Payroll', is_active: true },
    create: {
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      name: 'Land Compensation Payroll',
      description: 'M4 Land compensation payroll calculation and statutory awards',
      is_active: true,
      entry_by: 'system',
      updt_by: 'system',
    },
  })

  const rules = [
    {
      chk_code: 'COMP_PAYROLL_VALUATION_RECONCILED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Valuation Reconciliation Clearance',
      description: 'Verify compensation payroll line items total matches the payroll total award amount without discrepancy.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 10,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'valuation_reconciled', type: 'boolean', label: 'Line items match total award without discrepancy', required: true }
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'COMP_PAYROLL_ANTI_DUP_SIGNED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Anti-Duplication Certificate (4-Signature Ceremony)',
      description: 'Mandatory 4-signature anti-duplication affidavit signed by Surveyor, Land Dealing Official, Mine Manager, and Project Officer.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 20,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
      },
      inherit_from: null,
    },
    {
      chk_code: 'COMP_PAYROLL_PAN_VERIFIED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Payee PAN Verification & Deduplication',
      description: 'Verify valid Income Tax PAN last-4 and hash on all compensation payroll line items.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 30,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'pan_dedup_verified', type: 'boolean', label: 'Valid PAN last-4 and hash verified on all line items', required: true }
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Statutory Solatium & Multiplier Audit',
      description: 'Statutory solatium audit compliance (RFCTLARR 2013 100% solatium / CBA Act 1957 30% solatium and rural/urban market value multiplication factor).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 40,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'solatium_multiplier_verified', type: 'boolean', label: 'Statutory solatium and multiplier compliance audited', required: true }
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'COMP_PAYROLL_CMD_SANCTION_RECORD',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'CMD Administrative Sanction Order',
      description: 'Scanned copy of the CMD administrative sanction order approving the land compensation award.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 50,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
      },
      inherit_from: null,
    },

    // ── Module 4: Statutory Generated Documents ────────────────────────────
    {
      chk_code: 'FORM_XI',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'generated_document',
      title: 'Form-XI: Preliminary Land Compensation Award Statement',
      description: 'Preliminary land compensation award statement showing plot-wise valuation, market rate, solatium, and payee compensation breakdown.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 15,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['Drafting', 'UnitSubmitted'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XI',
        document_code: 'FORM_XI',
        stage_code: 'UNIT_STAGE',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_xi.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XII',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'generated_document',
      title: 'Form-XII: Public Notice of Award',
      description: 'Statutory public notice issued to awardees for claim submission and disbursement notice.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 25,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AreaVetting', 'HQ_VETTING', 'HqVetting'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XII',
        document_code: 'FORM_XII',
        stage_code: 'AREA_STAGE',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_xii.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_D',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'generated_document',
      title: 'Form-D: Compensation Disbursement Register',
      description: 'Permanent Form-D statutory compensation and R&R register and disbursement ledger.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 45,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['DirectorConsent', 'DIRECTOR_CONSENT', 'CmdSanction', 'CMD_SANCTION', 'AwardPublished', 'AWARD_PUBLISHED'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_D',
        document_code: 'FORM_D',
        stage_code: 'HQ_DISBURSEMENT',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_d.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
  ]

  for (const rule of rules) {
    await db.checklist_requirement_rule.upsert({
      where: {
        module_code_chk_code: {
          module_code: rule.module_code,
          chk_code: rule.chk_code,
        },
      },
      update: {
        module_code: rule.module_code,
        title: rule.title,
        description: rule.description,
        requirement_type: rule.requirement_type,
        input_schema: rule.input_schema as any,
        is_mandatory: rule.is_mandatory,
        min_responses_required: rule.min_responses_required,
        display_order: rule.display_order,
        show_if: rule.show_if as any,
        is_active: true,
        updt_by: 'system',
      },
      create: {
        chk_code: rule.chk_code,
        module_code: rule.module_code,
        requirement_type: rule.requirement_type,
        title: rule.title,
        description: rule.description,
        input_schema: rule.input_schema as any,
        is_mandatory: rule.is_mandatory,
        min_responses_required: rule.min_responses_required,
        display_order: rule.display_order,
        show_if: rule.show_if as any,
        is_active: true,
        entry_by: 'system',
        updt_by: 'system',
      },
    })
  }

  console.log('✅ Seeded 5 Module 4 compensation payroll checklist rules.')
}
