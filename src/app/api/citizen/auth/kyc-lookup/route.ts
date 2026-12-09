import { badRequest, ok, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { z } from 'zod'

const KycLookupSchema = z.object({
  pan_number: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Valid 10-digit PAN format (e.g. ABCDE1234F) is required'),
  dob: z.string().min(1, 'Date of Birth is required for PAN KYC verification'),
})

export function normalizeDobToYYYYMMDD(val: string | null | undefined): string | null {
  if (!val) return null
  const clean = val.trim()
  if (!clean) return null

  // YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
  const ymd = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (ymd) {
    const [_, y, m, d] = ymd
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  // DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY
  const dmy = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/)
  if (dmy) {
    const [_, d, m, y] = dmy
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  const parsed = new Date(clean)
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0]
  }

  return clean
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = KycLookupSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const pan = parsed.data.pan_number.trim().toUpperCase()
    const dob = parsed.data.dob.trim()
    const normalizedReqDob = normalizeDobToYYYYMMDD(dob)

    const pan_hash = IdentityCryptoService.hashPAN(pan)!

    // 1. Check existing citizen account record (SSoT)
    const account = await db.account.findUnique({
      where: { pan_hash },
    })

    if (account && account.full_name) {
      const normalizedStoredDob = normalizeDobToYYYYMMDD(account.date_of_birth)

      // Demographic Protection: If stored DOB does not exist, request DOB is missing, or they do not match, fail closed to MANUAL_ENTRY
      if (!normalizedStoredDob || !normalizedReqDob || normalizedStoredDob !== normalizedReqDob) {
        return ok({
          success: true,
          legal_name: '',
          father_husband_name: '',
          gender: '',
          pan_number: pan,
          dob,
          source: 'MANUAL_ENTRY',
          matched: false,
          is_service_verified: false,
          read_only_fields: [],
        })
      }

      return ok({
        success: true,
        legal_name: account.full_name,
        father_husband_name: account.father_husband_name || '',
        gender: account.gender || '',
        pan_number: pan,
        dob: account.date_of_birth || dob,
        source: 'CITIZEN_ACCOUNT',
        matched: true,
        is_service_verified: true,
        read_only_fields: ['name', 'father_husband_name', 'gender'],
      })
    }

    // 2. Check existing land_owner record (Land Loser Master)
    const owner = await db.land_owner.findUnique({
      where: { pan_hash },
    })

    if (owner) {
      // land_owner has no date_of_birth column — DOB cannot be verified against it.
      // Fail closed: PAN-hash match alone is insufficient for service verification.
      return ok({
        success: true,
        legal_name: '',
        father_husband_name: '',
        gender: '',
        pan_number: pan,
        dob,
        source: 'LAND_RECORDS',
        matched: false,
        is_service_verified: false,
        read_only_fields: [],
      })
    }

    // 3. If not yet in local DB or when external PAN API is called:
    // When live PAN service returns verified identity, is_service_verified is set to true and read_only_fields locks name/father/gender.
    // Currently in manual mode, is_service_verified: false, read_only_fields: [] so user can fill them manually.
    return ok({
      success: true,
      legal_name: '',
      father_husband_name: '',
      gender: '',
      pan_number: pan,
      dob,
      source: 'MANUAL_ENTRY',
      matched: false,
      is_service_verified: false,
      read_only_fields: [],
    })
  } catch (e) {
    return serverError('Failed to perform KYC lookup', e instanceof Error ? e.message : String(e))
  }
}
