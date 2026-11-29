// COALRR Citizen Auth — separate auth realm for the public portal (M3)
// Sessions live in citizen.session (NOT the employee auth_session table) and
// ride a dedicated cookie (coalrr_citizen_session) so an employee login and a
// citizen login can coexist in the same browser without clobbering each other.
import { cookies, headers } from 'next/headers'
import type { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { authConfig } from '@/core/config/auth.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Audit } from '@/core/audit/services/AuditService'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { Container } from '@/core/di/Container'
import { nowEpoch } from '@/shared/utils/epoch'

export const CITIZEN_SESSION_COOKIE = authConfig.cookies.citizenSession
const CITIZEN_SESSION_TTL_MS = 24 * 60 * 60 * 1000 // 24h — citizen sessions are shorter-lived than employee ones

export function isCookieSecure(): boolean {
  if (process.env.COOKIE_SECURE !== undefined) {
    return process.env.COOKIE_SECURE === 'true' || process.env.COOKIE_SECURE === '1'
  }
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? ''
  const appUrl = typeof rawUrl === 'string' ? rawUrl.trim() : String(rawUrl || '')
  if (appUrl.startsWith('http://') && !appUrl.includes('https://')) {
    return false
  }
  return process.env.NODE_ENV === 'production' && !process.env.ALLOW_HTTP_COOKIES
}

export interface CitizenAuthUser {
  id: string
  name: string
  full_name: string
  pan_hash: string
  pan_last4: string
  pan_number?: string | null
  mobile?: string | null
  father_husband_name?: string | null
  gender?: string | null
  date_of_birth?: string | null
  kyc_status: string
  status: string
  owner_id: string | null
}

/** Resolve the current citizen from the citizen session cookie (null when absent/expired). */
export const getCurrentCitizen = async function (): Promise<CitizenAuthUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(CITIZEN_SESSION_COOKIE)?.value
  if (!token) return null

  const session = await Container.citizenRepository.findSessionByToken(token)
  if (!session || session.expires_at < new Date()) return null

  const account = await Container.citizenRepository.findAccountById(session.citizen_id)
  if (!account || account.status !== 'ACTIVE') return null

  let plainPan: string | null = null
  if (account.pan_number_enc) {
    try {
      plainPan = IdentityCryptoService.decrypt(account.pan_number_enc)
    } catch {
      plainPan = null
    }
  }

  // Fallback pan_last4 resolution from decrypted PAN or land_owner / paf_family records
  let pan_last4 = plainPan ? (IdentityCryptoService.panLast4(plainPan) || '') : ((account as any).pan_last4 || '')
  if (!pan_last4 && account.pan_hash) {
    try {
      const { db } = await import('@/lib/db')
      const owner = await db.land_owner.findFirst({
        where: { pan_hash: account.pan_hash },
        select: { pan_last4: true }
      })
      if (owner?.pan_last4) {
        pan_last4 = owner.pan_last4
      }
    } catch {}
  }

  let plainMobile: string | null = null
  if (account.mobile_number_enc) {
    try {
      plainMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
    } catch {
      plainMobile = null
    }
  }

  // Auto-heal: If plainPan was decrypted from raw or alternate key but pan_number_enc was unencrypted
  if (plainPan && !account.pan_number_enc?.includes(':')) {
    try {
      const freshEnc = IdentityCryptoService.encrypt(plainPan)
      if (freshEnc) {
        const { db } = await import('@/lib/db')
        await db.account.update({
          where: { id: account.id },
          data: { pan_number_enc: freshEnc }
        })
      }
    } catch {}
  }

  return {
    id: account.id,
    name: account.full_name,
    full_name: account.full_name,
    pan_hash: account.pan_hash,
    pan_last4,
    pan_number: plainPan,
    mobile: plainMobile,
    father_husband_name: (account as any).father_husband_name || null,
    gender: (account as any).gender || null,
    date_of_birth: (account as any).date_of_birth || null,
    kyc_status: account.kyc_status,
    status: account.status,
    owner_id: account.owner_id,
  }
}

