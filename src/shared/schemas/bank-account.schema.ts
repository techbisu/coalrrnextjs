import { z } from 'zod'

export const BankAccountCreateSchema = z.object({
  pan: z
    .string()
    .trim()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, { message: 'validation.invalid_pan' })
    .optional()
    .nullable(),
  pan_hash: z.string().length(64).optional().nullable(),
  account_number: z
    .string()
    .trim()
    .min(5, { message: 'validation.min_length_5' })
    .max(30, { message: 'validation.max_length_30' }),
  account_holder_name: z
    .string()
    .trim()
    .min(2, { message: 'validation.min_length_2' })
    .max(255),
  ifsc_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, { message: 'validation.invalid_ifsc' }),
  bank_name: z.string().trim().max(150).optional().nullable(),
  branch_name: z.string().trim().max(150).optional().nullable(),
  account_type: z.enum(['SAVINGS', 'CURRENT']).default('SAVINGS'),
  verification_file_id: z.string().trim().optional().nullable(),
  is_primary: z.boolean().default(true),
}).superRefine((data, ctx) => {
  if (!data.pan && !data.pan_hash) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.pan_or_hash_required',
      path: ['pan'],
    })
  }
})

export type BankAccountCreateInput = z.infer<typeof BankAccountCreateSchema>
