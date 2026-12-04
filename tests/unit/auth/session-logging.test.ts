import { describe, it, expect, vi, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { Audit } from '@/core/audit/services/AuditService'
import { getCurrentUser, destroySession, SESSION_COOKIE } from '@/lib/auth'

const mockCookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => Promise.resolve(mockCookieStore)),
  headers: vi.fn(() => Promise.resolve(new Headers({ 'user-agent': 'vitest-agent' }))),
}))

describe('src/lib/auth.ts structured warning logging (Plan 15.01)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('logs structured warnings when idle session cleanup or audit fails in getCurrentUser()', async () => {
    mockCookieStore.get.mockReturnValueOnce({ value: 'expired-staff-token' })
    vi.spyOn(db.auth_session, 'findUnique').mockResolvedValueOnce({
      auth_session_id: 'auth-sess-1',
      token: 'expired-staff-token',
      user_id: 42,
      expires_at: new Date(Date.now() + 60_000),
      last_activity_at: new Date(Date.now() - 45 * 60 * 1000), // 45m > 30m enterprise limit
      user: {
        user_id: 42,
        tenant_id: 'coalrr-ecl',
      },
    } as any)
    vi.spyOn(db.auth_session, 'deleteMany').mockRejectedValueOnce(new Error('DB transient error'))
    vi.spyOn(Audit, 'logCustomAction').mockRejectedValueOnce(new Error('Audit transient error'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const user = await getCurrentUser()
    expect(user).toBeNull()
    expect(mockCookieStore.delete).toHaveBeenCalledWith(SESSION_COOKIE)
    expect(warnSpy).toHaveBeenCalledWith(
      '[auth] Failed to delete idle-expired session from DB:',
      expect.any(Error)
    )
    expect(warnSpy).toHaveBeenCalledWith(
      '[auth] Failed to audit idle-expired session:',
      expect.any(Error)
    )
    warnSpy.mockRestore()
  })

  it('logs structured warnings when DB cleanup or audit fails in destroySession()', async () => {
    mockCookieStore.get.mockReturnValueOnce({ value: 'logout-token' })
    vi.spyOn(db.auth_session, 'findUnique').mockResolvedValueOnce({
      auth_session_id: 'auth-sess-2',
      token: 'logout-token',
      user_id: 99,
    } as any)
    vi.spyOn(db.auth_session, 'deleteMany').mockRejectedValueOnce(new Error('DB delete failed'))
    vi.spyOn(Audit, 'logCustomAction').mockRejectedValueOnce(new Error('Audit write failed'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await destroySession()
    expect(mockCookieStore.delete).toHaveBeenCalledWith(SESSION_COOKIE)
    expect(warnSpy).toHaveBeenCalledWith(
      '[auth] Failed to delete session on logout:',
      expect.any(Error)
    )
    expect(warnSpy).toHaveBeenCalledWith(
      '[auth] Failed to audit user logout:',
      expect.any(Error)
    )
    warnSpy.mockRestore()
  })
})
