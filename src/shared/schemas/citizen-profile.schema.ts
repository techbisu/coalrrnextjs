import { z } from 'zod'

export const citizenMobileChangeSchema = z.object({
  new_mobile: z
    .string()
    .regex(/^[6-9]\d{9}$/, { message: 'validation.mobile_valid_10_digits' }),
  otp: z
    .string()
    .length(6, { message: 'validation.otp_6_digits' }),
}).strict()

export const citizenProfileUpdateSchema = z.object({
  consent_withdrawn: z.boolean().optional(),
}).strict()

export type CitizenMobileChangeInput = z.infer<typeof citizenMobileChangeSchema>
