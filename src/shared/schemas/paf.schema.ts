/**
 * PAF Census Zod Schemas (shared client + server)
 *
 * Single source of truth — import on both sides:
 *   - Server: API routes / UseCases use `.safeParse()` (never `.parse()`)
 *   - Client: react-hook-form uses `zodResolver(Step1Schema)` etc.
 *
 * All error messages are i18n translation keys (namespace: paf_census).
 * They are never raw English strings — client maps via t(error.message).
 */
import { z } from 'zod'
import { PAF_CATEGORIES, PAF_MEMBER_RELATIONS, PAF_ASSET_CLASSES, PAF_SC_ST_OBC_CATEGORIES } from '@/core/config/paf.config'

export { PafCodeSchema, type PafCode, PafIdParamSchema, type PafIdParam } from './paf-code.schema'

// ============================================================
// PAN SCHEMA (Part C spec — server-side ONLY transform/hash)
// ============================================================

/**
 * Validates and normalises a PAN number.
 * - Trims & uppercases
 * - Enforces 10-char format [A-Z]{5}[0-9]{4}[A-Z]
 * - Enforces 4th char = 'P' (individual holder)
 *
 * IMPORTANT: This schema validates the FORMAT only.
 * The actual PAN is hashed server-side before storage.
 * Never log or store the validated value.
 */
export const PanSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .transform((s) => s.replace(/\s+/g, '').toUpperCase())
  .refine((s) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s), { message: 'validation.pan_format_invalid' })
  .refine((s) => s[3] === 'P', { message: 'validation.pan_holder_type_must_be_individual' })

export type PanInput = z.input<typeof PanSchema>

/**
 * Aadhaar: 12-digit number, optional.
 * Stored as hash+last4 — same pattern as PAN.
 */
export const AadhaarSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((s) => (s ? String(s).replace(/\s+/g, '') : ''))
  .refine((s) => s === '' || /^\d{12}$/.test(s), { message: 'validation.aadhaar_format_invalid' })
  .optional()
  .nullable()

// ============================================================
// STEP 1 — Family Identification
// ============================================================

export const Step1PanSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .transform((s) => s.replace(/\s+/g, '').toUpperCase())
  .refine(
    (s) => s.includes('•') || s.includes('*') || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s),
    { message: 'validation.pan_format_invalid' }
  )
  .refine(
    (s) => s.includes('•') || s.includes('*') || s[3] === 'P',
    { message: 'validation.pan_holder_type_must_be_individual' }
  )

export const Step1BaseSchema = z.object({
  family_head_name: z
    .string({ message: 'validation.required' })
    .min(2, { message: 'validation.min_length_2' })
    .max(120, { message: 'validation.max_length_120' }),
  gender: z.enum(['M', 'F', 'O']).optional().nullable(),
  pan: Step1PanSchema,
  aadhaar: AadhaarSchema,
  category: z.enum(PAF_CATEGORIES, { message: 'validation.required' }),
  category_description: z.preprocess((v) => (v === '' ? null : v), z.string().max(500).optional().nullable()),
  sc_st_obc: z.preprocess(
    (v) => (v === '' ? null : v),
    z.enum(PAF_SC_ST_OBC_CATEGORIES).optional().nullable()
  ),
  is_bpl: z.boolean().default(false),
  is_female_headed: z.boolean().default(false),
  has_disabled_member: z.boolean().default(false),
  income_source: z.preprocess((v) => (v === '' ? null : v), z.string().max(200).optional().nullable()),
  occupation: z.preprocess((v) => (v === '' ? null : v), z.string().max(200).optional().nullable()),
  // Bank Account Subform
  bank_name: z.preprocess((v) => (v === '' ? null : v), z.string().max(150).optional().nullable()),
  account_number: z.preprocess((v) => (v === '' ? null : v), z.string().max(50).optional().nullable()),
  ifsc_code: z.preprocess((v) => (v === '' ? null : v), z.string().max(11).optional().nullable()),
  branch_name: z.preprocess((v) => (v === '' ? null : v), z.string().max(150).optional().nullable()),
  account_type: z.enum(['SAVINGS', 'CURRENT']).default('SAVINGS').optional().nullable(),
    verification_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    pan_card_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    bpl_cert_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    disability_cert_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    passbook_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    caste_cert_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    pan_verified: z.boolean().optional(),
    is_preverified: z.boolean().optional(),
    matched_source: z.string().optional().nullable(),
    owner_id: z.string().optional().nullable(),
  })

export const Step1Schema = Step1BaseSchema.superRefine((data, ctx) => {
  if (data.category === 'OTHER' && !data.category_description?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.category_description_required',
      path: ['category_description'],
    })
  }
})

export type Step1Input = z.infer<typeof Step1Schema>

