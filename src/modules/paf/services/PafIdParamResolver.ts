/**
 * PafIdParamResolver
 *
 * Resolves and validates PAF ID route parameters (DEC-11, BR-36).
 *
 * Rules:
 * 1. Validates with PafIdParamSchema (16 digits or UUID, rejecting legacy formats).
 * 2. If valid 16-digit or UUID: returns Ok(cleanedPafId) immediately (zero DB overhead).
 * 3. Does not reject seeded or existing records on Verhoeff check-digit mismatches.
 */
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { GetPafFamilyUseCase } from '@/application/use-cases/paf/GetPafFamilyUseCase'

export async function resolvePafParam(
  rawId: string,
  _getFamilyUseCase?: GetPafFamilyUseCase
): Promise<Result<string, string>> {
  if (!rawId || typeof rawId !== 'string') {
    return Fail('validation.paf_code_format')
  }

  // 1. Detect legacy formats
  if (/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(rawId) || /^PAF/i.test(rawId)) {
    return Fail('validation.paf_code_unsupported_format')
  }

  const cleaned = rawId.replace(/[\s-]/g, '')

  // 2. Format check (must be exact 16 decimal digits or UUID)
  const is16Digit = /^\d{16}$/.test(cleaned)
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleaned)

  if (!is16Digit && !isUuid) {
    return Fail('validation.paf_code_format')
  }

  return Ok(cleaned)
}
