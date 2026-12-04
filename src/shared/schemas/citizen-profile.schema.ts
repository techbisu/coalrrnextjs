import { z } from 'zod'

const indianMobileSchema = z
  .string()
  .regex(/^[6-9]\d{9}$/, { message: 'validation.mobile_valid_10_digits' })

const sixDigitOtpSchema = z
  .string()
  .regex(/^\d{6}$/, { message: 'validation.otp_6_digits' })

export const citizenMobileChangeSchema = z.object({
  new_mobile: indianMobileSchema,
  otp: sixDigitOtpSchema,
}).strict()

export const citizenMobileChangeSendOtpSchema = z.object({
  action: z.literal('send_otp'),
  new_mobile: indianMobileSchema,
}).strict()

export const citizenMobileChangeVerifyOtpSchema = z.object({
  action: z.literal('verify_otp'),
  new_mobile: indianMobileSchema,
  otp: sixDigitOtpSchema,
}).strict()

export const citizenMobileChangeActionSchema = z.discriminatedUnion('action', [
  citizenMobileChangeSendOtpSchema,
  citizenMobileChangeVerifyOtpSchema,
])

export const citizenProfileUpdateSchema = z.object({
  consent_withdrawn: z.boolean().optional(),
}).strict()

export type CitizenMobileChangeInput = z.infer<typeof citizenMobileChangeSchema>
export type CitizenMobileChangeActionInput = z.infer<typeof citizenMobileChangeActionSchema>
