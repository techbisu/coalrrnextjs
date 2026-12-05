// GET /api/citizen/profile — Retrieve profile details, KYC status, masked Aadhaar/PAN, verified bank & DPDP consents
// DELETE /api/citizen/profile — Withdraw DPDP consent (with statutory retention lock & session destruction)
import { ok, badRequest, serverError, unauthorized } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { getCurrentCitizen, destroyCitizenSession, clearCitizenCookiesOnResponse } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Container } from '@/core/di/Container'
import { getRealIp } from '@/core/audit/utils/getRealIp'

export async function GET(_req: NextRequest) {
  try {
    // Strictly authenticate via citizen realm only — never fall back to enterprise staff user (DEC-3)
    const citizen = await getCurrentCitizen().catch((err) => {
      console.warn('[GET /api/citizen/profile] Failed to resolve citizen session:', err)
      return null
    })

    if (!citizen) {
      return unauthorized('Citizen authentication required to view profile')
    }

    const account = await Container.citizenRepository.findAccountById(citizen.id)

    const consents = Container.citizenRepository.findConsentsByCitizenId
      ? await Container.citizenRepository.findConsentsByCitizenId(citizen.id)
      : []

    const latestClaim = Container.citizenRepository.findLatestClaimBankDetails
      ? await Container.citizenRepository.findLatestClaimBankDetails(
          citizen.id,
          account?.pan_hash || citizen.pan_hash
        )
      : null

    // Decrypt mobile and PAN if encrypted — log structured warnings on failure
    let plainMobile: string | null = null
    if (account?.mobile_number_enc) {
      try {
        plainMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
        if (!plainMobile) {
          console.warn('[GET /api/citizen/profile] Failed to decrypt citizen mobile:', {
            citizen_id: citizen.id,
            reason: 'decrypt_returned_null',
          })
        }
      } catch (err) {
        console.warn('[GET /api/citizen/profile] Failed to decrypt citizen mobile:', {
          citizen_id: citizen.id,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    let plainPan: string | null = null
    if (account?.pan_number_enc) {
      try {
        plainPan = IdentityCryptoService.decrypt(account.pan_number_enc)
        if (!plainPan) {
          console.warn('[GET /api/citizen/profile] Failed to decrypt citizen PAN:', {
            citizen_id: citizen.id,
            reason: 'decrypt_returned_null',
          })
        }
      } catch (err) {
        console.warn('[GET /api/citizen/profile] Failed to decrypt citizen PAN:', {
          citizen_id: citizen.id,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    const panLast4 = plainPan ? plainPan.slice(-4) : citizen.pan_last4 || '••••'
    const maskedPan = `XXXX-XXXX-XXXX-${panLast4}`

    const rawBankAcct = latestClaim?.bank_account_number || ''
    const bankLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''
    const maskedBankAcct = bankLast4 ? `XXXX...${bankLast4}` : null

    return ok({
      success: true,
      profile: {
        id: citizen.id,
        full_name: account?.full_name || citizen.full_name || 'Citizen',
        father_husband_name: account?.father_husband_name || citizen.father_husband_name || null,
        gender: account?.gender || citizen.gender || null,
        date_of_birth: account?.date_of_birth || citizen.date_of_birth || null,
        kyc_status: account?.kyc_status || citizen.kyc_status || 'UNVERIFIED',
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

export async function DELETE(_req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch((err) => {
      console.warn('[DELETE /api/citizen/profile] Failed to resolve citizen session:', err)
      return null
    })
    if (!citizen) return unauthorized('Authentication required')

    // Statutory retention lock: block DPDP consent withdrawal while active proceedings exist
    if (Container.citizenRepository.hasActiveProceedings) {
      const proceedings = await Container.citizenRepository.hasActiveProceedings({
        citizenId: citizen.id,
        panHash: citizen.pan_hash,
        ownerId: citizen.owner_id,
      })

      if (proceedings.hasActiveClaims || proceedings.hasActiveEmployment) {
        return badRequest(
          'Cannot withdraw DPDP consent while active Form-I claims or employment proceedings exist (statutory retention lock).'
        )
      }
    }

    if (Container.citizenRepository.withdrawConsents) {
      await Container.citizenRepository.withdrawConsents(citizen.id)
    }

    try {
      const ipAddress = await getRealIp()
      await Container.auditService.logCustomAction({
        activity: 'Citizen withdrew DPDP consent and terminated session',
        userId: citizen.id,
        ipAddress: ipAddress ?? undefined,
      })
    } catch (auditErr) {
      console.warn('[DELETE /api/citizen/profile] Non-fatal audit logging failure:', auditErr)
    }

    await destroyCitizenSession()
    const res = ok({ success: true, message: 'DPDP consent withdrawn successfully' })
    return clearCitizenCookiesOnResponse(res)
  } catch (err: any) {
    console.error('[DELETE /api/citizen/profile] Error:', err)
    return serverError('Failed to withdraw consent', err.message)
  }
}