// ============================================================
// PAF Bank Account Details (Modal Edit)
// ============================================================

export const PafBankDetailsSchema = z.object({
  bank_name: z
    .string({ message: 'validation.required' })
    .trim()
    .min(2, { message: 'validation.min_length_2' })
    .max(150, { message: 'validation.max_length_150' }),
  account_number: z
    .string({ message: 'validation.required' })
    .trim()
    .min(5, { message: 'validation.min_length_5' })
    .max(50, { message: 'validation.max_length_50' }),
  ifsc_code: z
    .string({ message: 'validation.required' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, { message: 'validation.invalid_ifsc' }),
  branch_name: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().trim().max(150, { message: 'validation.max_length_150' }).optional().nullable()
  ),
  account_type: z.enum(['SAVINGS', 'CURRENT']).default('SAVINGS'),
  passbook_file_id: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().trim().max(255).optional().nullable()
  ),
})

export type PafBankDetailsInput = z.infer<typeof PafBankDetailsSchema>

// ============================================================
// STEP 2 — Family Members
// ============================================================

export const FamilyMemberSchema = z.object({
  member_id: z.string().optional(), // empty for new, filled for existing
  member_name: z
    .string({ message: 'validation.required' })
    .min(2, { message: 'validation.min_length_2' })
    .max(120, { message: 'validation.max_length_120' }),
  relation: z.enum(PAF_MEMBER_RELATIONS, { message: 'validation.required' }),
  age: z.number().int().min(0).max(120).optional().nullable(),
  gender: z.enum(['M', 'F', 'O']).optional().nullable(),
  is_dependent: z.boolean().default(true),
  aadhaar: AadhaarSchema,
  // Optional PAN for adults — stored as hash (server only), children are exempt
  pan: z
    .string()
    .trim()
    .transform((s) => s.replace(/\s+/g, '').toUpperCase())
    .refine(
      (s) => s === '' || s.includes('•') || s.includes('*') || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s),
      { message: 'validation.pan_format_invalid' }
    )
    .optional()
    .nullable(),
})

export const Step2Schema = z.object({
  members: z.array(FamilyMemberSchema).default([]),
})

export type Step2Input = z.infer<typeof Step2Schema>
export type FamilyMemberInput = z.infer<typeof FamilyMemberSchema>

// ============================================================
// STEP 3 — Assets
// ============================================================

const BaseAssetObjectSchema = z.object({
  asset_id: z.string().optional(), // empty for new
  asset_class: z.enum(PAF_ASSET_CLASSES, { message: 'validation.required' }),
  asset_type: z.string({ message: 'validation.required' }).min(1),
  schedule_id: z.coerce.number({ message: 'validation.plot_required' }).positive({ message: 'validation.plot_required' }),
  mouza_lgd: z.coerce.number().optional().nullable(),
  plot_no: z.string({ message: 'validation.plot_required' }).min(1, { message: 'validation.plot_required' }).max(50),
  quantity: z
    .number({ message: 'validation.required' })
    .positive({ message: 'validation.positive_number' }),
  unit: z.string({ message: 'validation.required' }).min(1),
  description: z.string().max(500).optional().nullable(),
  photo_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
  photo_file_ids: z.array(z.string()).optional().nullable(),
})

const BaseAssetSchema = BaseAssetObjectSchema.superRefine((data, ctx) => {
  if (data.asset_type === 'OTHER' && !data.description?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.description_required',
      path: ['description'],
    })
  }
})

export const StructureAssetSchema = BaseAssetObjectSchema.extend({
  asset_class: z.literal('STRUCTURE'),
  dimensions: z
    .object({
      length_ft: z.number().optional().nullable(),
      width_ft: z.number().optional().nullable(),
      plinth_area_sqft: z.number().optional().nullable(),
      height_ft: z.number().optional().nullable(),
      material: z.string().optional().nullable(),
      wall_type: z.string().optional().nullable(),
      roof_type: z.string().optional().nullable(),
      photo_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
      photo_file_ids: z.array(z.string()).optional(),
    })
    .optional()
    .nullable(),
  geometry: z
    .object({
      lat: z.number().min(-90).max(90).optional().nullable(),
      lng: z.number().min(-180).max(180).optional().nullable(),
    })
    .optional()
    .nullable(),
}).superRefine((data, ctx) => {
  if (data.asset_type === 'OTHER' && !data.description?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.description_required', path: ['description'] })
  }
})

export const TreeAssetSchema = BaseAssetObjectSchema.extend({
  asset_class: z.literal('TREE'),
  quantity: z.number().int().positive({ message: 'validation.positive_integer' }),
}).superRefine((data, ctx) => {
  if (data.asset_type === 'OTHER' && !data.description?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.description_required', path: ['description'] })
  }
})

