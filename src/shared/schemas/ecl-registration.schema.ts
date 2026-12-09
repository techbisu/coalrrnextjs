import { z } from 'zod'
import {
  UNIT_DESIGNATIONS,
  AREA_DESIGNATIONS,
  HQ_DESIGNATIONS,
  inferScopeFromDesignation,
  validateScopeRequirements,
} from '@/core/config/user-scope.config'

export const ALL_ECL_DESIGNATIONS = [
  ...UNIT_DESIGNATIONS,
  ...AREA_DESIGNATIONS,
  ...HQ_DESIGNATIONS,
] as const

/**
 * Shared validation schema for Public ECL Employee Self-Registration.
 * Strictly enforces user scope invariants (ADR DEC-56 & BR-23),
 * password complexity, and verified OTP tokens.
 */
export const eclRegistrationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, { message: 'validation.name_min' })
      .max(100, { message: 'validation.name_max' }),

    employee_id: z
      .string()
      .trim()
      .min(3, { message: 'validation.employee_id_min' })
      .max(32, { message: 'validation.employee_id_max' })
      .regex(/^[A-Z0-9]+$/, { message: 'validation.employee_id_alphanumeric' }),

    designation: z
      .string()
      .trim()
      .min(1, { message: 'validation.designation_required' })
      .refine((val) => (ALL_ECL_DESIGNATIONS as readonly string[]).includes(val), {
        message: 'validation.invalid_designation',
      }),

    email: z
      .string()
      .trim()
      .email({ message: 'validation.invalid_email' }),

    email_otp_token: z
      .string()
      .min(1, { message: 'validation.email_otp_token_required' }),

    mobile: z
      .string()
      .trim()
      .regex(/^\d{10}$/, { message: 'validation.invalid_mobile' }),

    mobile_otp_token: z
      .string()
      .min(1, { message: 'validation.mobile_otp_token_required' }),

    username: z
      .string()
      .trim()
      .min(3, { message: 'validation.username_min' })
      .max(64, { message: 'validation.username_max' })
      .regex(/^[a-zA-Z0-9_.-]+$/, { message: 'validation.invalid_username' }),

    password: z
      .string()
      .min(8, { message: 'validation.password_min' })
      .regex(/[a-z]/, { message: 'validation.password_lowercase' })
      .regex(/[A-Z]/, { message: 'validation.password_uppercase' })
      .regex(/[0-9]/, { message: 'validation.password_number' })
      .regex(/[^a-zA-Z0-9]/, { message: 'validation.password_special' }),

    confirm_password: z
      .string()
      .min(1, { message: 'validation.confirm_password_required' }),

    area_cd: z.string().trim().optional().nullable(),
    mine_cd: z.string().trim().optional().nullable(),

    captcha_id: z
      .string()
      .min(1, { message: 'validation.captcha_id_required' }),

    captcha_solution: z
      .string()
      .trim()
      .min(1, { message: 'validation.captcha_solution_required' }),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'validation.password_mismatch',
    path: ['confirm_password'],
  })
  .refine(
    (data) => {
      const scope = inferScopeFromDesignation(data.designation)
      if (!scope) return false
      return validateScopeRequirements(scope, data.area_cd, data.mine_cd).valid === true
    },
    {
      message: 'validation.invalid_scope_assignment',
      path: ['area_cd'],
    }
  )

export type EclRegistrationInput = z.infer<typeof eclRegistrationSchema>

/**
 * Shared validation schema for ECL Employee Self-Registration OTP dispatch.
 */
export const eclSendOtpSchema = z.object({
  contact: z.string({ error: 'Contact value is required' }).trim().min(1, 'Contact value is required'),
  type: z.enum(['email', 'mobile']),
  captcha_id: z.string({ error: 'CAPTCHA ID is required' }).min(1, 'CAPTCHA ID is required'),
  captcha_solution: z.string({ error: 'CAPTCHA solution is required' }).min(1, 'CAPTCHA solution is required'),
})

export type EclSendOtpInput = z.infer<typeof eclSendOtpSchema>

/**
 * Shared validation schema for ECL Employee Self-Registration OTP verification.
 */
export const eclVerifyOtpSchema = z.object({
  sessionId: z.string({ error: 'Session ID is required' }).min(1, 'Session ID is required'),
  otp: z.string({ error: 'OTP must be 6 digits' }).trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  contact: z.string({ error: 'Contact value is required' }).trim().min(1, 'Contact value is required'),
  type: z.enum(['email', 'mobile']),
})

export type EclVerifyOtpInput = z.infer<typeof eclVerifyOtpSchema>
