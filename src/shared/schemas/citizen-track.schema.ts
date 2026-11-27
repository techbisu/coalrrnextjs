import { z } from 'zod'

export const publicClaimTrackSchema = z.object({
  claim_ref: z
    .string()
    .min(3, { message: 'validation.claim_ref_min' })
    .max(50, { message: 'validation.claim_ref_max' })
    .trim(),
  mobile_last4: z
    .string()
    .regex(/^\d{4}$/, { message: 'validation.mobile_last4_digits' }),
}).strict()

export type PublicClaimTrackInput = z.infer<typeof publicClaimTrackSchema>