/**
 * Create a citizen session DB record and return the token + cookie options
 * so the caller (Route Handler) can set them on NextResponse directly.
 *
 * NOTE: In Next.js Route Handlers, cookies() from next/headers cannot be used
 * to set cookies on the outgoing response — they must be applied to NextResponse.
 * This function handles ONLY the DB side; use applySessionCookies() on the response.
 */
export async function createCitizenSessionToken(citizen_id: string): Promise<{
  token: string
  expires_at: Date
  cookieName: string
  timestampCookieName: string
  cookieOpts: {
    httpOnly: true
    sameSite: 'lax'
    path: '/'
    expires: Date
    secure: boolean
  }
}> {
  const token = randomUUID() + randomUUID().replace(/-/g, '')
  const expires_at = new Date(Date.now() + CITIZEN_SESSION_TTL_MS)

  await Container.citizenRepository.createSession({
    id: randomUUID(),
    citizen_id,
    token,
    expires_at,
  })

  // F-07: Audit dispatch failure must be non-blocking for login session issuance
  try {
    const ipAddress = await getRealIp()
    const h = await headers()
    await Audit.logCustomAction({
      activity: 'Citizen logged in',
      userId: citizen_id,
      ipAddress: ipAddress ?? undefined,
      userAgent: h.get('user-agent') ?? undefined,
    }).catch(() => {
      // Non-blocking: audit failure does not break citizen login
    })
  } catch {
    // Non-blocking: header retrieval or audit error gracefully ignored
  }

  const cookieOpts = {
    httpOnly: true as const,
    sameSite: 'lax' as const,
    path: '/' as const,
    expires: expires_at,
    secure: isCookieSecure(),
  }

  return {
    token,
    expires_at,
    cookieName: CITIZEN_SESSION_COOKIE,
    timestampCookieName: authConfig.cookies.citizenSessionTimestamp,
    cookieOpts,
  }
}

/**
 * Attach citizen session cookies onto a NextResponse object.
 * Safe for use in Route Handlers.
 */
export function applySessionCookies<T extends NextResponse>(
  response: T,
  sess: {
    token: string
    cookieName: string
    timestampCookieName: string
    cookieOpts: {
      httpOnly: boolean
      sameSite: 'lax' | 'strict' | 'none'
      path: string
      expires: Date
      secure: boolean
    }
  }
): T {
  response.cookies.set(sess.cookieName, sess.token, sess.cookieOpts)
  response.cookies.set(sess.timestampCookieName, Date.now().toString(), {
    ...sess.cookieOpts,
    httpOnly: false, // Activity timestamp is client-readable for idle timeout monitoring
  })
  return response
}

/**
 * Create a citizen session + set the cookie via next/headers cookies() store.
 * Use ONLY in Server Actions or Page components — NOT in Route Handlers.
 * For Route Handlers, use createCitizenSessionToken() + applySessionCookies().
 */
export async function createCitizenSession(citizen_id: string): Promise<void> {
  const sess = await createCitizenSessionToken(citizen_id)
  const cookieStore = await cookies()
  cookieStore.set(sess.cookieName, sess.token, sess.cookieOpts)
  cookieStore.set(sess.timestampCookieName, Date.now().toString(), {
    ...sess.cookieOpts,
    httpOnly: false,
  })
}

/** Destroy the current citizen session (token row + cookie). */
export async function destroyCitizenSession(): Promise<void> {
  const cookieStore = await cookies()
  const token = cookieStore.get(CITIZEN_SESSION_COOKIE)?.value
  if (token) {
    // F-07: Non-blocking session destruction in DB
    await Container.citizenRepository.deleteSessionByToken(token).catch(() => {})
  }
  cookieStore.delete(CITIZEN_SESSION_COOKIE)
  cookieStore.delete(authConfig.cookies.citizenSessionTimestamp)
}

/**
 * Bind a verified mobile to (or create) a citizen account for the given PAN.
 * This is the KYC step: PAN identifies WHO you are; the OTP-verified mobile
 * proves you control the contact point for that identity.
 * Returns the citizen_account row.
 */
