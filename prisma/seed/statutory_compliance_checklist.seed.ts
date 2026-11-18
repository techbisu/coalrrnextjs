import type { PrismaClient } from '@/lib/generated/prisma/client'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export async function seedStatutoryComplianceChecklist(db: PrismaClient) {
  console.log('🌱 Seeding statutory checklist_requirement_rule for M7 (R&R), M6 (PAF), M10 (Employment)...')

  // 1. Ensure master.app_modules entries exist
  const modulesToEnsure = [
    { module_code: MODULE_CODES.EMPLOYMENT_APP, name: 'Employment Application Verification', desc: 'M10 Land loser employment verification and appointment' },
    { module_code: MODULE_CODES.RNR_PAYROLL, name: 'Rehabilitation & Resettlement Payroll', desc: 'M7 R&R monetary entitlement and resettlement award' },
    { module_code: MODULE_CODES.PAF_CENSUS, name: 'PAF Baseline Census Survey', desc: 'M6 Project Affected Families socio-economic baseline survey' },
  ]

  for (const mod of modulesToEnsure) {
    await db.app_modules.upsert({
      where: { module_code: mod.module_code },
      update: { name: mod.name, is_active: true },
      create: {
        module_code: mod.module_code,
        name: mod.name,
        description: mod.desc,
        is_active: true,
        entry_by: 'system',
        updt_by: 'system',
      },
    })
  }

  // 2. Define canonical rules for M10 and M7
  const rules = [
    // ── Module 10: Employment Application ───────────────────────────────────
    {
      chk_code: 'EMP_CL_001',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Title & Land Ownership Verification',
      description: 'Verification of land ownership title records and revenue mutation against the acquisition gazette.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 10,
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
      chk_code: 'EMP_CL_002',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Two-Acre Land Loss Eligibility Affidavit',
      description: 'Affidavit establishing minimum 2.00 acres land loss threshold per CIL R&R policy employment eligibility.',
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
      chk_code: 'EMP_CL_003',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'One Job Per Family/PAN Undertaking',
      description: 'Statutory affidavit confirming no prior employment provided against this land parcel or family PAN (BR-1).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 30,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'one_job_pan_undertaking_verified', type: 'boolean', label: 'One job per family/PAN statutory compliance verified', required: true }
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_CL_004',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Scrutiny Committee Vetting Report',
      description: 'Joint Scrutiny Committee vetting report recommending candidate for appointment.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 40,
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
      chk_code: 'EMP_CL_005',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Apex Medical Fitness Certificate',
      description: 'Apex Medical Board fitness clearance certificate for colliery employment.',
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

    // ── Module 10: Statutory Generated Documents ────────────────────────────
    {
      chk_code: 'FORM_V',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-V: Statutory Nominee Employment Application',
      description: 'Statutory Nominee Employment Application for Land Losers (bio-data, land loss acreage, and family declarations).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 11,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['Draft', 'NomineePooled', 'OneJobPerPanCleared'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_V',
        document_code: 'FORM_V',
        stage_code: 'UNIT_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_v.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_VI',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-VI: Relationship Declaration & Witnesses',
      description: 'Statutory Relationship Declaration and Co-sharer Witness Undertaking for nominee appointment.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 12,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['Draft', 'NomineePooled', 'OneJobPerPanCleared'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_VI',
        document_code: 'FORM_VI',
        stage_code: 'UNIT_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_vi.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_B',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-B: Certificate of Possession of Land by Unit',
      description: 'Unit-level certificate confirming physical land possession and nominee entitlement.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 13,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['Draft', 'NomineePooled', 'OneJobPerPanCleared'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_B',
        document_code: 'FORM_B',
        stage_code: 'UNIT_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_b.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_C',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-C: Certificate of Relationship Verification / Personnel Scrutiny',
      description: 'Screening Committee recommendation report and relationship scrutiny by Unit/Area Personnel department.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 35,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['OneJobPerPanCleared', 'ScrutinyPassed', 'MedicalScheduled', 'MedicalPassed'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_C',
        document_code: 'FORM_C',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_c.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_VIII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-VIII: Land Utilisation Certificate / Employment Eligibility',
      description: 'R&R employment eligibility assessment and land utilisation certification.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 45,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['OneJobPerPanCleared', 'ScrutinyPassed', 'MedicalScheduled', 'MedicalPassed'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_VIII',
        document_code: 'FORM_VIII',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_viii.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'ATTESTATION_FORM',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Statutory Attestation & Verification Form',
      description: 'Candidate statutory attestation form for identity and character verification prior to final sanction.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 55,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['MedicalPassed', 'AppointmentLetterDrafted', 'DirectorPersonnelSanctioned', 'Appointed'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'ATTESTATION_FORM',
        document_code: 'ATTESTATION_FORM',
        stage_code: 'HQ_SANCTION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'attestation_form.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },

    // ── Module 7: R&R Payroll ──────────────────────────────────────────────
    {
      chk_code: 'RNR_CL_001',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'CIL Statutory Entitlement Floors Audit',
      description: 'Statutory audit verifying all PAF entitlements meet or exceed CIL R&R Policy / RFCTLARR Second Schedule minimum floors.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 10,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'statutory_floors_audited', type: 'boolean', label: 'Entitlement calculations meet or exceed CIL R&R policy minimum floors', required: true }
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_CL_002',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Joint Verification Sheet & Site Handover',
      description: 'Joint verification sheet signed by Colliery Manager, Revenue Inspector, and PAF head confirming site boundary.',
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
      chk_code: 'RNR_CL_003',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Vacating & Demolition Certificate',
      description: 'Field certificate confirming residential structure vacated, demolished, and unencumbered possession taken.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 30,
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
      chk_code: 'RNR_CL_004',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Anti-Duplication Ledger Clearance Undertaking',
      description: 'Statutory cross-check against public.disbursement_ledger verifying zero duplicate R&R allowance or resettlement plots (BR-2).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 40,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'anti_duplication_cleared', type: 'boolean', label: 'Zero duplicate R&R benefits confirmed against entitlement ledger', required: true }
        ],
      },
      inherit_from: null,
    },
  ]

  for (const rule of rules) {
    await db.checklist_requirement_rule.upsert({
      where: { chk_code: rule.chk_code },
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

  // 3. Reset show_if = null for PAF_CL_* rules so they are never filtered out during intake
  const pafRules = await db.checklist_requirement_rule.findMany({
    where: {
      module_code: MODULE_CODES.PAF_CENSUS,
      chk_code: { startsWith: 'PAF_CL_' },
    },
  })

  for (const pafRule of pafRules) {
    if (pafRule.show_if !== null) {
      await db.checklist_requirement_rule.update({
        where: { chk_id: pafRule.chk_id },
        data: {
          show_if: null as any,
          updt_by: 'system',
        },
      })
    }
  }

  console.log(`✅ Seeded 5 M10 and 4 M7 checklist rules; updated ${pafRules.length} PAF rules (show_if = null).`)
}
