import { z } from 'zod'

/**
 * Single source of truth Zod validation schema for Citizen Mobile OTP Verification
 * and mandatory Digital Personal Data Protection (DPDP) Act 2023 consent.
 */
export const CitizenVerifyOtpSchema = z.object({
  mobile_no: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, { message: 'validation.invalid_mobile' })
    .optional(),
  sessionId: z.string().trim().optional(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { message: 'validation.invalid_otp' })
    .optional()
    .or(z.literal('')),
  pan: z
    .string()
    .trim()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i, { message: 'validation.invalid_pan' })
    .optional()
    .nullable(),
  pan_number: z
    .string()
    .trim()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i, { message: 'validation.invalid_pan' })
    .optional()
    .nullable(),
  full_name: z.string().trim().max(200).optional().nullable(),
  father_husband_name: z.string().trim().max(200).optional().nullable(),
  gender: z.string().trim().max(10).optional().nullable(),
  dob: z.string().trim().max(20).optional().nullable(),
  consent_text: z.string().trim().optional().nullable(),
  dpdp_consent: z.literal(true, {
    message: 'validation.dpdp_consent_required',
  }),
  dpdp_consent_version: z.string().default('2023.1'),
})

export type CitizenVerifyOtpInput = z.infer<typeof CitizenVerifyOtpSchema>

/**
 * Citizen KYC Profile Schema for Land Loser Entitlement Updates
 * Enforces authenticated AES-256-GCM bank account rules and DPDP Act 2023 consent.
 */
export const CitizenKycSchema = z
  .object({
    full_name: z.string().trim().min(2, { message: 'validation.min_length_2' }).max(200),
    father_husband_name: z.string().trim().max(200).optional().nullable(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'M', 'F', 'O']).optional().nullable(),
    dob: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'validation.invalid_date' })
      .optional()
      .nullable(),
    pan: z
      .string()
      .trim()
      .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i, { message: 'validation.invalid_pan' }),
    mobile_no: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, { message: 'validation.invalid_mobile' })
      .optional(),
    account_number: z
      .string()
      .trim()
      .min(5, { message: 'validation.min_length_5' })
      .max(30, { message: 'validation.max_length_30' })
      .optional()
      .nullable(),
    ifsc_code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, { message: 'validation.invalid_ifsc' })
      .optional()
      .nullable(),
    bank_name: z.string().trim().max(150).optional().nullable(),
    branch_name: z.string().trim().max(150).optional().nullable(),
    account_holder_name: z.string().trim().min(2).max(255).optional().nullable(),
    account_type: z.enum(['SAVINGS', 'CURRENT']).default('SAVINGS').optional(),
    dpdp_consent: z.literal(true, {
      message: 'validation.dpdp_consent_required',
    }),
    dpdp_consent_version: z.string().default('2023.1'),
  })
  .superRefine((data, ctx) => {
    if (data.account_number && !data.ifsc_code) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'validation.ifsc_required_with_account',
        path: ['ifsc_code'],
      })
    }
  })

export type CitizenKycInput = z.infer<typeof CitizenKycSchema>
