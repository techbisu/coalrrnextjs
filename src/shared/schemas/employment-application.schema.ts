import { z } from 'zod'

/**
 * Employment Application Zod Schemas (shared client + server)
 * Follows .agents/rules/validation.md:
 *  - Strict schemas (.strict())
 *  - Translation keys for all error messages
 *  - Used with react-hook-form (mode: 'onTouched', reValidateMode: 'onChange')
 */

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/
export const PHONE_REGEX = /^[6-9]\d{9}$/
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export const RelativeEclEmployeeSchema = z
  .object({
    name: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
    designation: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
    colliery: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
    relationship: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
  })
  .strict()

export type RelativeEclEmployeeInput = z.infer<typeof RelativeEclEmployeeSchema>

export const EclWitnessSchema = z
  .object({
    name: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
    designation: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
    um_no: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
    place_of_posting: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
  })
  .strict()

export type EclWitnessInput = z.infer<typeof EclWitnessSchema>

export const FormVSchema = z
  .object({
    nominee_name: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    nominee_father_name: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    nominee_gender: z.enum(['M', 'F', 'T'], {
      message: 'validation.required',
    }),
    nominee_dob: z
      .string({ message: 'validation.required' })
      .regex(DATE_REGEX, { message: 'validation.invalid_date' }),
    nominee_category: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    nominee_education: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    technical_skills: z.string().trim().optional().nullable(),
    work_experience: z.string().trim().optional().nullable(),
    identification_mark_1: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    identification_mark_2: z.string().trim().optional().nullable(),
    voter_epic: z
      .string()
      .trim()
      .refine(
        (val) => !val || (val.length >= 10 && val.length <= 20 && /^[A-Z0-9\/-]+$/i.test(val)),
        { message: 'validation.invalid_voter_id' }
      )
      .optional()
      .nullable(),
    nominee_pan: z
      .string({ message: 'validation.required' })
      .trim()
      .transform((s) => s.replace(/\s+/g, '').toUpperCase())
      .refine((s) => PAN_REGEX.test(s), {
        message: 'validation.invalid_pan',
      }),
    nominee_address: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    nominee_phone: z
      .string({ message: 'validation.required' })
      .trim()
      .regex(PHONE_REGEX, { message: 'validation.invalid_phone' }),
    marital_status: z.enum(['Single', 'Married', 'Divorced', 'Widowed'], {
      message: 'validation.required',
    }),
    relative_ecl_employee: RelativeEclEmployeeSchema.optional().nullable(),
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
    relationship_with_landloser: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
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
    pool_id: z.string().uuid({ message: 'validation.invalid_uuid' }),
    form_v: FormVSchema,
    form_vi: FormVISchema,
  })
  .strict()

export type CitizenEmploymentApplyInput = z.input<typeof CitizenEmploymentApplySchema>
export type CitizenEmploymentApplyOutput = z.output<typeof CitizenEmploymentApplySchema>

export const AppointNomineeSchema = z
  .object({
    application_id: z.string().uuid({ message: 'validation.invalid_uuid' }),
    actor: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    post_title: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    unit_cd: z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, { message: 'validation.required' }),
    joining_date: z
      .string({ message: 'validation.required' })
      .regex(DATE_REGEX, { message: 'validation.invalid_date' }),
  })
  .strict()

export type AppointNomineeInput = z.infer<typeof AppointNomineeSchema>