export const CropAssetSchema = BaseAssetObjectSchema.extend({
  asset_class: z.literal('CROP'),
  season: z.enum(['KHARIF', 'RABI', 'ZAID']).optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.asset_type === 'OTHER' && !data.description?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.description_required', path: ['description'] })
  }
})

export const WaterSourceAssetSchema = BaseAssetObjectSchema.extend({
  asset_class: z.literal('WATER_SOURCE'),
}).superRefine((data, ctx) => {
  if (data.asset_type === 'OTHER' && !data.description?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.description_required', path: ['description'] })
  }
})

export const OtherAssetSchema = BaseAssetObjectSchema.extend({
  asset_class: z.literal('OTHER'),
}).superRefine((data, ctx) => {
  if (data.asset_type === 'OTHER' && !data.description?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.description_required', path: ['description'] })
  }
})

export const PafAssetSchema = z.discriminatedUnion('asset_class', [
  StructureAssetSchema,
  TreeAssetSchema,
  CropAssetSchema,
  WaterSourceAssetSchema,
  OtherAssetSchema,
])

export const Step3Schema = z.object({
  assets: z.array(PafAssetSchema).default([]),
})

export type Step3Input = z.infer<typeof Step3Schema>
export type PafAssetInput = z.infer<typeof PafAssetSchema>

// ============================================================
// STEP 4 — Socio-Economic & Dependency
// ============================================================

export const Step4Schema = z
  .object({
    income_source: z.string({ message: 'validation.required' }).min(2, { message: 'validation.min_length_2' }).max(200),
    monthly_income_band: z
      .enum(['0_5000', '5000_10000', '10000_25000', '25000_50000', '50000_PLUS'], { message: 'validation.required' }),
    house_type: z
      .enum(['OWNED_PACCA', 'OWNED_KUTCHA', 'SEMI_PUCCA', 'RENTED', 'GOVT_QUARTERS', 'HOMELESS'], { message: 'validation.required' }),
    land_elsewhere: z.boolean().default(false),
    land_elsewhere_details: z.string().max(500).optional().nullable(),
    dependency_years: z.number().int().min(0).max(50).optional().nullable(),
    residence_proof_file_id: z.preprocess((v) => (v === '' ? null : v), z.string().max(255).optional().nullable()),
    socioeconomic: z.record(z.string(), z.unknown()).default({}),
  })

export type Step4Input = z.infer<typeof Step4Schema>

// ============================================================
// STEP 5 — Review & Submit (declarations only)
// ============================================================

export const Step5Schema = z.object({
  declaration_accepted: z.literal(true, { message: 'validation.declaration_required' }),
})

export type Step5Input = z.infer<typeof Step5Schema>

// ============================================================
// SERVER: PATCH (partial draft save)
// ============================================================

export const PafFamilyPatchSchema = z.object({
  step: z.number().int().min(1).max(5).optional(),
  step1: Step1BaseSchema.partial().optional(),
  step2: Step2Schema.partial().optional(),
  step3: Step3Schema.partial().optional(),
  step4: Step4Schema.partial().optional(),
  sync_id: z.string().uuid().optional(),
  client_ts: z.number().optional(),
})

export type PafFamilyPatchInput = z.infer<typeof PafFamilyPatchSchema>

// ============================================================
// SERVER: CREATE (full registration payload)
// ============================================================

export const RegisterPafFamilySchema = z.object({
  proposal_id: z.string().uuid({ message: 'validation.invalid_uuid' }),
  step1: Step1Schema,
  step2: Step2Schema.optional(),
  step3: Step3Schema.optional(),
  step4: Step4Schema.optional(),
  sync_id: z.string().uuid().optional(),
  client_ts: z.number().optional(),
})

export type RegisterPafFamilyInput = z.infer<typeof RegisterPafFamilySchema>

// ============================================================
// PAN CHECK (deduplication endpoint)
// ============================================================

export const PanCheckRequestSchema = z.object({
  pan: PanSchema,
  proposal_id: z.string().uuid({ message: 'validation.invalid_uuid' }),
})

export type PanCheckRequestInput = z.infer<typeof PanCheckRequestSchema>

