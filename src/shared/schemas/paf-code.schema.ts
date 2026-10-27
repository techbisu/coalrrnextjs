/**
 * PafCodeSchema - Single Source of Truth for PAF ID validation (DEC-11, BR-36)
 *
 * Rules:
 * - Reject old hex format (XXXX-AAAA-XXXX-XXXX) or slash format (PAF/) with 'validation.paf_code_unsupported_format'
 * - Strip spaces and hyphens
 * - Validate 16-digit numeric length with 'validation.paf_code_format'
 * - Validate Verhoeff checksum with 'validation.paf_code_checksum'
 */

import { z } from 'zod'
import { verhoeffValidate } from '@/lib/utils/verhoeff'

export const PafCodeSchema = z
  .string({ message: 'validation.paf_code_format' })
  .trim()
  .superRefine((val, ctx) => {
    // 1. Detect legacy formats and provide an explicit actionable error message
    if (/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(val) || /^PAF/i.test(val)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'validation.paf_code_unsupported_format',
      })
      return
    }

    const cleaned = val.replace(/[\s-]/g, '')

    // 2. Format check (must be exact 16 decimal digits)
    if (!/^\d{16}$/.test(cleaned)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'validation.paf_code_format',
      })
      return
    }

    // 3. Verhoeff checksum validation (catches 100% of single substitutions & adjacent transpositions)
    if (!verhoeffValidate(cleaned)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'validation.paf_code_checksum',
      })
    }
  })
  .transform((val) => val.replace(/[\s-]/g, ''))

export type PafCode = z.infer<typeof PafCodeSchema>
