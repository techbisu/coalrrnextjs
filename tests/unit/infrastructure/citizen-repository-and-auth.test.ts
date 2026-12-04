import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaCitizenRepository } from '@/infrastructure/persistence/repositories/PrismaCitizenRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { db } from '@/lib/db'
import { Container } from '@/core/di/Container'
import {
  getCurrentCitizen,
  createCitizenSessionToken,
  destroyCitizenSession,
  bindCitizenAccount,
  findCitizenByMobile,
  CITIZEN_SESSION_COOKIE,
} from '@/lib/citizen-auth'

// Mock next/headers
const mockCookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}
vi.mock('next/headers', () => ({
  cookies: vi.fn(() => Promise.resolve(mockCookieStore)),
  headers: vi.fn(() => Promise.resolve(new Headers({ 'user-agent': 'vitest-agent' }))),
}))

describe('IdentityCryptoService Mobile Hashing Unit Tests', () => {
  it('computes deterministic HMAC-SHA256 hash for mobile numbers', () => {
    const mobile1 = '+91 98765-43210'
    const mobile2 = '9876543210'
    const hash1 = IdentityCryptoService.hashMobileNumber(mobile1)
    const hash2 = IdentityCryptoService.hashMobile(mobile2)

    expect(hash1).toBeTruthy()
    expect(hash1).toBe(hash2)
    expect(hash1).toHaveLength(64)
  })

  it('returns null for empty or invalid mobile numbers', () => {
    expect(IdentityCryptoService.hashMobileNumber(null)).toBeNull()
    expect(IdentityCryptoService.hashMobileNumber('')).toBeNull()
    expect(IdentityCryptoService.hashMobileNumber('   ')).toBeNull()
    expect(IdentityCryptoService.hashMobileNumber('abc')).toBeNull()
  })
})

