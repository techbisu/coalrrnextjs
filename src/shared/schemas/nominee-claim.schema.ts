import { z } from 'zod'

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/

export const nomineeClaimSchema = z.object({
  claim_id: z.string().min(1, 'validation.required'),
  plot_id: z.string().optional(),
  nominated_share_acres: z.coerce.number().optional(),
  nominee_name: z
    .string()
    .min(2, 'validation.required')
    .refine((val) => !/\d/.test(val), 'validation.no_numbers'),
  relationship_with_landloser: z.string().min(1, 'validation.required'),
  father_husband_name: z.string().optional(),
  date_of_birth: z.string().min(1, 'validation.required'),
  present_address: z.string().optional(),
  permanent_address: z.string().optional(),
  gender: z.string().optional(),
  caste_category: z.string().optional(),
  reason_for_nomination: z.string().optional(),
  nominee_pan_no: z
    .string({ message: 'validation.required' })
    .trim()
    .transform((s) => s.replace(/\s+/g, '').toUpperCase())
    .refine((s) => PAN_REGEX.test(s), {
      message: 'validation.invalid_pan',
    }),
  nominee_aadhaar_epic: z.string().min(6, 'validation.required'),
  educational_qualification: z.string().min(1, 'validation.required'),
  nomination_share_percentage: z.coerce.number().min(1).max(100).default(100),
  form_a_signed_doc_id: z.string().optional(),
  form_d_declaration: z.boolean().optional().default(true).refine((val) => val === true, 'validation.declaration_required'),
})

export type NomineeClaimDTO = z.infer<typeof nomineeClaimSchema>
