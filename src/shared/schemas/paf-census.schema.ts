/**
 * PAF Census Zod Schemas (shared client + server)
 *
 * Implements the 5-step PAF Census registration schema per M6 specification:
 * - Step 1: Head of Family (Identification, PII, Bank details)
 * - Step 2: Family Members (Array of dependents and potential nominees)
 * - Step 3: Immovable Assets / Property (Structures, Trees, Wells, Improvements)
 * - Step 4: Vulnerability & Displacement Assessment
 * - Step 5: Verification & Review (Consent & Surveyor declaration)
 *
 * Error messages use translation keys (validation.*) for full i18n support.
 */

import { z } from 'zod'

export const PafGenderEnum = z.enum(['M', 'F', 'O'], {
  message: 'validation.gender_required',
})

export const PafCategoryEnum = z.enum(['SC', 'ST', 'OBC', 'GEN', 'OTHER'], {
  message: 'validation.category_required',
})

export const PafRelationEnum = z.enum(
  [
    'HEAD',
    'SPOUSE',
    'SON',
    'DAUGHTER',
    'FATHER',
    'MOTHER',
    'BROTHER',
    'SISTER',
    'GRANDSON',
    'GRANDDAUGHTER',
    'DAUGHTER_IN_LAW',
    'SON_IN_LAW',
    'OTHER',
  ],
  {
    message: 'validation.relation_required',
  }
)

// ============================================================
// STEP 1: Head of Family
// ============================================================
export const PafCensusStep1Schema = z.object({
  family_head_name: z
    .string({ message: 'validation.required' })
    .min(2, { message: 'validation.min_length_2' })
    .max(120, { message: 'validation.max_length_120' }),
  father_spouse_name: z.string().max(120).optional().nullable(),
  gender: PafGenderEnum,
  date_of_birth: z
    .string({ message: 'validation.dob_required' })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'validation.date_format_invalid' }),
  category: PafCategoryEnum,
  category_description: z.string().max(500).optional().nullable(),
  is_bpl: z.boolean().default(false),
  has_disabled_member: z.boolean().default(false),
  contact_number: z
    .string()
    .regex(/^[6-9]\d{9}$/, { message: 'validation.mobile_format_invalid' })
    .optional()
    .nullable()
    .or(z.literal('')),
  pan: z
    .string({ message: 'validation.required' })
    .trim()
    .transform((s) => s.replace(/\s+/g, '').toUpperCase())
    .refine((s) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s), {
      message: 'validation.pan_format_invalid',
    })
    .refine((s) => s[3] === 'P', {
      message: 'validation.pan_holder_type_must_be_individual',
    }),
  aadhaar_ref: z
    .string()
    .regex(/^\d{12}$/, { message: 'validation.aadhaar_format_invalid' })
    .optional()
    .nullable()
    .or(z.literal('')),
  bank_name: z.string().max(150).optional().nullable(),
  bank_account: z
    .string()
    .min(5, { message: 'validation.min_length_5' })
    .max(35, { message: 'validation.max_length_35' })
    .optional()
    .nullable(),
  ifsc_code: z
    .string()
    .transform((s) => (s ? s.trim().toUpperCase() : ''))
    .refine((s) => !s || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s), {
      message: 'validation.ifsc_invalid',
    })
    .optional()
    .nullable(),
  pan_verified: z.boolean().optional(),
  is_preverified: z.boolean().optional(),
  matched_source: z.string().optional().nullable(),
  owner_id: z.string().optional().nullable(),
})

// ============================================================
// STEP 2: Family Members
// ============================================================
export const PafCensusMemberItemSchema = z.object({
  member_id: z.string().optional(),
  member_name: z
    .string({ message: 'validation.required' })
    .min(2, { message: 'validation.min_length_2' })
    .max(120, { message: 'validation.max_length_120' }),
  relation: PafRelationEnum,
  gender: PafGenderEnum,
  age: z.coerce.number().int().min(0).max(120).optional().nullable(),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'validation.date_format_invalid' })
    .optional()
    .nullable()
    .or(z.literal('')),
  marital_status: z
    .enum(['MARRIED', 'UNMARRIED', 'WIDOWED', 'DIVORCED', 'SEPARATED'])
    .optional()
    .nullable(),
  education: z.string().max(100).optional().nullable(),
  occupation: z.string().max(150).optional().nullable(),
  pan: z
    .string()
    .transform((s) => (s ? s.trim().toUpperCase() : ''))
    .refine((s) => !s || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s), {
      message: 'validation.pan_format_invalid',
    })
    .optional()
    .nullable(),
  is_dependent: z.boolean().default(true),
  employment_eligible: z.boolean().default(false),
})

export const PafCensusStep2Schema = z.object({
  members: z.array(PafCensusMemberItemSchema).default([]),
})