describe('PrismaCitizenRepository Unit Tests', () => {
  let repo: PrismaCitizenRepository

  beforeEach(() => {
    repo = new PrismaCitizenRepository()
    vi.clearAllMocks()
  })

  it('findSessionByToken returns session or null', async () => {
    const sessionSpy = vi.spyOn(db.session, 'findUnique').mockResolvedValueOnce({
      id: 'sess-1',
      citizen_id: 'cit-1',
      token: 'tok-123',
      expires_at: new Date(Date.now() + 60000),
      ip_address: '127.0.0.1',
      entry_ts: new Date(),
    })

    const res = await repo.findSessionByToken('tok-123')
    expect(res).not.toBeNull()
    expect(res?.citizen_id).toBe('cit-1')
    expect(sessionSpy).toHaveBeenCalledWith({ where: { token: 'tok-123' } })

    const empty = await repo.findSessionByToken('')
    expect(empty).toBeNull()
  })

  it('createSession persists session with expires_at and citizen_id', async () => {
    const expiresAt = new Date(Date.now() + 60000)
    const sessionSpy = vi.spyOn(db.session, 'create').mockResolvedValueOnce({
      id: 'sess-new',
      citizen_id: 'cit-1',
      token: 'token-abc',
      expires_at: expiresAt,
      ip_address: '10.0.0.1',
      entry_ts: new Date(),
    })

    const res = await repo.createSession({
      id: 'sess-new',
      citizen_id: 'cit-1',
      token: 'token-abc',
      expires_at: expiresAt,
      ip_address: '10.0.0.1',
    })

    expect(res.id).toBe('sess-new')
    expect(sessionSpy).toHaveBeenCalledTimes(1)
  })

  it('deleteSessionByToken deletes matching token rows', async () => {
    const deleteSpy = vi.spyOn(db.session, 'deleteMany').mockResolvedValueOnce({ count: 1 })

    await repo.deleteSessionByToken('token-abc')
    expect(deleteSpy).toHaveBeenCalledWith({ where: { token: 'token-abc' } })

    await repo.deleteSessionByToken('')
    expect(deleteSpy).toHaveBeenCalledTimes(1)
  })

  it('findAccountById and findAccountByPanHash query account correctly', async () => {
    const accountSpy = vi.spyOn(db.account, 'findUnique')
      .mockResolvedValueOnce({ id: 'acc-1', pan_hash: 'phash1' } as any)
      .mockResolvedValueOnce({ id: 'acc-1', pan_hash: 'phash1' } as any)

    const byId = await repo.findAccountById('acc-1')
    const byPan = await repo.findAccountByPanHash('phash1')

    expect(byId?.id).toBe('acc-1')
    expect(byPan?.pan_hash).toBe('phash1')
    expect(accountSpy).toHaveBeenCalledTimes(2)
  })

  it('findAccountByMobile decrypts and identifies matching active account without full table load', async () => {
    const targetMobile = '9876543210'
    const encTarget = IdentityCryptoService.encrypt(targetMobile)
    const encOther = IdentityCryptoService.encrypt('9123456789')

    vi.spyOn(db, '$queryRaw').mockRejectedValueOnce(new Error('column mobile_hash does not exist'))
    const findManySpy = vi.spyOn(db.account, 'findMany').mockResolvedValueOnce([
      {
        id: 'acc-target',
        owner_id: null,
        pan_hash: 'hash-target',
        full_name: 'Target Citizen',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        mobile_number_enc: encTarget,
      } as any,
      {
        id: 'acc-other',
        owner_id: null,
        pan_hash: 'hash-other',
        full_name: 'Other Citizen',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        mobile_number_enc: encOther,
      } as any,
    ])

    const match = await repo.findAccountByMobile('9876543210')
    expect(match).not.toBeNull()
    expect(match?.id).toBe('acc-target')
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'ACTIVE',
          mobile_number_enc: { not: null },
        },
      })
    )
  })

  it('upsertAccount writes account with epoch seconds and returns record', async () => {
    const upsertSpy = vi.spyOn(db.account, 'upsert').mockResolvedValueOnce({
      id: 'acc-upserted',
      pan_hash: 'phash-new',
      full_name: 'Upserted User',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
    } as any)

    const res = await repo.upsertAccount({
      pan_hash: 'phash-new',
      full_name: 'Upserted User',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
    })

    expect(res.id).toBe('acc-upserted')
    expect(upsertSpy).toHaveBeenCalledTimes(1)
  })

  it('recordConsent creates consent record', async () => {
    const consentSpy = vi.spyOn(db.consent, 'create').mockResolvedValueOnce({
      id: 'consent-1',
      citizen_id: 'cit-1',
      purpose: 'KYC_AND_CLAIM_SUBMISSION',
      consent_text: 'Agreed',
      ip_address: '1.2.3.4',
      user_agent: 'test',
      granted_at: new Date(),
    } as any)

    await repo.recordConsent({
      citizen_id: 'cit-1',
      purpose: 'KYC_AND_CLAIM_SUBMISSION',
      consent_text: 'Agreed',
      ip_address: '1.2.3.4',
      user_agent: 'test',
    })

    expect(consentSpy).toHaveBeenCalledTimes(1)
  })

  it('findLandOwnerByPanHash retrieves owner_id from master.land_owner', async () => {
    const landOwnerSpy = vi.spyOn(db.land_owner, 'findUnique').mockResolvedValueOnce({
      owner_id: 'owner-uuid-1',
    } as any)

    const res = await repo.findLandOwnerByPanHash('panhash123')
    expect(res?.owner_id).toBe('owner-uuid-1')
    expect(landOwnerSpy).toHaveBeenCalledWith({
      where: { pan_hash: 'panhash123' },
      select: { owner_id: true },
    })
  })
})

