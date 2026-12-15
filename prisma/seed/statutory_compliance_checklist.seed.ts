import type { PrismaClient } from '@/lib/generated/prisma/client'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export async function seedStatutoryComplianceChecklist(db: PrismaClient) {
  console.log('🌱 Seeding statutory checklist_requirement_rule for M7 (R&R), M6 (PAF), M10 (Employment)...')

  // 1. Ensure master.app_modules entries exist
  const modulesToEnsure = [
    { module_code: MODULE_CODES.LAND_SCHEDULE, name: 'Land Acquisition Proposals & Schedules', desc: 'M2 Land Acquisition and Stage-wise Statutory Notifications' },
    { module_code: MODULE_CODES.POSSESSION, name: 'Physical Land Possession Management', desc: 'M5 Physical Handover, Mouza Verification and Boundary Fencing' },
    { module_code: MODULE_CODES.PAF_CENSUS, name: 'PAF Baseline Census Survey', desc: 'M6 Project Affected Families socio-economic baseline survey' },
    { module_code: MODULE_CODES.COMPENSATION_PAYROLL, name: 'Land Compensation Payroll', desc: 'M4 Land compensation award generation and disbursement lines' },
    { module_code: MODULE_CODES.RNR_PAYROLL, name: 'Rehabilitation & Resettlement Payroll', desc: 'M7 R&R monetary entitlement and resettlement award' },
    { module_code: MODULE_CODES.RNR_COLONY, name: 'Resettlement Colony', desc: 'M10 Resettlement colony planning, civic amenities certification, and displaced PAF plot allotment' },
    { module_code: MODULE_CODES.EMPLOYMENT_APP, name: 'Employment Application Verification', desc: 'M10 Land loser employment verification and appointment' },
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

    // ── Module 10: Statutory Documents (Manual Upload) ──────────────────────
    // Form-V and Form-VI are manually signed by nominee → scanned PDF upload
    {
      chk_code: 'FORM_V',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Form-V: Statutory Nominee Employment Application',
      description: 'Statutory Nominee Employment Application for Land Losers (bio-data, land loss acreage, and family declarations). Manually signed by nominee, scanned PDF uploaded.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 11,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        upload_instructions: 'Print Form-V, have nominee sign physically, scan as PDF, and upload here.',
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_VI',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Form-VI: Relationship Declaration & Witnesses',
      description: 'Statutory Relationship Declaration and Co-sharer Witness Undertaking for nominee appointment. Manually signed by nominee and witnesses, scanned PDF uploaded.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 12,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        upload_instructions: 'Print Form-VI, have nominee and witnesses sign physically, scan as PDF, and upload here.',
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
      show_if: null,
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
      show_if: null,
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
      show_if: null,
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
      show_if: null,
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
    {
      chk_code: 'FORM_XVI',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XVI: Five-Point Land Condition Certificate',
      description: 'Unit-level certificate certifying five critical statutory land conditions prior to acquisition and employment nomination.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 14,
      show_if: null,
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XVI',
        document_code: 'FORM_XVI',
        stage_code: 'UNIT_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'NOMINEE_INDEMNITY_BOND',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Nominee Indemnity Bond Undertaking',
      description: 'Statutory indemnity undertaking protecting ECL against any future third-party claims or dispute on offered land.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 15,
      show_if: null,
      input_schema: {
        type: 'generated_document',
        template_code: 'NOMINEE_INDEMNITY_BOND',
        document_code: 'NOMINEE_INDEMNITY_BOND',
        stage_code: 'HQ_SANCTION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_VII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-VII: Joint Reconciliation Certificate (Anti-Duplication)',
      description: 'Boundary and ownership anti-duplication reconciliation certificate between adjacent collieries/areas.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 36,
      show_if: null,
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_VII',
        document_code: 'FORM_VII',
        stage_code: 'UNIT_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_IX',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-IX: Area Exhaustion Tracking Sheet (Circular 984)',
      description: 'Tracks involvement of land chunk and assets in current vs past employment/compensation awards (Circular No: ECL/CMD/LRE/GM/984).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 37,
      show_if: null,
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_IX',
        document_code: 'FORM_IX',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_X',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-X: Employment Quota Tracking Sheet (Circular 983)',
      description: 'Details of employments provided earlier for an approved chunk of land with reference to specific proposal (Circular No: ECL/CMD/LRE/GM/983).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 38,
      show_if: null,
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_X',
        document_code: 'FORM_X',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XI',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XI: Composite Summary Sheet of Land Offered',
      description: '36-column comprehensive land summary table covering landowner shares, past offered areas, and balance acreage.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 39,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XI',
        document_code: 'FORM_XI',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XII: Quantum-Wise Land Offered Sheet',
      description: 'Aggregation of acreage contributed per landowner across CBA, LA, and Direct Purchase modes.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 40,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XII',
        document_code: 'FORM_XII',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XIII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XIII: 18-Point Proforma Recommendation of Area Land Cell Committee',
      description: '18 statutory recommendation items of the Area Land Cell Committee forwarding nominee proposal to HQ.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 41,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XIII',
        document_code: 'FORM_XIII',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XV',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XV: Field Verification Report by Area Officials',
      description: 'Field inspection and 13-year non-encumbrance title search report vetted by Area team.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 42,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XV',
        document_code: 'FORM_XV',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XVA',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XVA: On-the-Spot Declaration by Landowner',
      description: 'On-the-spot declaration by team of Area officials after field verification regarding relationship of landowner and nominee.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 43,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XVA',
        document_code: 'FORM_XVA',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XXI',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XXI: Certificate for Verification of Originals',
      description: 'Certificate of Area Land Dealing Officer (ALDO) verifying original deeds, RoRs, relationship, caste, and birth certificates.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 44,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXI',
        document_code: 'FORM_XXI',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XVII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XVII: Certificate for Compliance of Conditions',
      description: 'Certificate for compliance of conditions mentioned in the approval of conditional employment (DGMS safety distance verification).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 46,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['AREA_VERIFICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XVII',
        document_code: 'FORM_XVII',
        stage_code: 'AREA_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XVIII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XVIII: Certificate for Government Patta Land Employment',
      description: 'Certificate for processing employment proposals involving Government land on which Pattas have been issued.',
      is_mandatory: false,
      min_responses_required: 1,
      display_order: 47,
      show_if: {
        or: [
          { op: 'eq', field: 'has_patta_land', value: true },
          { op: 'eq', field: 'pool_has_patta_land', value: true },
        ],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XVIII',
        document_code: 'FORM_XVIII',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XIX',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XIX: Affidavit by Patta-Holder',
      description: 'Statutory affidavit by patta-holder relinquishing tenancy rights for employment nomination.',
      is_mandatory: false,
      min_responses_required: 1,
      display_order: 48,
      show_if: {
        or: [
          { op: 'eq', field: 'has_patta_land', value: true },
          { op: 'eq', field: 'pool_has_patta_land', value: true },
        ],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XIX',
        document_code: 'FORM_XIX',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XX',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XX: Agreement with Patta-Holder',
      description: 'Statutory bilateral agreement executed with Government Patta-holder regarding relinquishment.',
      is_mandatory: false,
      min_responses_required: 1,
      display_order: 49,
      show_if: {
        or: [
          { op: 'eq', field: 'has_patta_land', value: true },
          { op: 'eq', field: 'pool_has_patta_land', value: true },
        ],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XX',
        document_code: 'FORM_XX',
        stage_code: 'AREA_SCRUTINY',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XXII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XXII: Area Land Cell Clearance & Baseline Deviation Report',
      description: 'Area land clearance and statutory vetting certificate required before submission to HQ (Project Master baseline deviation check).',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 56,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['HQ_SCREENING'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXII',
        document_code: 'FORM_XXII',
        stage_code: 'HQ_SCREENING',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XXIII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XXIII: Report of Counseling for Female Nominee',
      description: 'Mandatory counselling report for female nominees per CIL R&R policy (BR-11). Generated and digitally signed in HQ_SANCTION stage.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 57,
      show_if: {
        op: 'eq',
        field: 'nominee_gender',
        value: 'F'
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXIII',
        document_code: 'FORM_XXIII',
        stage_code: 'HQ_SANCTION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'form_xxiii.generate' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XXIV',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XXIV: Agreement under Sec. 14(1) of the CBA Act',
      description: 'Statutory agreement between ECL and affected landowner electing CIL R&R Policy benefits and peaceful handover under Sec 14(1) of CBA Act 1957.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 58,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['HQ_SCREENING'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXIV',
        document_code: 'FORM_XXIV',
        stage_code: 'HQ_SCREENING',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XIV',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'generated_document',
      title: 'Form-XIV: Synopsis / Gist of Employment Proposed Against Land',
      description: 'Prescribed format for 21-day statutory public notification on official ECL website.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 60,
      show_if: {
        op: 'in',
        field: 'current_state',
        value: ['WEBSITE_PUBLICATION'],
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XIV',
        document_code: 'FORM_XIV',
        stage_code: 'WEBSITE_PUBLICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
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

    // Colony Checklist (RNR_COLONY) - CL-3 equivalent for colony rehab proposal approval flow
    {
      chk_code: 'RNR_COL_001',
      module_code: MODULE_CODES.RNR_COLONY,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Census Report & PAF Entitlement Verification',
      description: 'Verified census report confirming PAF family details, land loss particulars, and entitlement baseline per CIL R&R Policy.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 50,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'census_report_ref', type: 'text', label: 'Census report reference', required: true },
          { name: 'land_loss_acreage', type: 'number', label: 'Land loss acreage verified', required: true }        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_COL_002',
      module_code: MODULE_CODES.RNR_COLONY,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Site-Area & Plot-Particulars Declaration',
      description: 'Declaration of site-area measurements and plot-area particulars for colony rehabilitation site, including boundary descriptions and area calculations.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 60,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'site_area_sqm', type: 'number', label: 'Site area in sqm', required: true },
          { name: 'plot_area_sqm', type: 'number', label: 'Plot area in sqm', required: true },
          { name: 'boundary_description', type: 'textarea', label: 'Boundary description', required: true }        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_COL_003',
      module_code: MODULE_CODES.RNR_COLONY,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Valuation Basis & Deviations/Relaxations Report',
      description: 'Valuation basis document establishing land value, plus any claimed deviations or relaxations from statutory valuation standards with justification.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 70,
      show_if: null,
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'valuation_basis', type: 'text', label: 'Valuation basis reference', required: true },
          { name: 'deviations_relaxations', type: 'textarea', label: 'Deviations/relaxations with justification', required: true }        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_COL_004',
      module_code: MODULE_CODES.RNR_COLONY,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Colony Rehabilitation Commencement Clearance',
      description: 'Statutory clearance confirming all CL-3 annexures are verified complete and colony rehab proposal may proceed to next workflow stage.',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 80,
      show_if: null,
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        form_fields: [
          { name: 'cl3_complete', type: 'boolean', label: 'Checklist CL-3 verified complete', required: true }        ]
      },
      inherit_from: null,
    },

    // ── 33 Genuine Manual Statutory Checklist Requirement Rules (Migration M94) ──
    // Module 2: Land Acquisition (LAND_SCHEDULE)
    {
      chk_code: 'CBA_SEC_7_BOARD_APPROVAL',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Corporate Board Approval for Section 7(1)',
      description: 'A copy of the Corporate Board approval for Section 7(1) notification under CBA (A&D) Act 1957.',
      local_vernacular: 'बोर्ड के अनुमोदन की एक प्रति',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 119,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'statutory_stage', value: 'SECTION_7' }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'board_resolution_no', type: 'text', required: true },
          { name: 'board_meeting_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'CBA_SEC_7_PROSPECTING_EXTENSION',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Prospecting Time Extension Notification',
      description: 'If the prospecting time is extended, then the notification indicating the same must be submitted.',
      local_vernacular: 'यदि पूर्वेक्षण (prospecting) का समय बढ़ाया गया है, तो उसी को इंगित करने वाली अधिसूचना भी प्रस्तुत की जा सकती है।',
      is_mandatory: false,
      min_responses_required: 1,
      display_order: 123,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'is_prospecting_extended', value: true }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'extension_gazette_ref', type: 'text', required: true },
          { name: 'extended_validity_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'CBA_SEC_7_RF_4000_PLAN',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Detailed Revenue Plan at RF 1:4000 Scale (Section 7)',
      description: 'Detailed plan as per revenue records with schedule showing total area for Section 7(1), with Section 4(1) area clearly indicated in different colour (RF 1:4000 scale, 5 physical copies dispatched).',
      local_vernacular: 'राजस्व अभिलेखों के अनुसार विस्तृत योजना और अनुसूची, जिसमें धारा 7(1) के तहत अधिसूचित किए जाने वाले कुल क्षेत्र को दर्शाया गया हो, जिसमें धारा 4(1) के तहत अधिसूचित क्षेत्र को भी अलग रंग में स्पष्ट रूप से इंगित किया जाना चाहिए। योजना का पैमाना RF 1:4000 (1 सेमी = 40 मीटर) होगा। (योजना की पांच प्रतियां भौतिक रूप में भेजी जानी हैं)',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 124,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'statutory_stage', value: 'SECTION_7' }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf', 'dwg'],
        max_size_mb: 50,
        form_fields: [
          { name: 'plan_drawing_no', type: 'text', required: true },
          { name: 'physical_copies_dispatched', type: 'boolean', required: true },
          { name: 'scale_confirmed', type: 'boolean', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'CBA_SEC_9_RF_4000_PLAN',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Detailed Revenue Plan at RF 1:4000 Scale (Section 9)',
      description: 'Detailed plan as per revenue records with schedule showing total area to be notified under section 9(1), in which the area notified under section 7(1) is clearly indicated in different color (RF 1:4000 scale).',
      local_vernacular: 'धारा 9(1) के तहत अधिसूचित किए जाने वाले कुल क्षेत्र को दर्शाने वाली अनुसूची के साथ राजस्व रिकॉर्ड के अनुसार विस्तृत योजना, जिसमें धारा 7(1) के तहत अधिसूचित क्षेत्र को भी अलग-अलग रंग में स्पष्ट रूप से दर्शाया जाना चाहिए। योजना का पैमाना आरएफ 1: 4000 स्केल (1 सेमी = 40 मीटर) होगा।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 136,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'statutory_stage', value: 'SECTION_9' }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf', 'dwg'],
        max_size_mb: 50,
        form_fields: [
          { name: 'plan_drawing_no', type: 'text', required: true },
          { name: 'sec9_area_acres', type: 'number', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'CBA_SEC_11_NEWSPAPER_NOTICES',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Section 11 Newspaper Publication Clippings',
      description: 'Copy of notices regarding content of Notification u/s 11 along with schedule of land as published on company website and in two newspapers (one English daily and one local vernacular).',
      local_vernacular: 'कंपनी की वेबसाइट पर और दो समाचार पत्रों में, एक अच्छी तरह से प्रसारित अंग्रेजी दैनिक और एक अच्छी तरह से प्रसारित स्थानीय भाषा में प्रकाशित धारा 9 के तहत अधिसूचित भूमि की अनुसूची के साथ धारा 11 के तहत अधिसूचना की सामग्री के संबंध में नोटिस की प्रति अपलोड करें।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 140,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'eq', field: 'statutory_stage', value: 'SECTION_11' }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf', 'image/png', 'image/jpeg'],
        max_size_mb: 25,
        form_fields: [
          { name: 'english_newspaper_name', type: 'text', required: true },
          { name: 'vernacular_newspaper_name', type: 'text', required: true },
          { name: 'publication_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RFCTLARR_TENANCY_RATE_EVIDENCE',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Tenancy Land Compensation Rate Evidence (RFCTLARR)',
      description: 'Documents to substantiate rates of compensation of Tenancy land like agreements with landowners, previous settlement minutes, or Government certified market value.',
      local_vernacular: 'किरायेदारी (Tenancy) भूमि के मुआवजे की दरों को प्रमाणित करने वाले दस्तावेज जैसे भूस्वामियों के साथ समझौते की प्रतियां/मुआवजे का पिछला निपटान, भूस्वामियों के साथ बैठक का कार्यवृत्त, वर्तमान भूमि या भूमि के कब्जे के कालानुक्रमिक रूप से निकटतम पिछले मामले के लिए सरकार द्वारा प्रमाणित बाजार मूल्य आदि।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 79,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 2 },
          { op: 'eq', field: 'has_tenancy_land', value: true }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'rate_per_decimal', type: 'number', required: true },
          { name: 'source_document_ref', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RFCTLARR_GOVT_RATE_EVIDENCE',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Government / Patta Land Compensation Rate Evidence',
      description: 'Documents to substantiate rates of compensation of Government land/ Patta Land like Government certified market value or demand of District Authority.',
      local_vernacular: 'सरकारी भूमि/पट्टा भूमि के मुआवजे की दरों को प्रमाणित करने वाले दस्तावेज जैसे सरकार द्वारा प्रमाणित बाजार मूल्य की प्रति/जिला प्राधिकरण की मांग आदि।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 80,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 2 },
          { op: 'eq', field: 'has_government_or_patta_land', value: true }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'district_authority_demand_ref', type: 'text', required: true },
          { name: 'demand_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RFCTLARR_FOREST_RATE_EVIDENCE',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Forest Land Compensation Rate Evidence',
      description: 'Documents to substantiate rates of compensation of Forest land like copies of demands of State Forest department (CA & NPV).',
      local_vernacular: 'वन भूमि के मुआवजे की दरों को प्रमाणित करने वाले दस्तावेज जैसे राज्य वन विभाग की मांग की प्रतियां आदि।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 81,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 2 },
          { op: 'eq', field: 'has_forest_land', value: true }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'forest_dept_demand_ref', type: 'text', required: true },
          { name: 'ca_npv_amount', type: 'number', required: true }
        ]
      },
      inherit_from: null,
    },

    // FORM_XXII — Area Land Cell Clearance & Baseline Deviation Report (Land Acquisition, Area Level)
    {
      chk_code: 'FORM_XXII_CBA',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'generated_document',
      title: 'Form-XXII: Area Land Cell Clearance & Baseline Deviation Report (CBA)',
      description: 'Area land clearance and statutory vetting certificate required before submission to HQ (Project Master baseline deviation check) — CBA mode.',
      local_vernacular: 'क्षेत्र भूमि सेल मंजूरी एवं बेसलाइन विचलन रिपोर्ट',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 141,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 1 },
          { op: 'in', field: 'current_state', value: ['AREA_VERIFICATION', 'AREA_VETTING', 'CBA_AREA_VERIFICATION'] }
        ]
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXII',
        document_code: 'FORM_XXII',
        stage_code: 'AREA_VETTING',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'proposal.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XXII_DP',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'generated_document',
      title: 'Form-XXII: Area Land Cell Clearance & Baseline Deviation Report (DP)',
      description: 'Area land clearance and statutory vetting certificate required before submission to HQ — Direct Purchase mode.',
      local_vernacular: 'क्षेत्र भूमि सेल मंजूरी एवं बेसलाइन विचलन रिपोर्ट (सीधा क्रय)',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 142,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 3 },
          { op: 'in', field: 'current_state', value: ['AREA_VERIFICATION', 'AREA_VETTING', 'DP_AREA_VERIFICATION'] }
        ]
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXII',
        document_code: 'FORM_XXII',
        stage_code: 'AREA_VETTING',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'proposal.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },
    {
      chk_code: 'FORM_XXII_RFCTLARR',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'generated_document',
      title: 'Form-XXII: Area Land Cell Clearance & Baseline Deviation Report (RFCTLARR)',
      description: 'Area land clearance and statutory vetting certificate required before submission to HQ — RFCTLARR mode.',
      local_vernacular: 'क्षेत्र भूमि सेल मंजूरी एवं बेसलाइन विचलन रिपोर्ट (आरएफसीटीएलएआरआर)',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 143,
      show_if: {
        and: [
          { op: 'eq', field: 'acq_mode_id', value: 2 },
          { op: 'in', field: 'current_state', value: ['AREA_VERIFICATION', 'AREA_VETTING', 'RFCTLARR_AREA_VERIFICATION'] }
        ]
      },
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_XXII',
        document_code: 'FORM_XXII',
        stage_code: 'AREA_VETTING',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        review_required: false,
        signature_required: true,
        generation_required: true,
        completion_steps: [
          { type: 'GENERATE', permission: 'proposal.edit' },
          { type: 'SIGN' },
        ],
      },
      inherit_from: null,
    },

    // Module 5: Physical Land Possession (POSSESSION) - Canonical 8 CBA Possession Verification Checklist
    {
      chk_code: 'POSSESSION_CBA_CHK_01',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Ownership & Notification Schedule Verified',
      description: 'Verification of land ownership, revenue records, and notification schedule against project boundary.',
      local_vernacular: 'स्वामित्व एवं अधिसूचना अनुसूची का सत्यापन पूर्ण',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 1,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        stage_code: 'OPERATIONAL',
        attestation_role: 'Area Land Officer',
        form_fields: [
          { name: 'ownership_schedule_verified', type: 'boolean', label: 'Land ownership, revenue records, and notification schedule verified against project boundary', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_02',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Section 11 Gazette Publication Verified',
      description: 'Verification of Central Government Section 11 statutory gazette declaration published and on record.',
      local_vernacular: 'धारा 11 राजपत्र प्रकाशन का सत्यापन',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 2,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        stage_code: 'OPERATIONAL',
        machine_verified: true,
        fact_key: 's11_notified',
        attestation_role: 'System (machine-verified)',
        form_fields: [
          { name: 's11_gazette_verified', type: 'boolean', label: 'Section 11 gazette notification published and on record', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_03',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Plot-wise Boundary & Area Reconciliation Verified',
      description: 'Verification that plot boundaries, demarcated pillars, and verified area reconcile with revenue records.',
      local_vernacular: 'भूखंड-वार सीमा एवं क्षेत्रफल समाधान का सत्यापन',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 3,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        stage_code: 'OPERATIONAL',
        attestation_role: 'Surveyor',
        form_fields: [
          { name: 'boundary_reconciled', type: 'boolean', label: 'Plot boundaries and demarcated pillars reconciled', required: true },
          { name: 'plot_count', type: 'number', label: 'Total Reconciled Plots', required: true },
          { name: 'verified_acres', type: 'number', label: 'Total Verified Area (Acres)', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_04',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Form-II Land Use Certificate Generated & Signed',
      description: 'Form-II Land Use Certificate generated, approved, and signed by authorized officer.',
      local_vernacular: 'प्रपत्र-II (भूमि उपयोग प्रमाण पत्र) तैयार एवं हस्ताक्षरित',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 4,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        stage_code: 'OPERATIONAL',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        machine_verified_optional_fact: 'is_form_ii_verified',
        attestation_role: 'Area Land Officer',
        form_fields: [
          { name: 'form_ii_certificate_ref', type: 'text', label: 'Form-II Certificate Reference', required: true },
          { name: 'form_ii_signed_date', type: 'date', label: 'Form-II Signature Date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_05',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'No Standing Encroachment / Eviction Clearance Verified',
      description: 'Certification that no active encroachments exist on target plots (encroachment count is 0).',
      local_vernacular: 'कोई स्थायी अतिक्रमण नहीं / बेदखली निकासी का सत्यापन',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 5,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        stage_code: 'OPERATIONAL',
        machine_verified: true,
        fact_key: 'no_active_encroachments',
        attestation_role: 'System (machine-verified)',
        form_fields: [
          { name: 'encroachment_clearance_verified', type: 'boolean', label: 'Target plots are free from standing encroachment / PP Act notices vacated', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_06',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Award Published & Form-III 21-Day Grievance Window Cleared',
      description: 'Compensation award published and mandatory statutory 21-day grievance window elapsed with zero pending objections.',
      local_vernacular: 'मुआवजा अधिनिर्णय प्रकाशित एवं प्रपत्र-III 21-दिवसीय शिकायत अवधि समाप्त',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 6,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        stage_code: 'OPERATIONAL',
        machine_verified: true,
        fact_key: 'is_form_iii_cleared',
        attestation_role: 'System (machine-verified)',
        form_fields: [
          { name: 'award_and_window_cleared', type: 'boolean', label: 'Award published, 21-day objection period elapsed, zero pending grievances', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_07',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'PAF Compensation / R&R Disbursement Readiness Verified',
      description: 'Verification of compensation payment / R&R entitlement readiness for affected families.',
      local_vernacular: 'परियोजना प्रभावित परिवार मुआवजा / पुनर्वास एवं पुनःस्थापन संवितरण तत्परता सत्यापित',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 7,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        stage_code: 'OPERATIONAL',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        attestation_role: 'Area Land Officer',
        form_fields: [
          { name: 'treasury_ref_no', type: 'text', label: 'Treasury Reference / Account No', required: false },
          { name: 'payroll_batch_id', type: 'text', label: 'Payroll Batch Reference', required: false }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'POSSESSION_CBA_CHK_08',
      module_code: MODULE_CODES.POSSESSION,
      requirement_type: 'BOOLEAN_DECLARATION',
      title: 'Site Handover Team, Survey Instruments & Notices Mobilized',
      description: 'Handover field team briefed, registered mobile survey devices verified, and prior notices served.',
      local_vernacular: 'साइट हैंडओवर टीम, सर्वेक्षण उपकरण एवं नोटिस जुटाए गए',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 8,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'BOOLEAN_DECLARATION',
        stage_code: 'OPERATIONAL',
        attestation_role: 'Area Land Officer',
        form_fields: [
          { name: 'handover_team_mobilized', type: 'boolean', label: 'Field handover team, instruments, and boundary pillars mobilized', required: true },
          { name: 'device_id', type: 'text', label: 'Registered Mobile Device ID', required: false },
          { name: 'team_lead_name', type: 'text', label: 'Field Team Lead Name', required: false }
        ]
      },
      inherit_from: null,
    },

    // Module 6: PAF Census & R&R Package (PAF_CENSUS)
    {
      chk_code: 'RNR_SURVEY_AGENCY_ORDER',
      module_code: MODULE_CODES.PAF_CENSUS,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'GM Order for PAF Socio-Economic Survey Agency/Committee',
      description: 'Details of the Agency/Committee framed by GM, which has carried out the socio-economic / demographic survey study.',
      local_vernacular: 'जीएम द्वारा गठित उस एजेंसी/समिति का विवरण, जिसने सामाजिक-आर्थिक/जनसांख्यिकीय सर्वेक्षण अध्ययन किया है।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 88,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'committee_order_no', type: 'text', required: true },
          { name: 'survey_commencement_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_REHAB_SITE_PR_COMPLIANCE',
      module_code: MODULE_CODES.PAF_CENSUS,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Rehabilitation Site Land PR Compliance Certification',
      description: 'Whether the land to be acquired for the Rehabilitation Site is within Provision of the approved Scheme/ Project report/ approval of the competent authority.',
      local_vernacular: 'क्या पुनर्वास स्थल के लिए अधिग्रहित की जाने वाली भूमि स्वीकृत योजना/परियोजना रिपोर्ट/सक्षम प्राधिकारी के अनुमोदन के प्रावधान के भीतर है',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 93,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'pr_chapter_reference', type: 'text', required: true },
          { name: 'rehab_site_mouza', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_ASSET_SOR_RATE_CHARTS',
      module_code: MODULE_CODES.PAF_CENSUS,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Approved State PWD SOR / Rate Charts for Asset Valuation',
      description: 'Document that furnishes authentic/ approved SOR/ Rate charts etc which have been considered for valuation of assets.',
      local_vernacular: 'दस्तावेज़ जो प्रामाणिक/स्वीकृत SOR/दर चार्ट आदि प्रस्तुत करता है जिन पर संपत्तियों के मूल्यांकन के लिए विचार किया गया है',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 104,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 35,
        form_fields: [
          { name: 'sor_year', type: 'number', required: true },
          { name: 'issuing_state_pwd_division', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_VILLAGE_SHIFTING_MOUZA_PLAN',
      module_code: MODULE_CODES.PAF_CENSUS,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Revenue Plan for Shifting Villages & Resettlement Colony',
      description: 'A revenue plan showing existing villages to be shifted and proposed rehabilitation site for the PAFs indicating land owned by ECL, Government Land, Patta land and land proposed to be acquired washed in different colors.',
      local_vernacular: 'मौजूदा गांवों को स्थानांतरित करने और PAFs के लिए प्रस्तावित पुनर्वास स्थल को दर्शाने वाला एक राजस्व मानचित्र, जिसमें ईसीएल के स्वामित्व वाली भूमि, सरकारी भूमि, पट्टा भूमि और अधिग्रहित की जाने वाली प्रस्तावित भूमि को अलग-अलग रंगों में दर्शाया गया है।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 110,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf', 'dwg'],
        max_size_mb: 50,
        form_fields: [
          { name: 'drawing_no', type: 'text', required: true },
          { name: 'rehab_area_acres', type: 'number', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'RNR_REHAB_VILLAGERS_CONSENT',
      module_code: MODULE_CODES.PAF_CENSUS,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Consent & Minutes of Villagers at Rehabilitation Site',
      description: 'Consent of landowners/villagers at and around the rehabilitation site (Attach minutes of meeting/ agreement etc.).',
      local_vernacular: 'पुनर्वास स्थल के आसपास के भूस्वामियों/ग्रामीणों की सहमति (बैठक का कार्यवृत्त/समझौता आदि संलग्न करें)',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 112,
      show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'meeting_date', type: 'date', required: true },
          { name: 'gram_panchayat_name', type: 'text', required: true },
          { name: 'attendees_count', type: 'number', required: true }
        ]
      },
      inherit_from: null,
    },

    // Module 4: Land Compensation Payroll (COMPENSATION_PAYROLL)
    {
      chk_code: 'COMP_PAYROLL_POSSESSION_SANCTION',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Competent Authority Sanction for Plot Possession',
      description: 'Approval of competent Authority for taking possession of specific plots included in compensation payroll.',
      local_vernacular: 'विशिष्ट भूखंडों पर कब्जा लेने के लिए सक्षम प्राधिकारी का अनुमोदन',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 144,
      show_if: { op: 'eq', field: 'module_code', value: 'COMPENSATION_PAYROLL' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'sanction_order_no', type: 'text', required: true },
          { name: 'sanction_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'COMP_PAYROLL_CBA_14_1_AGREEMENT',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'CBA Section 14(1) Villagers Settlement Agreement',
      description: 'Minutes of meetings/Agreements with villagers (Particularly important if the Compensation Payroll has been prepared under section 14(1) of CBA (A&D) Act 1957).',
      local_vernacular: 'ग्रामीणों के साथ बैठकों का कार्यवृत्त/समझौते (विशेष रूप से महत्वपूर्ण यदि मुआवजा पेरोल सीबीए (ए एंड डी) अधिनियम 1957 की धारा 14(1) के तहत तैयार किया गया है)',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 149,
      show_if: {
        and: [
          { op: 'eq', field: 'module_code', value: 'COMPENSATION_PAYROLL' },
          { op: 'eq', field: 'acq_mode_id', value: 1 }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'agreement_date', type: 'date', required: true },
          { name: 'village_name', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },

    // Module 7: Asset R&R Compensation (RNR_PAYROLL)
    {
      chk_code: 'ASSET_PAYROLL_POSSESSION_SANCTION',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Possession Sanction Order for Asset Plots',
      description: 'Approval of competent Authority for taking possession of specific plots with built structures.',
      local_vernacular: 'विशिष्ट भूखंडों पर कब्जा लेने के लिए सक्षम प्राधिकारी का अनुमोदन',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 154,
      show_if: { op: 'eq', field: 'module_code', value: 'RNR_PAYROLL' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'possession_sanction_ref', type: 'text', required: true },
          { name: 'sanction_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'ASSET_PAYROLL_APPROVED_PWD_RATES',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Approved PWD / Land Acquisition Valuation Rates',
      description: 'Copy of the documents showing the rates as per the PWD/ LA Method that has been approved in the R&R package and has been considered for preparation of payroll.',
      local_vernacular: 'पीडब्ल्यूडी (PWD)/एलए (LA) विधि के अनुसार दरों को दर्शाने वाले दस्तावेजों की प्रति जो R&R पैकेज में अनुमोदित की गई है और पेरोल तैयार करने के लिए विचार की गई है',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 160,
      show_if: { op: 'eq', field: 'module_code', value: 'RNR_PAYROLL' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'pwd_division', type: 'text', required: true },
          { name: 'rate_circular_no', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'ASSET_PAYROLL_NO_PRIOR_COMPENSATION_AFFIDAVIT',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Statutory Anti-Duplication Asset Compensation Affidavit',
      description: 'Statement that the beneficiaries have never been provided with the asset compensation and other allowances earlier that have been mentioned in the current payroll.',
      local_vernacular: 'बयान कि लाभार्थियों को पहले कभी भी संपत्ति मुआवजा और अन्य भत्ते प्रदान नहीं किए गए हैं जो वर्तमान पेरोल में उल्लिखित हैं।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 163,
      show_if: { op: 'eq', field: 'module_code', value: 'RNR_PAYROLL' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'magistrate_seal_date', type: 'date', required: true },
          { name: 'anti_duplication_certified', type: 'boolean', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'ASSET_PAYROLL_SEC_108_CIL_POLICY_AFFIDAVIT',
      module_code: MODULE_CODES.RNR_PAYROLL,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'RFCTLARR Section 108 / CBA 14(1) R&R Policy Choice Affidavit',
      description: 'In case recipients opt for CIL R&R Policy benefits over RFCTLARR First & Second Schedule, mention if related PAFs submitted required Affidavits under Sec 108 of RFCTLARR Act and signed Agreement with ECL u/s 14(1) of CBA Act.',
      local_vernacular: 'यदि कुछ प्राप्तकर्ता सीबीए (ए एंड डी) अधिनियम 1957 के तहत अर्जित भूमि के लिए आरएफसीटीएलएआरआर अधिनियम, 2013 की पहली और दूसरी अनुसूची के तहत लाभ प्राप्त करने के हकदार हैं, लेकिन उन्हें उनकी पसंद यानी सीआईएल की आर एंड आर नीति के अनुसार आर एंड आर लाभ प्रदान किया गया है, तो उल्लेख करें कि क्या संबंधित पीएएफएस ने आरएफसीटीएलएआरआर अधिनियम की धारा 108 के तहत आवश्यक शपथ पत्र जमा किए हैं और ईसीएल के साथ समझौते पर हस्ताक्षर किए हैं। सीबीए (ए एंड डी) अधिनियम 1957 की धारा 14(1)।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 166,
      show_if: {
        and: [
          { op: 'eq', field: 'module_code', value: 'RNR_PAYROLL' },
          { op: 'eq', field: 'opted_cil_policy', value: true }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'sec108_affidavit_date', type: 'date', required: true },
          { name: 'notary_registration_no', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },

    // Module 10: Land Loser Employment (EMPLOYMENT_APP)
    {
      chk_code: 'EMP_NOMINEE_PHYSICAL_BIODATA',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Candidate Bio-Data Docket (Step 4.B)',
      description: 'Bio-data of the Nominee as per Activity Step 4.B.',
      local_vernacular: 'गतिविधि चरण 4.B के अनुसार नामांकित व्यक्ति का बायोडाटा',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 169,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'nominee_pan', type: 'text', required: true },
          { name: 'nominee_dob', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_NOMINEE_MAGISTRATE_AFFIDAVIT',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'First Class Magistrate Affidavit by Nominee (Step 4.E)',
      description: 'Declaration in the form of an Affidavit (solemnized before the First Class Magistrate) submitted by the applicant/ nominee as per Activity Step 4.E.',
      local_vernacular: 'एसओपी के गतिविधि चरण 4.E के अनुसार आवेदक/नामांकित व्यक्ति द्वारा प्रस्तुत शपथ पत्र (प्रथम श्रेणी मजिस्ट्रेट के समक्ष सत्यनिष्ठ) के रूप में घोषणा',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 176,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'magistrate_court_name', type: 'text', required: true },
          { name: 'affidavit_serial_no', type: 'text', required: true },
          { name: 'solemnized_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_CIRCLE_OFFICER_OWNERSHIP_CERT',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Circle Officer / BL&LRO Land Ownership Certificate',
      description: 'Ownership certificate of concerned Circle officer/BL&LRO in favour of nominator of employment.',
      local_vernacular: 'रोजगार के नामांकनकर्ता के पक्ष में संबंधित अंचल अधिकारी/बीएल एवं एलआरओ का स्वामित्व प्रमाण पत्र।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 183,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'co_office_name', type: 'text', required: true },
          { name: 'memo_no', type: 'text', required: true },
          { name: 'issue_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_ENCUMBRANCE_FREE_POSSESSION_CERT',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: '4-Signatory Encumbrance-Free Possession Certificate',
      description: 'Certificate duly signed by surveyor, land dealing official, manager and Agent/Project Officer of Unit mentioning name, designation, date and seal stating that ECL has encumbrance-free possession.',
      local_vernacular: 'सर्वेयर, भूमि डीलिंग अधिकारी, प्रबंधक और यूनिट के एजेंट/परियोजना अधिकारी द्वारा विधिवत हस्ताक्षरित प्रमाण पत्र जिसमें उनका पूरा नाम, पदनाम, तारीख और मुहर हो, जिसमें कहा गया हो कि प्रस्तावित भूखंडों में प्रस्तावित भूमि क्षेत्र पर ईसीएल का भार-मुक्त (encumbrance-free) कब्जा है।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 184,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'surveyor_name', type: 'text', required: true },
          { name: 'manager_name', type: 'text', required: true },
          { name: 'agent_po_name', type: 'text', required: true },
          { name: 'certification_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_MOUZA_MINE_WORKING_PLAN',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Mouza Plan Superimposed on Mine Working Plan',
      description: 'Mouza Plan duly super-imposed on a mine working plan indicating offered plots and important surface features duly endorsed by mine management with proper index.',
      local_vernacular: 'खदान कार्य योजना पर विधिवत रूप से सुपर-इम्पोज़्ड मौजा योजना जो खदान प्रबंधन द्वारा विधिवत समर्थित प्रस्तावित भूखंडों, महत्वपूर्ण सतही विशेषताओं को इंगित करती है, संलग्न की जानी चाहिए। भूखंडों को उचित सूचकांक के साथ विशिष्ट रंग में दिखाया जाना चाहिए।',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 190,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf', 'dwg'],
        max_size_mb: 50,
        form_fields: [
          { name: 'mine_working_plan_ref', type: 'text', required: true },
          { name: 'surveyor_signature_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_CNT_BILATERAL_AGREEMENT',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Agreement between ECL and Landowner (CNT Act Step 3.2.C)',
      description: 'Copy of Agreement between ECL and Landowner (including special clause as per Activity Step 3.2.C).',
      local_vernacular: 'ईसीएल और भूस्वामी के बीच समझौते की प्रति (गतिविधि चरण 3.2.C के अनुसार विशेष खंड सहित)',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 198,
      show_if: {
        and: [
          { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
          { op: 'eq', field: 'is_cnt_applicable', value: true }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'agreement_reg_no', type: 'text', required: true },
          { name: 'agreement_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_STATE_AUTHENTICATED_ROR',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Latest Published RoR Certified by State Revenue Officer',
      description: 'Copies of the latest published Ownership records (RoR) of landowners/ Nominators certified by an authorized officer of the State Revenue Department or downloaded from the official portal.',
      local_vernacular: 'राज्य राजस्व विभाग के अधिकृत अधिकारी द्वारा प्रमाणित/राज्य राजस्व विभाग की आधिकारिक वेबसाइट पर प्रकाशित भूस्वामियों/नामांकनकर्ताओं के नवीनतम प्रकाशित स्वामित्व रिकॉर्ड (RoR) की प्रतियां',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 202,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'khatian_no', type: 'text', required: true },
          { name: 'certifying_officer_title', type: 'text', required: true },
          { name: 'certification_date', type: 'date', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_REGISTERED_DEEDS',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Registered Deeds / Title Instruments of Land Ownership',
      description: 'Copies of Registered deeds/ legal instruments by which nominators obtained ownership of the offered lands.',
      local_vernacular: 'पंजीकृत विलेखों/कानूनी दस्तावेजों की प्रतियां जिसके द्वारा नामांकनकर्ताओं ने प्रस्तावित भूमि का स्वामित्व प्राप्त किया',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 203,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 35,
        form_fields: [
          { name: 'deed_number', type: 'text', required: true },
          { name: 'deed_volume_no', type: 'text', required: true },
          { name: 'sub_registrar_office', type: 'text', required: true },
          { name: 'registration_year', type: 'number', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_SEC_9_DATE_MAGISTRATE_AFFIDAVIT',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Landowner Affidavit on Section 9 Notification Date',
      description: 'Additional affidavit (solemnized before First Class Magistrate) submitted by recorded landowner on date of Notification u/s 9 of CBA Act 1957 with mandatory clauses per Activity Step 2.J.',
      local_vernacular: 'सीबीए (ए एंड डी) अधिनियम 1957 की धारा 9 के तहत अधिसूचना की तिथि पर रिकॉर्ड किए गए भूस्वामी द्वारा प्रस्तुत अतिरिक्त शपथ पत्र (प्रथम श्रेणी मजिस्ट्रेट के समक्ष सत्यनिष्ठ) जिसमें गतिविधि चरण 2.J में उल्लिखित अनिवार्य खंड हों',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 205,
      show_if: {
        and: [
          { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
          { op: 'eq', field: 'acq_mode_id', value: 1 }
        ]
      },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
        form_fields: [
          { name: 'solemnized_date', type: 'date', required: true },
          { name: 'magistrate_court_name', type: 'text', required: true }
        ]
      },
      inherit_from: null,
    },
    {
      chk_code: 'EMP_LAWYER_LEGAL_TITLE_OPINION',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Legal Search Report & Lawyer Title Opinion (Step 3.3.B)',
      description: 'Opinion of the Lawyer covering all the matters specified in Activity Step 3.3.B.',
      local_vernacular: 'गतिविधि चरण 3.3.B में निर्दिष्ट सभी मामलों को कवर करने वाले वकील की राय',
      is_mandatory: true,
      min_responses_required: 1,
      display_order: 213,
      show_if: { op: 'eq', field: 'module_code', value: 'EMPLOYMENT_APP' },
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 30,
        form_fields: [
          { name: 'advocate_name', type: 'text', required: true },
          { name: 'bar_registration_no', type: 'text', required: true },
          { name: 'search_period_years', type: 'number', required: true },
          { name: 'opinion_date', type: 'date', required: true }
        ]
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
        local_vernacular: (rule as any).local_vernacular ?? null,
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
        local_vernacular: (rule as any).local_vernacular ?? null,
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
