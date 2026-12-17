import { z } from 'zod'
import { Decimal } from 'decimal.js'
import {
  ActorIdSchema,
  AppointNomineeSchema,
  NomineeDateSchema,
  NomineeNameSchema,
  NomineePanHashSchema,
  NomineePanSchema,
  ProjectCodeSchema,
  RelationshipWithLandloserSchema,
  RequiredStringSchema,
  ShareRegIdSchema,
  UuidSchema,
  type AppointNomineeInput,
} from './employment-application.schema'

/**
 * Nominee Pool Zod Schemas (shared client + server SSoT)
 * Follows .agents/rules/validation.md:
 *  - Reuses canonical bio/PAN/date/UUID primitives from employment-application.schema.ts
 *  - Strict schemas (.strict()) across all payloads
 *  - Translation keys (validation.*) for all error messages
 */

const ShareAcresStringSchema = RequiredStringSchema.refine((val) => {
  try {
    const d = new Decimal(val)
    return !d.isNaN() && d.gt(0)
  } catch {
    return false
  }
}, { message: 'validation.positive_number' })

const ShareAcresUnionSchema = z
  .union([z.string({ message: 'validation.required' }), z.number({ message: 'validation.required' }), z.instanceof(Decimal)], {
    message: 'validation.required',
  })
  .refine((val) => {
    try {
      const d = new Decimal(val.toString())
      return !d.isNaN() && d.gt(0)
    } catch {
      return false
    }
  }, { message: 'validation.positive_number' })

export const AddContributionSchema = z
  .object({
    nominee_pan_hash: NomineePanHashSchema,
    nominee_name: NomineeNameSchema,
    share_reg_id: ShareRegIdSchema,
    form_i_claim_id: UuidSchema.optional(),
    proj_cd: ProjectCodeSchema.optional(),
    share_acres: ShareAcresStringSchema,
    relationship: z.string({ message: 'validation.required' }).trim().optional(),
    pool_id: UuidSchema.optional(),
    actor_id: ActorIdSchema.optional(),
  })
  .strict()

export type AddContributionInput = z.infer<typeof AddContributionSchema>

export const RevokeContributionSchema = z
  .object({
    contribution_id: UuidSchema,
    reason: RequiredStringSchema,
    actor_id: ActorIdSchema.optional(),
    pool_id: UuidSchema.optional(),
  })
  .strict()

export type RevokeContributionInput = z.infer<typeof RevokeContributionSchema>

export const AttachSignedFormASchema = z
  .object({
    pool_id: UuidSchema,
    contribution_id: UuidSchema.optional(),
    signed_form_a_doc_id: UuidSchema.nullable(),
    action: z.enum(['attach', 'remove']).optional(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.action === 'attach' || !data.action) {
        return data.signed_form_a_doc_id !== null && data.signed_form_a_doc_id !== undefined
      }
      return true
    },
    {
      message: 'validation.signed_form_a_doc_id_required_for_attach',
      path: ['signed_form_a_doc_id'],
    }
  )

export type AttachSignedFormAInput = z.infer<typeof AttachSignedFormASchema>

export const CheckEligibilitySchema = z
  .object({
    pool_id: UuidSchema,
  })
  .strict()

export type CheckEligibilityInput = z.infer<typeof CheckEligibilitySchema>

export const InternalNominateSchema = z
  .object({
    share_reg_id: ShareRegIdSchema,
    nominee_pan_hash: NomineePanHashSchema,
    nominee_name: NomineeNameSchema,
    proj_cd: ProjectCodeSchema.optional(),
    relationship: z.string({ message: 'validation.required' }).trim().optional(),
    actor_id: ActorIdSchema.optional(),
  })
  .strict()

export type InternalNominateInput = z.infer<typeof InternalNominateSchema>

export const ContributionPledgeItemSchema = z
  .object({
    share_reg_id: ShareRegIdSchema,
    share_acres: ShareAcresUnionSchema,
    owner_id: UuidSchema.optional(),
    plot_id: z.string({ message: 'validation.required' }).trim().optional(),
    form_i_claim_id: UuidSchema.optional(),
  })
  .strict()

export type ContributionPledgeItem = z.infer<typeof ContributionPledgeItemSchema>

export const CreateNomineePoolSchema = z
  .object({
    nominee_name: NomineeNameSchema,
    nominee_pan: NomineePanSchema.optional(),
    nominee_pan_hash: NomineePanHashSchema.optional(),
    nominee_dob: NomineeDateSchema.optional(),
    nominee_age: z
      .number({ message: 'validation.positive_number' })
      .int({ message: 'validation.positive_number' })
      .min(1, { message: 'validation.positive_number' })
      .optional(),
    relationship_with_landloser: RelationshipWithLandloserSchema,
    proj_cd: ProjectCodeSchema,
    owner_id: UuidSchema.optional(),
    contributions: z
      .array(ContributionPledgeItemSchema, { message: 'validation.required' })
      .min(1, { message: 'validation.required' }),
    actor_id: ActorIdSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.nominee_pan || data.nominee_pan_hash), {
    message: 'validation.pan_or_hash_required',
    path: ['nominee_pan'],
  })

export type CreateNomineePoolInput = z.infer<typeof CreateNomineePoolSchema>

export const VerifyNomineePoolSchema = z
  .object({
    remarks: z
      .string({ message: 'validation.required' })
      .trim()
      .max(1000, { message: 'validation.max_length' })
      .optional(),
  })
  .strict()

export type VerifyNomineePoolInput = z.infer<typeof VerifyNomineePoolSchema>

export const NomineePoolQuerySchema = z
  .object({
    page: z.coerce
      .number({ message: 'validation.positive_number' })
      .int({ message: 'validation.positive_number' })
      .min(1, { message: 'validation.positive_number' })
      .default(1),
    limit: z.coerce
      .number({ message: 'validation.positive_number' })
      .int({ message: 'validation.positive_number' })
      .min(1, { message: 'validation.positive_number' })
      .max(100, { message: 'validation.max_value' })
      .default(10),
    status: z.string({ message: 'validation.required' }).trim().optional(),
    proj_cd: z.string({ message: 'validation.required' }).trim().optional(),
    search: z.string({ message: 'validation.required' }).trim().optional(),
  })
  .strict()

export type NomineePoolQueryInput = z.infer<typeof NomineePoolQuerySchema>

export { AppointNomineeSchema, type AppointNomineeInput }
