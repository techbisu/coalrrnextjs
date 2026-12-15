import { z } from 'zod'
import { employmentConfig } from '@/core/config/employment.config'

/**
 * Employment Application Zod Schemas (shared client + server SSoT)
 * Follows .agents/rules/validation.md:
 *  - Strict schemas (.strict())
 *  - Translation keys (validation.*) for all error messages
 *  - Single source of truth for shared PAN / phone / date / bio validators
 *  - Used with react-hook-form (mode: 'onTouched', reValidateMode: 'onChange')
 */

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/
export const PHONE_REGEX = /^[6-9]\d{9}$/
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
export const VOTER_EPIC_REGEX = /^[A-Z0-9\/-]+$/i

export function isValidCalendarDate(val: string): boolean {
  if (!DATE_REGEX.test(val)) return false
  const [y, m, d] = val.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

// ── Shared Primitives (reused across employment-application & nominee-pool) ─

export const RequiredStringSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .min(1, { message: 'validation.required' })

export const UuidSchema = z
  .string({ message: 'validation.required' })
  .uuid({ message: 'validation.invalid_uuid' })

export const NomineeNameSchema = RequiredStringSchema
export const NomineePanHashSchema = RequiredStringSchema
export const RelationshipWithLandloserSchema = RequiredStringSchema
export const ProjectCodeSchema = RequiredStringSchema
export const ShareRegIdSchema = RequiredStringSchema

export const NomineePanSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .transform((s) => s.replace(/\s+/g, '').toUpperCase())
  .refine((s) => PAN_REGEX.test(s), {
    message: 'validation.invalid_pan',
  })

export const NomineeDateSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .regex(DATE_REGEX, { message: 'validation.invalid_date' })
  .refine(isValidCalendarDate, { message: 'validation.invalid_date' })

export const NomineePhoneSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .regex(PHONE_REGEX, { message: 'validation.invalid_phone' })

export const NomineeGenderSchema = z.enum(
  [
    employmentConfig.genders.MALE,
    employmentConfig.genders.FEMALE,
    employmentConfig.genders.TRANSGENDER,
  ],
  { message: 'validation.required' }
)

export const MaritalStatusSchema = z.enum(
  ['Single', 'Married', 'Divorced', 'Widowed'],
  { message: 'validation.required' }
)

export const VoterEpicSchema = z
  .string({ message: 'validation.invalid_voter_id' })
  .trim()
  .refine(
    (val) => !val || (val.length >= 10 && val.length <= 20 && VOTER_EPIC_REGEX.test(val)),
    { message: 'validation.invalid_voter_id' }
  )

export const ActorIdSchema = z.union([
  RequiredStringSchema,
  z.number({ message: 'validation.required' }).int({ message: 'validation.positive_number' }).positive({ message: 'validation.positive_number' }),
])

// ── Supporting Object Schemas ───────────────────────────────────────────────

export const RelativeEclEmployeeSchema = z
  .object({
    name: NomineeNameSchema,
    designation: RequiredStringSchema,
    colliery: RequiredStringSchema,
    relationship: RelationshipWithLandloserSchema,
  })
  .strict()

export type RelativeEclEmployeeInput = z.infer<typeof RelativeEclEmployeeSchema>

export const EclWitnessSchema = z
  .object({
    name: NomineeNameSchema,
    designation: RequiredStringSchema,
    um_no: RequiredStringSchema,
    place_of_posting: RequiredStringSchema,
  })
  .strict()

export type EclWitnessInput = z.infer<typeof EclWitnessSchema>

// ── Shared Bio-Data Shape (SSoT for Form-V & PATCH bio edits) ───────────────

export const NomineeBioFieldsShape = {
  nominee_name: NomineeNameSchema,
  nominee_father_name: NomineeNameSchema,
  nominee_gender: NomineeGenderSchema,
  nominee_dob: NomineeDateSchema,
  nominee_category: RequiredStringSchema,
  nominee_education: RequiredStringSchema,
  technical_skills: z.string({ message: 'validation.required' }).trim().optional().nullable(),
  work_experience: z.string({ message: 'validation.required' }).trim().optional().nullable(),
  identification_mark_1: RequiredStringSchema,
  identification_mark_2: z.string({ message: 'validation.required' }).trim().optional().nullable(),
  voter_epic: VoterEpicSchema.optional().nullable(),
  nominee_pan: NomineePanSchema,
  nominee_address: RequiredStringSchema,
  nominee_phone: NomineePhoneSchema,
  marital_status: MaritalStatusSchema,
  relative_ecl_employee: RelativeEclEmployeeSchema.optional().nullable(),
} as const

// ── Form-V & Form-VI Schemas ────────────────────────────────────────────────

export const FormVSchema = z
  .object({
    ...NomineeBioFieldsShape,
    medical_fitness: z
      .boolean({ message: 'validation.required' })
      .refine((val) => val === true, {
        message: 'validation.medical_fitness_required',
      }),
  })
  .strict()

export type FormVInput = z.input<typeof FormVSchema>
export type FormVOutput = z.output<typeof FormVSchema>

export const FormVISchema = z
  .object({
    relationship_with_landloser: RelationshipWithLandloserSchema,
    never_employed_declaration: z
      .boolean({ message: 'validation.required' })
      .refine((val) => val === true, {
        message: 'validation.declaration_required',
      }),
    xor_acknowledgment: z
      .boolean({ message: 'validation.required' })
      .refine((val) => val === true, {
        message: 'validation.xor_acknowledgment_required',
      }),
    witness_1: EclWitnessSchema.optional().nullable(),
    witness_2: EclWitnessSchema.optional().nullable(),
  })
  .strict()

export type FormVIInput = z.input<typeof FormVISchema>
export type FormVIOutput = z.output<typeof FormVISchema>

export const CitizenEmploymentApplySchema = z
  .object({
    pool_id: UuidSchema,
    form_v: FormVSchema,
    form_vi: FormVISchema,
  })
  .strict()

export type CitizenEmploymentApplyInput = z.input<typeof CitizenEmploymentApplySchema>
export type CitizenEmploymentApplyOutput = z.output<typeof CitizenEmploymentApplySchema>

/**
 * Canonical ApplyEmploymentSchema (.strict()):
 * Accepts Citizen Portal Form-V + Form-VI submission OR Form-V + explicit declaration=true.
 */
export const ApplyEmploymentSchema = z
  .object({
    pool_id: UuidSchema,
    form_v: FormVSchema,
    form_vi: FormVISchema.optional(),
    declaration: z
      .boolean({ message: 'validation.declaration_required' })
      .refine((val) => val === true, {
        message: 'validation.declaration_required',
      })
      .optional(),
  })
  .strict()
  .refine((data) => Boolean(data.form_vi || data.declaration === true), {
    message: 'validation.declaration_required',
    path: ['declaration'],
  })

export type ApplyEmploymentInput = z.input<typeof ApplyEmploymentSchema>
export type ApplyEmploymentOutput = z.output<typeof ApplyEmploymentSchema>

// ── Unit Advisory Proposal Draft Schema (SOP Step 7.F / PROPOSAL_DRAFTED) ───

/**
 * Advisory proposal draft captured at Unit level (PROPOSAL_DRAFTED).
 * Explicitly omits `joining_date` — Unit cannot lock final posting order or joining date.
 */
export const ProposalDraftSchema = z
  .object({
    recommended_unit_cd: z
      .string({ message: 'validation.required' })
      .trim()
      .min(2, { message: 'validation.min_length' })
      .optional(),
    recommended_post_title: z
      .string({ message: 'validation.required' })
      .trim()
      .min(2, { message: 'validation.min_length' })
      .optional(),
    proposal_notes: z
      .string({ message: 'validation.required' })
      .trim()
      .max(1000, { message: 'validation.max_length' })
      .optional(),
  })
  .strict()

export type ProposalDraftInput = z.infer<typeof ProposalDraftSchema>

// ── PATCH /api/employment/[id] Schema ───────────────────────────────────────

const CANONICAL_EMP_APP_STATE_TUPLE = Object.values(employmentConfig.canonicalAppStates) as [
  string,
  ...string[],
]

export const PatchEmploymentApplicationSchema = z
  .object({
    // Mutable bio/supporting fields (server locks core identity fields from UNIT_VERIFICATION onwards)
    nominee_name: NomineeBioFieldsShape.nominee_name.optional(),
    nominee_father_name: NomineeBioFieldsShape.nominee_father_name.optional(),
    nominee_gender: NomineeBioFieldsShape.nominee_gender.optional(),
    nominee_dob: NomineeBioFieldsShape.nominee_dob.optional(),
    nominee_category: NomineeBioFieldsShape.nominee_category.optional(),
    nominee_education: NomineeBioFieldsShape.nominee_education.optional(),
    technical_skills: NomineeBioFieldsShape.technical_skills,
    work_experience: NomineeBioFieldsShape.work_experience,
    identification_mark_1: NomineeBioFieldsShape.identification_mark_1.optional(),
    identification_mark_2: NomineeBioFieldsShape.identification_mark_2,
    voter_epic: NomineeBioFieldsShape.voter_epic,
    nominee_pan: NomineeBioFieldsShape.nominee_pan.optional(),
    nominee_address: NomineeBioFieldsShape.nominee_address.optional(),
    nominee_phone: NomineeBioFieldsShape.nominee_phone.optional(),
    marital_status: NomineeBioFieldsShape.marital_status.optional(),
    relative_ecl_employee: NomineeBioFieldsShape.relative_ecl_employee,

    // Advisory unit recommendation payload (PROPOSAL_DRAFTED)
    proposal_details: ProposalDraftSchema.optional(),

    // Stage-gated JSON dossier artifacts
    form_v_data: z.record(z.string(), z.unknown()).optional().nullable(),
    form_vi_data: z.record(z.string(), z.unknown()).optional().nullable(),
    form_c_data: z.record(z.string(), z.unknown()).optional().nullable(),
    screening_data: z.record(z.string(), z.unknown()).optional().nullable(),
    female_counselling_data: z.record(z.string(), z.unknown()).optional().nullable(),
    publication_data: z.record(z.string(), z.unknown()).optional().nullable(),

    // Workflow transition trigger fields (routed via Spine; justification enforced >= 20 chars)
    state: z
      .enum(CANONICAL_EMP_APP_STATE_TUPLE, {
        message: 'validation.invalid_workflow_state',
      })
      .optional(),
    action: RequiredStringSchema.optional(),
    justification: z
      .string({ message: 'validation.required' })
      .trim()
      .min(20, { message: 'validation.justification_min_20_chars' })
      .optional(),
    reason: z
      .string({ message: 'validation.required' })
      .trim()
      .min(20, { message: 'validation.justification_min_20_chars' })
      .optional(),
  })
  .strict()

export type PatchEmploymentApplicationInput = z.infer<typeof PatchEmploymentApplicationSchema>

// ── HQ GM_LRE Final Appointment Schema (POST /api/employment/[id]/appoint) ──

/**
 * Pure HTTP payload schema for HQ GM_LRE final appointment order (SOP Step 7.F).
 * Disallows PAN/name/bio mutations at appoint time.
 */
export const AppointNomineeBodySchema = z
  .object({
    post_title: z
      .string({ message: 'validation.required' })
      .trim()
      .min(2, { message: 'validation.min_length' }),
    unit_cd: z
      .string({ message: 'validation.required' })
      .trim()
      .min(2, { message: 'validation.min_length' }),
    joining_date: NomineeDateSchema,
    justification: z
      .string({ message: 'validation.required' })
      .trim()
      .min(20, { message: 'validation.justification_min_20_chars' })
      .optional(),
    idempotency_key: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' })
      .max(128, { message: 'validation.max_length' })
      .optional(),
  })
  .strict()

export type AppointNomineeBodyInput = z.infer<typeof AppointNomineeBodySchema>

/**
 * Canonical AppointNomineeSchema (.strict()):
 * Retains { post_title, unit_cd, joining_date, justification?, idempotency_key? }.
 * Note: optional `application_id` & `actor` bridge Wave 1 AppointNomineeUseCase until
 * Plan 16.06 refactors AppointNomineeUseCase to receive them from URL params + auth session.
 */
export const AppointNomineeSchema = AppointNomineeBodySchema.extend({
  /** @deprecated Wave 1 compatibility bridge — removed when Plan 16.06 refactors AppointNomineeUseCase */
  application_id: UuidSchema.optional().transform((v) => v ?? ''),
  /** @deprecated Wave 1 compatibility bridge — removed when Plan 16.06 refactors AppointNomineeUseCase */
  actor: RequiredStringSchema.optional().transform((v) => v ?? ''),
}).strict()

export type AppointNomineeInput = z.infer<typeof AppointNomineeSchema>

// ── PATCH /api/employment/[id]/medical-board Schema ─────────────────────────

export const MedicalBoardPatchSchema = z
  .object({
    hospital_name: z.string({ message: 'validation.required' }).trim().optional(),
    hospital_address: z.string({ message: 'validation.required' }).trim().optional(),
    exam_date: z.string({ message: 'validation.invalid_date' }).trim().optional(),
    reporting_time: z.string({ message: 'validation.required' }).trim().optional(),
    fitness_standard: z
      .enum(['A-1', 'B-1', 'A-2', 'B-2'], { message: 'validation.invalid_option' })
      .optional(),
    board_schedule_note: z.string({ message: 'validation.required' }).trim().optional(),
    slip_ref_no: z.string({ message: 'validation.required' }).trim().optional(),
    medical_status: z
      .enum(['SCHEDULED', 'FIT', 'UNFIT', 'DEFERRED', 'PENDING'], {
        message: 'validation.invalid_option',
      })
      .optional(),
    form_o_doc_id: z.string({ message: 'validation.required' }).trim().optional().nullable(),
    board_members: z.array(z.string().trim()).optional(),
    restrictions: z.string({ message: 'validation.required' }).trim().optional(),
  })
  .strict()

export type MedicalBoardPatchInput = z.infer<typeof MedicalBoardPatchSchema>
