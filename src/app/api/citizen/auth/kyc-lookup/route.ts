import { badRequest, ok, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ pan_number?: string; dob?: string }>(req)
    const pan = body?.pan_number?.trim().toUpperCase()
    const dob = body?.dob?.trim()

    if (!pan || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
      return badRequest('Valid 10-digit PAN format (e.g. ABCDE1234F) is required')
    }

    if (!dob) {
      return badRequest('Date of Birth is required for PAN KYC verification')
    }

    const pan_hash = IdentityCryptoService.hashPAN(pan)!

    // 1. Check existing citizen account record (SSoT)
    const account = await db.citizen_account.findUnique({
      where: { pan_hash },
    })

    if (account && account.full_name) {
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
      return ok({
        success: true,
        legal_name: '',
        father_husband_name: '',
        gender: '',
        pan_number: pan,
        dob: dob,
        source: 'LAND_RECORDS',
        matched: true,
        is_service_verified: true,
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
