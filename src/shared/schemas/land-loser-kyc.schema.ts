import { z } from 'zod'

export const PanSchema = z.string().transform((val) => val.trim().toUpperCase()).pipe(
  z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Please enter a valid 10-digit PAN (e.g. ABCDE1234F)')
)

export const LandLoserKycSchema = z.object({
  authType: z.literal('pan').default('pan'),
  identifier: z.string().min(1, 'PAN number is required'),
}).superRefine((data, ctx) => {
  const cleanId = data.identifier.trim().toUpperCase()
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Please enter a valid 10-digit PAN (e.g. ABCDE1234F)',
      path: ['identifier'],
    })
  }
})

export type LandLoserKycInput = z.infer<typeof LandLoserKycSchema>

export function validateIdentifier(
  _authType: string = 'pan',
  identifier: string
): { isValid: boolean; error?: string; cleanValue: string } {
  const safeId = identifier ? String(identifier) : ''
  const res = PanSchema.safeParse(safeId)
  if (!res.success) {
    const error = res.error?.issues?.[0]?.message || 'Please enter a valid 10-digit PAN (e.g. ABCDE1234F)'
    return { isValid: false, error, cleanValue: safeId.trim().toUpperCase() }
  }
  return { isValid: true, cleanValue: res.data }
}