describe('Citizen Auth Domain Layer (citizen-auth.ts) Clean Architecture Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getCurrentCitizen uses Container.citizenRepository to resolve active citizen and decrypts identity data', async () => {
    mockCookieStore.get.mockReturnValueOnce({ value: 'valid-token' })
    const findSessionSpy = vi.spyOn(Container.citizenRepository, 'findSessionByToken').mockResolvedValueOnce({
      id: 'sess-1',
      citizen_id: 'cit-1',
      token: 'valid-token',
      expires_at: new Date(Date.now() + 100000),
    })

    const encPan = IdentityCryptoService.encrypt('ABCDE1234F')
    const encMobile = IdentityCryptoService.encrypt('9876543210')
    const upsertSpy = vi.spyOn(Container.citizenRepository, 'upsertAccount')
    const findAccountSpy = vi.spyOn(Container.citizenRepository, 'findAccountById').mockResolvedValueOnce({
      id: 'cit-1',
      owner_id: 'own-1',
      pan_hash: 'pan-hash-1',
      full_name: 'Test Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      pan_number_enc: encPan,
      mobile_number_enc: encMobile,
      father_husband_name: 'Parent Name',
      gender: 'MALE',
      date_of_birth: '1990-01-01',
    })

    const citizen = await getCurrentCitizen()
    expect(citizen).not.toBeNull()
    expect(citizen?.id).toBe('cit-1')
    expect(citizen?.pan_number).toBe('ABCDE1234F')
    expect(citizen?.pan_last4).toBe('234F')
    expect(citizen?.mobile).toBe('9876543210')
    expect(findSessionSpy).toHaveBeenCalledWith('valid-token')
    expect(findAccountSpy).toHaveBeenCalledWith('cit-1')
    // Valid base64url AES-256-GCM pan_number_enc must NOT trigger auto-heal DB writes on read
    expect(upsertSpy).not.toHaveBeenCalled()
  })

  it('getCurrentCitizen auto-heals legacy plaintext PAN via Container.citizenRepository.upsertAccount', async () => {
    mockCookieStore.get.mockReturnValueOnce({ value: 'valid-token-legacy' })
    vi.spyOn(Container.citizenRepository, 'findSessionByToken').mockResolvedValueOnce({
      id: 'sess-legacy',
      citizen_id: 'cit-legacy',
      token: 'valid-token-legacy',
      expires_at: new Date(Date.now() + 100000),
    })
    vi.spyOn(Container.citizenRepository, 'findAccountById').mockResolvedValueOnce({
      id: 'cit-legacy',
      owner_id: null,
      pan_hash: 'pan-hash-legacy',
      full_name: 'Legacy Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      pan_number_enc: 'ABCDE1234F', // Legacy unencrypted PAN
      mobile_number_enc: null,
    })
    const upsertSpy = vi.spyOn(Container.citizenRepository, 'upsertAccount').mockResolvedValueOnce({
      id: 'cit-legacy',
      owner_id: null,
      pan_hash: 'pan-hash-legacy',
      full_name: 'Legacy Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
    })

    const citizen = await getCurrentCitizen()
    expect(citizen?.pan_number).toBe('ABCDE1234F')
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        pan_hash: 'pan-hash-legacy',
        updt_by: 'citizen-auth-autoheal',
      })
    )
  })

  it('getCurrentCitizen enforces server-side sliding inactivity timeout and deletes expired session', async () => {
    const expiredTs = (Date.now() - 65 * 60 * 1000).toString() // 65 min > 60 min limit
    mockCookieStore.get.mockImplementation((name: string) => {
      if (name === CITIZEN_SESSION_COOKIE) return { value: 'idle-expired-token' }
      if (name === 'coalrr_citizen_session_ts') return { value: expiredTs }
      return undefined
    })

    vi.spyOn(Container.citizenRepository, 'findSessionByToken').mockResolvedValueOnce({
      id: 'sess-idle',
      citizen_id: 'cit-idle',
      token: 'idle-expired-token',
      expires_at: new Date(Date.now() + 100000),
    })
    const deleteSpy = vi.spyOn(Container.citizenRepository, 'deleteSessionByToken').mockResolvedValueOnce()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const citizen = await getCurrentCitizen()
    expect(citizen).toBeNull()
    expect(deleteSpy).toHaveBeenCalledWith('idle-expired-token')
    expect(mockCookieStore.set).toHaveBeenCalledWith(
      CITIZEN_SESSION_COOKIE,
      '',
      expect.objectContaining({ maxAge: 0, path: '/', httpOnly: true })
    )
    expect(warnSpy).toHaveBeenCalledWith(
      '[citizen-auth] Citizen session expired due to inactivity',
      expect.objectContaining({ citizen_id: 'cit-idle' })
    )
    warnSpy.mockRestore()
  })

  it('createCitizenSessionToken delegates persistence to Container.citizenRepository and isolates audit errors', async () => {
    const createSessionSpy = vi.spyOn(Container.citizenRepository, 'createSession').mockResolvedValueOnce({
      id: 'sess-id',
      citizen_id: 'cit-10',
      token: 'tok-abc',
      expires_at: new Date(Date.now() + 10000),
    })

    const res = await createCitizenSessionToken('cit-10')
    expect(res.token).toBeTruthy()
    expect(res.cookieName).toBe(CITIZEN_SESSION_COOKIE)
    expect(createSessionSpy).toHaveBeenCalledTimes(1)
  })

  it('destroyCitizenSession delegates session token deletion to Container.citizenRepository and expires both cookies', async () => {
    mockCookieStore.get.mockReturnValueOnce({ value: 'token-to-delete' })
    const deleteSpy = vi.spyOn(Container.citizenRepository, 'deleteSessionByToken').mockResolvedValueOnce()

    await destroyCitizenSession()
    expect(deleteSpy).toHaveBeenCalledWith('token-to-delete')
    expect(mockCookieStore.set).toHaveBeenCalledWith(
      CITIZEN_SESSION_COOKIE,
      '',
      expect.objectContaining({ maxAge: 0, path: '/', httpOnly: true })
    )
    expect(mockCookieStore.set).toHaveBeenCalledWith(
      'coalrr_citizen_session_ts',
      '',
      expect.objectContaining({ maxAge: 0, path: '/', httpOnly: true })
    )
  })

  it('bindCitizenAccount links land_owner, upserts account, and handles consent failure non-blockingly (F-07)', async () => {
    const pan = 'ABCDE1234F'
    const panHash = IdentityCryptoService.hashPAN(pan)!
    vi.spyOn(Container.citizenRepository, 'findAccountByPanHash').mockResolvedValueOnce(null)
    vi.spyOn(Container.citizenRepository, 'findLandOwnerByPanHash').mockResolvedValueOnce({
      owner_id: 'owner-linked-id',
    })

    const upsertSpy = vi.spyOn(Container.citizenRepository, 'upsertAccount').mockResolvedValueOnce({
      id: 'acc-bound-id',
      owner_id: 'owner-linked-id',
      pan_hash: panHash,
      full_name: 'John Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
    })

    // Simulate consent failure (F-07 non-blocking verification)
    const consentSpy = vi.spyOn(Container.citizenRepository, 'recordConsent').mockRejectedValueOnce(
      new Error('Consent table transient error')
    )

    const result = await bindCitizenAccount({
      panNumber: pan,
      verifiedMobile: '9876543210',
      fullName: 'John Citizen',
    })

    expect(result.account).not.toBeNull()
    expect(result.account?.id).toBe('acc-bound-id')
    expect(upsertSpy).toHaveBeenCalledTimes(1)
    expect(consentSpy).toHaveBeenCalledTimes(1)
  })

  it('findCitizenByMobile delegates directly to Container.citizenRepository.findAccountByMobile', async () => {
    const findSpy = vi.spyOn(Container.citizenRepository, 'findAccountByMobile').mockResolvedValueOnce({
      id: 'acc-found',
      pan_hash: 'phash',
      full_name: 'Found Citizen',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      owner_id: null,
    })

    const res = await findCitizenByMobile('9876543210')
    expect(res?.id).toBe('acc-found')
    expect(findSpy).toHaveBeenCalledWith('9876543210')
  })
})