export async function bindCitizenAccount(opts: {
  panNumber: string
  verifiedMobile: string
  fullName: string
  fatherHusbandName?: string
  gender?: string
  dateOfBirth?: string
  consentText?: string
  dpdpConsentVersion?: string
}): Promise<{ account: { id: string; pan_hash: string; kyc_status: string; full_name: string; father_husband_name?: string | null; gender?: string | null } | null; error?: string }> {
  const pan = opts.panNumber?.trim().toUpperCase()
  if (!pan) return { account: null, error: 'PAN is required' }
  const mobileDigits = opts.verifiedMobile?.replace(/\D/g, '')
  if (!mobileDigits || mobileDigits.length < 10) return { account: null, error: 'A verified mobile number is required' }

  const pan_hash = IdentityCryptoService.hashPAN(pan)!
  const pan_number_enc = IdentityCryptoService.encrypt(pan)
  const mobile_number_enc = IdentityCryptoService.encrypt(mobileDigits)
  const mobile_hash = IdentityCryptoService.hashMobile(mobileDigits)

  // Defense-in-depth: Prevent pre-authentication account takeover across all KYC binding paths
  const existingAccount = await Container.citizenRepository.findAccountByPanHash(pan_hash)
  if (existingAccount && existingAccount.status === 'ACTIVE' && existingAccount.kyc_status === 'VERIFIED') {
    let existingMobile: string | null = null
    if (existingAccount.mobile_number_enc) {
      try {
        existingMobile = IdentityCryptoService.decrypt(existingAccount.mobile_number_enc)
      } catch {
        existingMobile = null
      }
    }
    const cleanExisting = existingMobile?.replace(/\D/g, '').slice(-10)
    const cleanIncoming = mobileDigits.slice(-10)
    if (cleanExisting && cleanExisting !== cleanIncoming) {
      return {
        account: null,
        error: 'This PAN is already registered and verified under another mobile number.',
      }
    }
  }

  // Link to master.land_owner when this PAN already exists there (claims pipeline
  // created it), so citizen.account.owner_id reflects the temporal evolution rule.
  const owner = await Container.citizenRepository.findLandOwnerByPanHash(pan_hash)

  const account = await Container.citizenRepository.upsertAccount({
    pan_hash,
    pan_number_enc,
    mobile_number_enc,
    mobile_hash,
    full_name: opts.fullName || undefined,
    father_husband_name: opts.fatherHusbandName || undefined,
    gender: opts.gender || undefined,
    date_of_birth: opts.dateOfBirth || undefined,
    kyc_status: 'VERIFIED',
    status: 'ACTIVE',
    owner_id: owner?.owner_id ?? undefined,
    updt_ts: nowEpoch(),
    updt_by: 'citizen-portal',
  })

  // Record DPDP Act citizen consent
  try {
    const ipAddress = await getRealIp()
    const h = await headers()
    const consentVersion = opts.dpdpConsentVersion || '2023.1'
    const consentText = opts.consentText || `I confirm that the provided name, PAN, DOB and mobile details are accurate and belong to me as per official records (DPDP Act 2023 v${consentVersion}).`

    // Record DPDP Act citizen consent using repository (F-07: non-blocking for registration flow)
    try {
      await Container.citizenRepository.recordConsent({
        citizen_id: account.id,
        purpose: `DPDP_ACT_2023_v${consentVersion}`,
        consent_text: consentText,
        ip_address: ipAddress ?? undefined,
        user_agent: h.get('user-agent') ?? undefined,
      }).catch((e) => {
        // Non-blocking: log warning but continue without aborting KYC
        console.warn('Citizen consent record non-fatal error:', e)
      })
    } catch {
      // Guard against unexpected runtime error
    }

    // F-07: Non-blocking audit logging
    await Audit.logCustomAction({
      activity: 'Citizen KYC binding & Consent (PAN + verified mobile)',
      userId: account.id,
      ipAddress: ipAddress ?? undefined,
    }).catch(() => {})
  } catch {
    // Non-blocking: outer error guard
  }

  return { account }
}

/**
 * Check if a mobile number is registered in citizen.account or master.land_owner.
 */
export async function findCitizenByMobile(mobileDigits: string): Promise<any | null> {
  const cleanMobile = mobileDigits.replace(/\D/g, '')
  if (!cleanMobile || cleanMobile.length < 10) return null

  return await Container.citizenRepository.findAccountByMobile(cleanMobile)
}
