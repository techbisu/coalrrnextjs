// POST /api/citizen/claims/track — Public Claim Tracking without Login (M2)
// Rate-limited by IP, accepts Claim Ref Code + last 4 digits of mobile, returns masked status
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { publicClaimTrackSchema } from '@/shared/schemas/citizen-track.schema'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

// In-memory rate limiting map: ip -> timestamps
const RATE_LIMIT_WINDOW_MS = 60 * 1000 // 1 minute
const MAX_REQUESTS_PER_WINDOW = 15
const ipRequestCounts = new Map<string, number[]>()

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const timestamps = ipRequestCounts.get(ip) || []
  const fresh = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS)
  if (fresh.length >= MAX_REQUESTS_PER_WINDOW) {
    return false
  }
  fresh.push(now)
  ipRequestCounts.set(ip, fresh)
  return true
}

function maskPan(pan?: string | null): string {
  if (!pan || pan.length < 5) return '••••'
  const p = pan.trim().toUpperCase()
  return `${p.slice(0, 2)}••••${p.slice(-1)}`
}

function maskMobile(mobile?: string | null): string {
  if (!mobile || mobile.length < 4) return '••••'
  const m = mobile.replace(/\D/g, '')
  if (m.length < 10) return `••••${m.slice(-4)}`
  return `${m.slice(0, 2)}••••${m.slice(-4)}`
}

export async function POST(req: NextRequest) {
  try {
    const ip = (await getRealIp()) || 'unknown'
    if (!checkRateLimit(ip)) {
      return NextResponse.json({ error: 'Rate limit exceeded. Please wait before tracking another claim.' }, { status: 429 })
    }

    const body = await req.json().catch(() => ({}))
    const parsed = publicClaimTrackSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid tracking credentials', parsed.error.format())
    }

    const { claim_ref, mobile_last4 } = parsed.data
    const normalizedRef = claim_ref.trim()

    // 1. Find claim by code or ID
    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [{ claim_code: normalizedRef }, { id: normalizedRef }],
      },
      include: {
        form_i_claim_plot: true,
      },
    })

    if (!claim) {
      return notFound('No land claim found matching the provided reference number')
    }

    // 2. Mobile verification: compare last 4 digits
    let claimMobile: string | null = null
    if ((claim as any).mobile_number) {
      claimMobile = (claim as any).mobile_number
    }

    // Check citizen.account if citizen_id or pan_hash is present
    if (!claimMobile && claim.citizen_id) {
      const account = await db.account.findUnique({
        where: { id: claim.citizen_id },
        select: { mobile_number_enc: true },
      })
      if (account?.mobile_number_enc) {
        try {
          claimMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
        } catch {}
      }
    }

    if (!claimMobile && claim.citizen_id_hash) {
      const account = await db.account.findFirst({
        where: { pan_hash: claim.citizen_id_hash },
        select: { mobile_number_enc: true },
      })
      if (account?.mobile_number_enc) {
        try {
          claimMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
        } catch {}
      }
    }

    // Validate mobile last 4
    const cleanClaimMobile = claimMobile ? claimMobile.replace(/\D/g, '') : ''
    if (cleanClaimMobile && !cleanClaimMobile.endsWith(mobile_last4)) {
      return badRequest('Verification failed: Mobile digits do not match claimant records')
    }

    // 3. Construct masked status response
    const rawPan = (claim as any).pan_number || (claim as any).pan_last4 || ''
    const maskedPanStr = maskPan(rawPan)
    const maskedMobStr = maskMobile(claimMobile || `XXXXXX${mobile_last4}`)

    const noticeEnds = claim.transparency_window_ends_at
      ? new Date(claim.transparency_window_ends_at).toLocaleDateString('en-IN')
      : null

    return ok({
      success: true,
      claim: {
        claim_code: claim.claim_code,
        status: claim.state,
        claimant_name: claim.claimant_name,
        pan_masked: maskedPanStr,
        mobile_masked: maskedMobStr,
        submitted_at: claim.submitted_at ? new Date(claim.submitted_at).toLocaleDateString('en-IN') : null,
        statutory_notice_expiry: noticeEnds,
        ecl_approval_status: claim.ecl_approval_status || 'IN_SCRUTINY',
        plots_count: claim.form_i_claim_plot?.length || 0,
        total_share_acres: claim.own_share_acres ? Number(claim.own_share_acres).toFixed(4) : '0.0000',
      },
    })
  } catch (err: any) {
    console.error('[POST /api/citizen/claims/track] Error:', err)
    return serverError('Failed to process claim tracking request', err.message)
  }
}
