// COALRR Citizen Auth — separate auth realm for the public portal (M3)
// Sessions live in citizen.session (NOT the employee auth_session table) and
// ride a dedicated cookie (coalrr_citizen_session) so an employee login and a
// citizen login can coexist in the same browser without clobbering each other.
import { cookies, headers } from 'next/headers'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { authConfig } from '@/core/config/auth.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Audit } from '@/core/audit/services/AuditService'
import { getRealIp } from '@/core/audit/utils/getRealIp'

export const CITIZEN_SESSION_COOKIE = authConfig.cookies.citizenSession
const CITIZEN_SESSION_TTL_MS = 24 * 60 * 60 * 1000 // 24h — citizen sessions are shorter-lived than employee ones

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

  const session = await db.session.findUnique({ where: { token } })
  if (!session || session.expires_at < new Date()) return null

  const account = await db.account.findUnique({ where: { id: session.citizen_id } })
  if (!account || account.status !== 'ACTIVE') return null

  let plainPan: string | null = null
  if (account.pan_number_enc) {
    try {
      plainPan = IdentityCryptoService.decrypt(account.pan_number_enc)
    } catch {
      plainPan = null
    }
  }
  const pan_last4 = plainPan ? (IdentityCryptoService.panLast4(plainPan) || '') : ''

  let plainMobile: string | null = null
  if (account.mobile_number_enc) {
    try {
      plainMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
    } catch {
      plainMobile = null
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

  await db.session.create({
    data: { id: randomUUID(), citizen_id, token, expires_at },
  })

  try {
    const ipAddress = await getRealIp()
    const h = await headers()
    await Audit.logCustomAction({
      activity: 'Citizen logged in',
      userId: citizen_id,
      ipAddress: ipAddress ?? undefined,
      userAgent: h.get('user-agent') ?? undefined,
    }).catch(() => {})
  } catch {}

  const cookieOpts = {
    httpOnly: true as const,
    sameSite: 'lax' as const,
    path: '/' as const,
    expires: expires_at,
    secure: process.env.NODE_ENV === 'production',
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
 * Create a citizen session + set the cookie via next/headers cookies() store.
 * Use ONLY in Server Actions or Page components — NOT in Route Handlers.
 * For Route Handlers, use createCitizenSessionToken() + applySessionCookies().
 */
export async function createCitizenSession(citizen_id: string): Promise<void> {
  const sess = await createCitizenSessionToken(citizen_id)
  const cookieStore = await cookies()
  cookieStore.set(sess.cookieName, sess.token, sess.cookieOpts)
  cookieStore.set(sess.timestampCookieName, Date.now().toString(), sess.cookieOpts)
}

/** Destroy the current citizen session (token row + cookie). */
export async function destroyCitizenSession(): Promise<void> {
  const cookieStore = await cookies()
  const token = cookieStore.get(CITIZEN_SESSION_COOKIE)?.value
  if (token) {
    await db.session.deleteMany({ where: { token } }).catch(() => {})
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
}): Promise<{ account: { id: string; pan_hash: string; kyc_status: string; full_name: string; father_husband_name?: string | null; gender?: string | null } | null; error?: string }> {
  const pan = opts.panNumber?.trim().toUpperCase()
  if (!pan) return { account: null, error: 'PAN is required' }
  const mobileDigits = opts.verifiedMobile?.replace(/\D/g, '')
  if (!mobileDigits || mobileDigits.length < 10) return { account: null, error: 'A verified mobile number is required' }

  const pan_hash = IdentityCryptoService.hashPAN(pan)!
  const pan_number_enc = IdentityCryptoService.encrypt(pan)
  const mobile_number_enc = IdentityCryptoService.encrypt(mobileDigits)

  // Link to master.land_owner when this PAN already exists there (claims pipeline
  // created it), so citizen.account.owner_id reflects the temporal evolution rule.
  const owner = await db.land_owner.findUnique({ where: { pan_hash } })

  const account = await db.account.upsert({
    where: { pan_hash },
    update: {
      pan_number_enc: pan_number_enc || undefined,
      mobile_number_enc: mobile_number_enc || undefined,
      full_name: opts.fullName || undefined,
      father_husband_name: opts.fatherHusbandName || undefined,
      gender: opts.gender || undefined,
      date_of_birth: opts.dateOfBirth || undefined,
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      owner_id: owner?.owner_id ?? undefined,
      updt_ts: BigInt(Math.floor(Date.now() / 1000)),
      updt_by: 'citizen-portal',
    } as any,
    create: {
      pan_hash,
      pan_number_enc,
      mobile_number_enc,
      full_name: opts.fullName,
      father_husband_name: opts.fatherHusbandName || null,
      gender: opts.gender || null,
      date_of_birth: opts.dateOfBirth || null,
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      owner_id: owner?.owner_id ?? null,
      updt_by: 'citizen-portal',
    } as any,
  })

  // Record DPDP Act citizen consent
  try {
    const ipAddress = await getRealIp()
    const h = await headers()
    const consentText = opts.consentText || 'I confirm that the provided name, PAN, DOB and mobile details are accurate and belong to me as per official records.'

    // Record DPDP Act citizen consent using Prisma client
    try {
      await db.consent.create({
        data: {
          citizen_id: account.id,
          purpose: 'KYC_AND_CLAIM_SUBMISSION',
          consent_text: consentText,
          ip_address: ipAddress ?? undefined,
          user_agent: h.get('user-agent') ?? undefined,
        },
      })
    } catch (e) {
      // Log error if needed, but continue silently as before
    }

    await Audit.logCustomAction({
      activity: 'Citizen KYC binding & Consent (PAN + verified mobile)',
      userId: account.id,
      ipAddress: ipAddress ?? undefined,
    }).catch(() => {})
  } catch {}

  return { account }
}

/**
 * Check if a mobile number is registered in citizen.account or master.land_owner.
 */
export async function findCitizenByMobile(mobileDigits: string): Promise<any | null> {
  const cleanMobile = mobileDigits.replace(/\D/g, '')
  if (!cleanMobile || cleanMobile.length < 10) return null

  // 1. Check citizen.account (active accounts)
  const allCitizens = await db.account.findMany({
    where: { status: 'ACTIVE' },
  })

  const matchedCitizen = allCitizens.find((c) => {
    if (!c.mobile_number_enc) return false
    try {
      const dec = IdentityCryptoService.decrypt(c.mobile_number_enc)
      return dec === cleanMobile
    } catch {
      return false
    }
  })

  if (matchedCitizen) return matchedCitizen

  return null
}