export const PreverifiedProfileSchema = z.object({
  family_head_name: z.string().nullable().optional(),
  gender: z.string().nullable().optional(),
  contact_number: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  date_of_birth: z.string().nullable().optional(),
  father_spouse_name: z.string().nullable().optional(),
  caste_category: z.string().nullable().optional(),
  occupation: z.string().nullable().optional(),
  bank_details: z
    .object({
      bank_name: z.string().nullable().optional(),
      account_number: z.string().nullable().optional(),
      ifsc_code: z.string().nullable().optional(),
      branch_name: z.string().nullable().optional(),
      account_type: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
})

export type PreverifiedProfile = z.infer<typeof PreverifiedProfileSchema>

export const PanCheckResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ok'),
    is_preverified: z.boolean().optional(),
    matched_source: z.enum(['LAND_OWNER', 'CITIZEN', 'NOMINEE', 'CLAIM', 'PAF']).optional(),
    matched_owner_id: z.string().nullable().optional(),
    profile: PreverifiedProfileSchema.optional(),
  }),
  z.object({
    status: z.literal('DUPLICATE_IN_PROPOS'),
    existing_paf_id: z.string(),
    is_preverified: z.boolean().optional(),
    matched_source: z.enum(['LAND_OWNER', 'CITIZEN', 'NOMINEE', 'CLAIM', 'PAF']).optional(),
    matched_owner_id: z.string().nullable().optional(),
    profile: PreverifiedProfileSchema.optional(),
  }),
  z.object({
    status: z.literal('WARNING_CROSS_PROJECT'),
    existing_paf_ids: z.array(z.string()),
    is_preverified: z.boolean().optional(),
    matched_source: z.enum(['LAND_OWNER', 'CITIZEN', 'NOMINEE', 'CLAIM', 'PAF']).optional(),
    matched_owner_id: z.string().nullable().optional(),
    profile: PreverifiedProfileSchema.optional(),
  }),
])

export type PanCheckResponse = z.infer<typeof PanCheckResponseSchema>

// ============================================================
// ASSET ADD/REMOVE (subroutes)
// ============================================================

export const AddAssetSchema = PafAssetSchema

export const RemoveAssetSchema = z.object({
  reason: z.string().max(500).optional(),
})

// ============================================================
// MEMBER ADD
// ============================================================

export const AddMemberSchema = FamilyMemberSchema

// ============================================================
// STATE TRANSITIONS
// ============================================================

export const SubmitForVerificationSchema = z.object({
  comments: z.string().max(500).optional(),
})

export const VerifyPafSchema = z.object({
  pan_verified: z.literal(true),
  comments: z.string().max(500).optional(),
})

export const ReturnPafSchema = z.object({
  reason: z.string({ message: 'validation.required' }).min(5, { message: 'validation.min_length_5' }),
})

export const LockPafSchema = z.object({
  comments: z.string().max(500).optional(),
})

// ============================================================
// LIST PAF FAMILIES QUERY
// ============================================================

export const ListPafFamiliesQuerySchema = z.preprocess((arg: any) => {
  if (arg && typeof arg === 'object') {
    const rawProposal = arg.proposal_id ?? arg.proposalId
    const proposal_id =
      rawProposal && rawProposal !== 'undefined' && rawProposal !== 'null' && String(rawProposal).trim() !== ''
        ? String(rawProposal).trim()
        : undefined
    const rawPageSize = arg.page_size ?? arg.pageSize
    const rawState = arg.census_state ?? arg.censusState
    const census_state =
      rawState && rawState !== 'all' && rawState !== 'undefined' && rawState !== 'null' && String(rawState).trim() !== ''
        ? String(rawState).trim()
        : undefined
    const rawSearch = arg.search ?? arg.query
    const search =
      rawSearch && rawSearch !== 'undefined' && rawSearch !== 'null' && String(rawSearch).trim() !== ''
        ? String(rawSearch).trim()
        : undefined
    return {
      ...arg,
      proposal_id,
      page: arg.page,
      page_size: rawPageSize,
      census_state,
      search,
    }
  }
  return arg
}, z.object({
  proposal_id: z.string().uuid({ message: 'validation.invalid_uuid' }).optional(),
  page: z.coerce.number().int().positive().default(1),
  page_size: z.coerce.number().int().positive().max(100).default(25),
  census_state: z.string().optional(),
  search: z.string().optional(),
}))

export type ListPafFamiliesQueryInput = z.infer<typeof ListPafFamiliesQuerySchema>

// ============================================================
// AGENCY CENSUS BULK IMPORT
// ============================================================

export const AgencyImportSchema = z.object({
  proposal_id: z.string().uuid({ message: 'validation.invalid_uuid' }),
  proj_cd: z.string().optional(),
  file_id: z.string().uuid({ message: 'validation.invalid_uuid' }).optional().nullable(),
  raw_data: z.string().optional().nullable(),
  rows: z.array(z.record(z.string(), z.unknown())).optional().nullable(),
}).refine(
  (data) => Boolean(data.file_id || (data.raw_data && data.raw_data.trim() !== '') || (data.rows && data.rows.length > 0)),
  { message: 'validation.import_source_required' }
)

export type AgencyImportInput = z.infer<typeof AgencyImportSchema>
