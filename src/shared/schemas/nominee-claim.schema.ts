import { z } from 'zod'

export const nomineeClaimSchema = z.object({
  claim_id: z.string().min(1, 'validation.required'),
  nominee_name: z
    .string()
    .min(2, 'validation.required')
    .refine((val) => !/\d/.test(val), 'validation.no_numbers'),
  relationship_with_landloser: z.string().min(1, 'validation.required'),
  nominee_aadhaar_epic: z.string().min(6, 'validation.required'),
  date_of_birth: z.string().min(1, 'validation.required'),
  educational_qualification: z.string().min(1, 'validation.required'),
  nomination_share_percentage: z.coerce.number().min(1).max(100).default(100),
  form_a_signed_doc_id: z.string().optional(),
  form_d_declaration: z.boolean().refine((val) => val === true, 'validation.declaration_required'),
})

export type NomineeClaimDTO = z.infer<typeof nomineeClaimSchema>