// ============================================================
// STEP 3: Immovable Assets / Property
// ============================================================
export const PafStructureItemSchema = z.object({
  structure_type: z.string({ message: 'validation.required' }).min(1),
  plinth_area_sqm: z.coerce.number().positive({ message: 'validation.positive_number' }),
  construction_type: z.enum(['PUCCA', 'SEMI_PUCCA', 'KUTCHA', 'OTHER'], {
    message: 'validation.required',
  }),
  storeys: z.coerce.number().int().min(1).default(1),
  remarks: z.string().max(500).optional().nullable(),
})

export const PafTreeItemSchema = z.object({
  species: z.string({ message: 'validation.required' }).min(1),
  tree_count: z.coerce.number().int().positive({ message: 'validation.positive_integer' }),
  girth_class: z.string().max(50).optional().nullable(),
  is_fruit_bearing: z.boolean().default(false),
})

export const PafWellItemSchema = z.object({
  well_type: z.enum(['DUG_WELL', 'BOREWELL', 'TUBE_WELL', 'POND'], {
    message: 'validation.required',
  }),
  depth_m: z.coerce.number().positive().optional().nullable(),
  diameter_m: z.coerce.number().positive().optional().nullable(),
  in_use: z.boolean().default(true),
})

export const PafImprovementItemSchema = z.object({
  description: z.string({ message: 'validation.required' }).min(2),
  quantity: z.coerce.number().positive({ message: 'validation.positive_number' }),
  unit: z.string({ message: 'validation.required' }).min(1),
  estimated_value: z.coerce.number().optional().nullable(),
})

export const PafCensusStep3Schema = z.object({
  structures: z.array(PafStructureItemSchema).default([]),
  trees: z.array(PafTreeItemSchema).default([]),
  wells: z.array(PafWellItemSchema).default([]),
  improvements: z.array(PafImprovementItemSchema).default([]),
})

// ============================================================
// STEP 4: Vulnerability & Displacement
// ============================================================
export const PafDisplacementStatusEnum = z.enum(
  ['DISPLACED', 'AFFECTED', 'TENANT', 'AGRICULTURAL_LABOUR', 'HOMESTEAD_ONLY', 'TITLEHOLDER'],
  {
    message: 'validation.displacement_status_required',
  }
)

export const PafCensusStep4Schema = z.object({
  displacement_status: PafDisplacementStatusEnum,
  is_vulnerable_family: z.boolean().default(false),
  vulnerability_reasons: z.array(z.string()).default([]),
  homestead_lost: z.boolean().default(false),
  agricultural_land_lost: z.boolean().default(false),
  commercial_residence_use: z.enum(['RESIDENTIAL', 'COMMERCIAL', 'MIXED', 'NONE']).default('RESIDENTIAL'),
  residence_years: z.coerce.number().int().min(0).max(100).optional().nullable(),
})

// ============================================================
// STEP 5: Verification & Review
// ============================================================
export const PafCensusStep5Schema = z.object({
  consent_declaration: z.boolean().refine((v) => v === true, {
    message: 'validation.consent_declaration_required',
  }),
  surveyor_remarks: z.string().max(1000).optional().nullable(),
  surveyor_name: z.string().max(120).optional().nullable(),
  survey_date: z.string().optional().nullable(),
})

// ============================================================
// COMPOSITE REGISTRATION SCHEMA
// ============================================================
export const RegisterPafCensusSchema = z.object({
  proposal_id: z.string().uuid({ message: 'validation.invalid_uuid' }),
  proj_cd: z.string().min(1, { message: 'validation.project_code_required' }),
  census_state: z.enum(['DRAFT', 'SUBMITTED', 'VERIFIED']).default('SUBMITTED'),
  step1: PafCensusStep1Schema,
  step2: PafCensusStep2Schema.default({ members: [] }),
  step3: PafCensusStep3Schema.default({ structures: [], trees: [], wells: [], improvements: [] }),
  step4: PafCensusStep4Schema.default({
    displacement_status: 'AFFECTED',
    is_vulnerable_family: false,
    vulnerability_reasons: [],
    homestead_lost: false,
    agricultural_land_lost: false,
    commercial_residence_use: 'RESIDENTIAL',
  }),
  step5: PafCensusStep5Schema,
})

export const PAF_CENSUS_SCHEMA = RegisterPafCensusSchema

export type RegisterPafCensusInput = z.infer<typeof RegisterPafCensusSchema>
export type PafCensusStep1Input = z.infer<typeof PafCensusStep1Schema>
export type PafCensusStep2Input = z.infer<typeof PafCensusStep2Schema>
export type PafCensusStep3Input = z.infer<typeof PafCensusStep3Schema>
export type PafCensusStep4Input = z.infer<typeof PafCensusStep4Schema>
export type PafCensusStep5Input = z.infer<typeof PafCensusStep5Schema>
export type PafCensusMemberItem = z.infer<typeof PafCensusMemberItemSchema>
export type PafStructureItem = z.infer<typeof PafStructureItemSchema>
export type PafTreeItem = z.infer<typeof PafTreeItemSchema>
export type PafWellItem = z.infer<typeof PafWellItemSchema>
export type PafImprovementItem = z.infer<typeof PafImprovementItemSchema>
