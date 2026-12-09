// COALRR Citizen Auth — separate auth realm for the public portal (M3)
// Sessions live in citizen.session (NOT the employee auth_session table) and
// ride a dedicated cookie (coalrr_citizen_session) so an employee login and a
// citizen login can coexist in the same browser without clobbering each other.
import { cookies, headers } from 'next/headers'
import type { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { cache } from 'react'
import { authConfig } from '@/core/config/auth.config'
import { securityConfig } from '@/core/config/security.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Audit } from '@/core/audit/services/AuditService'
import { getRealIp } from '@/core/audit/utils/getRealIp'
import { Container } from '@/core/di/Container'
import { nowEpoch } from '@/shared/utils/epoch'
import { rethrowIfNextControlFlowError } from '@/lib/utils/nextjs-errors'
import { isCookieSecure, type CookieRequestLike } from '@/lib/utils/cookie'

export { isCookieSecure }

export const CITIZEN_SESSION_COOKIE = authConfig.cookies.citizenSession
const CITIZEN_SESSION_TTL_MS = 24 * 60 * 60 * 1000 // 24h — citizen sessions are shorter-lived than employee ones
const RAW_PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/

function isValidEncryptedToken(token: string): boolean {
  try {
    const decoded = Buffer.from(token.trim(), 'base64url').toString('utf8')
    const parts = decoded.split(':')
    return parts.length === 3 && Boolean(parts[0] && parts[1] && parts[2])
  } catch {
    return false
  }
}

export function getExpiredCitizenCookieOpts(reqOrProto?: CookieRequestLike | string | null) {
  return {
    maxAge: 0,
    path: '/',
    expires: new Date(0),
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isCookieSecure(reqOrProto),
  }
}

export function clearCitizenCookiesOnResponse<T extends NextResponse>(
  response: T,
  reqOrProto?: CookieRequestLike | string | null
): T {
  const expiredOpts = getExpiredCitizenCookieOpts(reqOrProto)
  response.cookies.set(CITIZEN_SESSION_COOKIE, '', expiredOpts)
  response.cookies.set(authConfig.cookies.citizenSessionTimestamp, '', expiredOpts)
  return response
}

function clearCitizenCookies(cookieStore: Awaited<ReturnType<typeof cookies>>): void {
  const expiredOpts = getExpiredCitizenCookieOpts()
  cookieStore.set(CITIZEN_SESSION_COOKIE, '', expiredOpts)
  cookieStore.set(authConfig.cookies.citizenSessionTimestamp, '', expiredOpts)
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
export const getCurrentCitizen = cache(async function (): Promise<CitizenAuthUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(CITIZEN_SESSION_COOKIE)?.value
  if (!token) return null

  const session = await Container.citizenRepository.findSessionByToken(token)
  if (!session) return null

  // 1. Hard expiry check (absolute TTL)
  if (session.expires_at < new Date()) {
    await Container.citizenRepository.deleteSessionByToken(token).catch((err) => {
      console.warn('[citizen-auth] Failed to delete expired citizen session:', err)
    })
    return null
  }

  // 2. Server-side sliding inactivity timeout check
  const tsCookieRaw = cookieStore.get(authConfig.cookies.citizenSessionTimestamp)?.value
  const parsedCookieTs = tsCookieRaw ? Number(tsCookieRaw) : NaN
  const sessionWithActivity = session as typeof session & {
    last_activity_at?: Date | number | string | null
    updt_ts?: Date | number | string | null
  }
  const rawActivity =
    sessionWithActivity.last_activity_at ??
    sessionWithActivity.updt_ts ??
    (!Number.isNaN(parsedCookieTs) && parsedCookieTs > 0 ? parsedCookieTs : null) ??
    session.entry_ts ??
    null

  const lastActivityMs =
    rawActivity instanceof Date
      ? rawActivity.getTime()
      : typeof rawActivity === 'number'
      ? rawActivity
      : typeof rawActivity === 'string'
      ? Number(rawActivity)
      : null

  if (lastActivityMs !== null && !Number.isNaN(lastActivityMs)) {
    const maxIdleMs = authConfig.idleTimeout.citizenMinutes * 60 * 1000
    const idleMs = Date.now() - lastActivityMs

    if (idleMs > maxIdleMs) {
      await Container.citizenRepository.deleteSessionByToken(token).catch((err) => {
        console.warn('[citizen-auth] Failed to delete idle-expired citizen session:', err)
      })
      try {
        clearCitizenCookies(cookieStore)
      } catch (err) {
        rethrowIfNextControlFlowError(err)
        console.warn('[citizen-auth] Unable to clear citizen cookies on idle expiry:', err)
      }
      console.warn('[citizen-auth] Citizen session expired due to inactivity', {
        citizen_id: session.citizen_id,
        idle_ms: idleMs,
        max_idle_ms: maxIdleMs,
      })
      try {
        const ipAddress = await getRealIp().catch((err) => {
          rethrowIfNextControlFlowError(err)
          console.warn('[citizen-auth] Failed to resolve IP for idle expiry audit:', err)
          return undefined
        })
        await Audit.logCustomAction({
          activity: 'Citizen session expired (inactivity timeout)',
          userId: session.citizen_id,
          ipAddress: ipAddress ?? undefined,
        }).catch((err) => {
          console.warn('[citizen-auth] Failed to audit citizen idle expiry:', err)
        })
      } catch (err) {
        rethrowIfNextControlFlowError(err)
        console.warn('[citizen-auth] Unexpected error during citizen idle expiry audit:', err)
      }
      return null
    }

    if (idleMs >= securityConfig.sessionActivityDebounceMs) {
      const repoWithTouch = Container.citizenRepository as typeof Container.citizenRepository & {
        touchSession?: (sessionId: string) => Promise<void>
      }
      if (typeof repoWithTouch.touchSession === 'function') {
        repoWithTouch.touchSession(session.id).catch((err) => {
          console.warn('[citizen-auth] Failed to touch citizen session activity:', err)
        })
      } else {
        import('@/lib/db')
          .then(({ db }) =>
            db.session.update({
              where: { id: session.id },
              data: { expires_at: session.expires_at },
            })
          )
          .catch((err) => {
            console.warn('[citizen-auth] Failed to touch citizen session activity:', err)
          })
      }
    }
  }

  const account = await Container.citizenRepository.findAccountById(session.citizen_id)
  if (!account || account.status !== 'ACTIVE') return null

  let plainPan: string | null = null
  if (account.pan_number_enc) {
    try {
      plainPan = IdentityCryptoService.decrypt(account.pan_number_enc)
    } catch (err) {
      console.warn('[citizen-auth] Failed to decrypt citizen PAN:', err)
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
    } catch (err) {
      console.warn('[citizen-auth] Failed fallback pan_last4 lookup from land_owner:', err)
    }
  }

  let plainMobile: string | null = null
  if (account.mobile_number_enc) {
    try {
      plainMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
    } catch (err) {
      console.warn('[citizen-auth] Failed to decrypt citizen mobile:', err)
      plainMobile = null
    }
  }

  // Auto-heal: Only re-encrypt if stored pan_number_enc is plaintext PAN lacking base64url iv:authTag:ciphertext structure
  const storedPanEnc = account.pan_number_enc?.trim()
  if (plainPan && storedPanEnc && RAW_PAN_REGEX.test(storedPanEnc) && !isValidEncryptedToken(storedPanEnc)) {
    try {
      const freshEnc = IdentityCryptoService.encrypt(plainPan)
      if (freshEnc) {
        await Container.citizenRepository.upsertAccount({
          pan_hash: account.pan_hash,
          pan_number_enc: freshEnc,
          kyc_status: account.kyc_status,
          status: account.status,
          updt_ts: nowEpoch(),
          updt_by: 'citizen-auth-autoheal',
        })
      }
    } catch (err) {
      console.warn('[citizen-auth] Failed to auto-heal plaintext PAN encryption:', err)
    }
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
})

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
  let reqProto: string | null = null
  try {
    const ipAddress = await getRealIp()
    const h = await headers()
    reqProto = h.get('x-forwarded-proto')
    if (!reqProto) {
      const originOrRef = h.get('origin') || h.get('referer')
      if (originOrRef?.startsWith('https://')) reqProto = 'https'
      else if (originOrRef?.startsWith('http://')) reqProto = 'http'
    }
    await Audit.logCustomAction({
      activity: 'Citizen logged in',
      userId: citizen_id,
      ipAddress: ipAddress ?? undefined,
      userAgent: h.get('user-agent') ?? undefined,
    }).catch((err) => {
      // Non-blocking: audit failure does not break citizen login
      console.warn('[citizen-auth] Non-fatal audit logging failure on citizen login:', err)
    })
  } catch (err) {
    rethrowIfNextControlFlowError(err)
    // Non-blocking: header retrieval or audit error logged as warning
    console.warn('[citizen-auth] Non-fatal error preparing citizen login audit:', err)
  }

  const cookieOpts = {
    httpOnly: true as const,
    sameSite: 'lax' as const,
    path: '/' as const,
    expires: expires_at,
    secure: isCookieSecure(reqProto),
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
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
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
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  })
}

