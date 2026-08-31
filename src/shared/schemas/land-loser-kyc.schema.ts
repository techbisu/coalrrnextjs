import { z } from 'zod'

export const AadhaarSchema = z.string().transform((val) => val.replace(/[\s-]/g, '')).pipe(
  z.string().regex(/^\d{12}$/, 'Aadhaar number must be exactly 12 digits')
)

export const EpicSchema = z.string().transform((val) => val.trim().toUpperCase()).pipe(
  z.string().regex(/^[A-Z0-9\/-]{6,20}$/, 'Please enter a valid Voter Card (EPIC) number')
)

export const OtpSchema = z.string().transform((val) => val.trim()).pipe(
  z.string().refine((val) => val === '123456', {
    message: 'Invalid OTP. Use demo OTP 123456',
  })
)

export const LandLoserKycSchema = z.object({
  authType: z.enum(['aadhaar', 'epic']),
  identifier: z.string().min(1, 'Identity number is required'),
  otpInput: z.string().optional(),
}).superRefine((data, ctx) => {
  const cleanId = data.identifier.replace(/[\s-]/g, '')
  if (data.authType === 'aadhaar') {
    if (!/^\d{12}$/.test(cleanId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Aadhaar number must be exactly 12 digits',
        path: ['identifier'],
      })
    }
  } else if (data.authType === 'epic') {
    if (!/^[A-Za-z0-9\/-]{6,20}$/.test(cleanId.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Please enter a valid Voter Card (EPIC) number',
        path: ['identifier'],
      })
    }
  }

  if (data.otpInput !== undefined) {
    if (data.otpInput.trim() !== '123456') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid OTP. Use demo OTP 123456',
        path: ['otpInput'],
      })
    }
  }
})

export type LandLoserKycInput = z.infer<typeof LandLoserKycSchema>

export function validateIdentifier(authType: 'aadhaar' | 'epic', identifier: string): { isValid: boolean; error?: string; cleanValue: string } {
  const safeId = identifier ? String(identifier) : ''
  const cleanValue = safeId.replace(/[\s-]/g, '')
  if (authType === 'aadhaar') {
    const res = AadhaarSchema.safeParse(safeId)
    if (!res.success) {
      const error = res.error?.issues?.[0]?.message || 'Aadhaar number must be exactly 12 digits'
      return { isValid: false, error, cleanValue }
    }
    return { isValid: true, cleanValue: res.data }
  } else {
    const res = EpicSchema.safeParse(safeId)
    if (!res.success) {
      const error = res.error?.issues?.[0]?.message || 'Please enter a valid Voter Card (EPIC) number'
      return { isValid: false, error, cleanValue: safeId.trim().toUpperCase() }
    }
    return { isValid: true, cleanValue: res.data }
  }
}

export function validateOtp(otp: string): { isValid: boolean; error?: string } {
  const safeOtp = otp ? String(otp) : ''
  const res = OtpSchema.safeParse(safeOtp)
  if (!res.success) {
    const error = res.error?.issues?.[0]?.message || 'Invalid OTP. Use demo OTP 123456'
    return { isValid: false, error }
  }
  return { isValid: true }
}
