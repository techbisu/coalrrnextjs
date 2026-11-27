// GET /api/citizen/profile — Retrieve profile details, KYC status, masked Aadhaar/PAN, verified bank & DPDP consents
// DELETE /api/citizen/profile — Withdraw DPDP consent
import { ok, badRequest, notFound, serverError, unauthorized } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function GET(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || empUser

    if (!activeCitizen) {
      return unauthorized('Citizen authentication required to view profile')
    }

    const account = await db.account.findUnique({
      where: { id: activeCitizen.id },
    })

    // Fetch DPDP consent records
    const consents = await db.consent.findMany({
      where: { citizen_id: activeCitizen.id },
      orderBy: { granted_at: 'desc' },
    })

    // Fetch latest claim to display bank details if present
    const latestClaim = await db.form_i_claim.findFirst({
      where: {
        OR: [
          { citizen_id: activeCitizen.id },
          ...(account?.pan_hash ? [{ citizen_id_hash: account.pan_hash }] : []),
        ],
      },
      orderBy: { entry_ts: 'desc' },
      select: {
        bank_name: true,
        bank_branch: true,
        bank_account_number: true,
        bank_ifsc: true,
      },
    })

    // Decrypt mobile and PAN if encrypted
    let plainMobile: string | null = null
    if (account?.mobile_number_enc) {
      try {
        plainMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
      } catch {}
    }

    let plainPan: string | null = null
    if (account?.pan_number_enc) {
      try {
        plainPan = IdentityCryptoService.decrypt(account.pan_number_enc)
      } catch {}
    }

    const panLast4 = plainPan ? plainPan.slice(-4) : (activeCitizen as any).pan_last4 || '••••'
    const maskedPan = plainPan ? `XXXX-XXXX-XXXX-${panLast4}` : `XXXX-XXXX-XXXX-${panLast4}`

    const rawBankAcct = latestClaim?.bank_account_number || ''
    const bankLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''
    const maskedBankAcct = bankLast4 ? `XXXX...${bankLast4}` : null

    return ok({
      success: true,
      profile: {
        id: activeCitizen.id,
        full_name: account?.full_name || (activeCitizen as any).full_name || 'Citizen',
        father_husband_name: (account as any)?.father_husband_name || null,
        gender: (account as any)?.gender || null,
        date_of_birth: (account as any)?.date_of_birth || null,
        kyc_status: account?.kyc_status || 'VERIFIED',
        masked_pan: maskedPan,
        pan_last4: panLast4,
        masked_mobile: plainMobile ? `${plainMobile.slice(0, 2)}••••••${plainMobile.slice(-2)}` : '••••••••••',
        full_mobile: plainMobile || null,
        bank: {
          bank_name: latestClaim?.bank_name || null,
          bank_branch: latestClaim?.bank_branch || null,
          masked_account: maskedBankAcct,
          ifsc: latestClaim?.bank_ifsc || null,
        },
        dpdp_consent: {
          active: consents.length > 0,
          consents_count: consents.length,
          latest_consent_date: consents[0]?.granted_at ? consents[0].granted_at.toISOString() : null,
          purpose: consents[0]?.purpose || 'KYC_AND_CLAIM_SUBMISSION',
        },
      },
    })
  } catch (err: any) {
    console.error('[GET /api/citizen/profile] Error:', err)
    return serverError('Failed to fetch citizen profile', err.message)
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    if (!citizen) return unauthorized('Authentication required')

    // Delete DPDP consents upon explicit withdrawal request
    await db.consent.deleteMany({
      where: { citizen_id: citizen.id },
    })

    return ok({ success: true, message: 'DPDP consent withdrawn successfully' })
  } catch (err: any) {
    console.error('[DELETE /api/citizen/profile] Error:', err)
    return serverError('Failed to withdraw consent', err.message)
  }
}