/** Destroy the current citizen session (token row + cookie). */
export async function destroyCitizenSession(): Promise<void> {
  const cookieStore = await cookies()
  const token = cookieStore.get(CITIZEN_SESSION_COOKIE)?.value
  if (token) {
    // F-07: Non-blocking session destruction in DB
    await Container.citizenRepository.deleteSessionByToken(token).catch((err) => {
      console.warn('[citizen-auth] Non-fatal error deleting citizen session on logout:', err)
    })
  }
  clearCitizenCookies(cookieStore)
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
      } catch (err) {
        console.warn('[citizen-auth] Failed to decrypt existing mobile during KYC binding:', err)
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
        console.warn('[citizen-auth] Citizen consent record non-fatal error:', e)
      })
    } catch (err) {
      // Guard against unexpected runtime error
      console.warn('[citizen-auth] Unexpected error recording citizen consent:', err)
    }

    // F-07: Non-blocking audit logging
    await Audit.logCustomAction({
      activity: 'Citizen KYC binding & Consent (PAN + verified mobile)',
      userId: account.id,
      ipAddress: ipAddress ?? undefined,
    }).catch((err) => {
      console.warn('[citizen-auth] Non-fatal audit logging failure during KYC binding:', err)
    })
  } catch (err) {
    rethrowIfNextControlFlowError(err)
    // Non-blocking: outer error guard
    console.warn('[citizen-auth] Non-fatal error in KYC consent/audit block:', err)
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
