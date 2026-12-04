import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PermissionCache } from '@/core/authorization/cache/PermissionCache'
import { securityConfig } from '@/core/config/security.config'
import { GET, POST } from '@/app/api/authorization/cache/route'
import { getCurrentUser } from '@/lib/auth'
import { authService } from '@/infrastructure/di/Container'
import { CachedPermissions } from '@/core/authorization/types'
import { NextRequest } from 'next/server'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  Container: {},
  authService: {
    can: vi.fn(),
    canAny: vi.fn(),
  },
}))

const payload = (suffix: string): CachedPermissions => ({
  roles: [`Role ${suffix}`],
  permissions: [`perm.${suffix}`],
})

const adminUser = {
  id: '1',
  name: 'Cache Admin',
  email: 'admin@coalrr.gov.in',
  roles: ['Super Admin'],
  permissions: ['permission.manage'],
} as any

const url = 'http://localhost/api/authorization/cache'

function post(body: unknown) {
  return new NextRequest(url, {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('PermissionCache TTL + invalidation', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    PermissionCache.setTtlMs()
    PermissionCache.invalidateAll()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns null for an unknown user', async () => {
    expect(await PermissionCache.get('nobody')).toBeNull()
  })

  it('returns cached permissions before expiry', async () => {
    await PermissionCache.set('u1', payload('a'))
    expect(await PermissionCache.get('u1')).toEqual(payload('a'))
  })

  it('expires entries after the TTL and drops them on read', async () => {
    PermissionCache.setTtlMs(500)
    await PermissionCache.set('u1', payload('a'))
    vi.advanceTimersByTime(499)
    expect(await PermissionCache.get('u1')).toEqual(payload('a'))
    vi.advanceTimersByTime(2)
    expect(await PermissionCache.get('u1')).toBeNull()
  })

  it('uses securityConfig.permissionCache.ttlSeconds as the default TTL', async () => {
    PermissionCache.setTtlMs() // restore config default
    await PermissionCache.set('u1', payload('a'))
    vi.advanceTimersByTime((securityConfig.permissionCache.ttlSeconds - 1) * 1000)
    expect(await PermissionCache.get('u1')).toEqual(payload('a'))
    vi.advanceTimersByTime(1001)
    expect(await PermissionCache.get('u1')).toBeNull()
  })

  it('invalidate(user_id) removes only that user', async () => {
    await PermissionCache.set('u1', payload('a'))
    await PermissionCache.set('u2', payload('b'))
    await PermissionCache.invalidate('u1')
    expect(await PermissionCache.get('u1')).toBeNull()
    expect(await PermissionCache.get('u2')).toEqual(payload('b'))
  })

  it('invalidateAll clears every entry', async () => {
    await PermissionCache.set('u1', payload('a'))
    await PermissionCache.set('u2', payload('b'))
    expect(PermissionCache.size).toBe(2)
    await PermissionCache.invalidateAll()
    expect(PermissionCache.size).toBe(0)
    expect(await PermissionCache.get('u1')).toBeNull()
    expect(await PermissionCache.get('u2')).toBeNull()
  })

  it('setTtlMs(undefined) restores the configured default', async () => {
    PermissionCache.setTtlMs(1000)
    PermissionCache.setTtlMs()
    await PermissionCache.set('u1', payload('a'))
    // A 1s TTL would have expired by now — surviving proves the default was restored.
    vi.advanceTimersByTime(2000)
    expect(await PermissionCache.get('u1')).toEqual(payload('a'))
    // …and the entry still dies at the configured default bound.
    vi.advanceTimersByTime((securityConfig.permissionCache.ttlSeconds - 2) * 1000 + 1)
    expect(await PermissionCache.get('u1')).toBeNull()
  })
})

describe('GET /api/authorization/cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    PermissionCache.setTtlMs()
    PermissionCache.invalidateAll()
  })

  it('returns 401 when unauthenticated', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null)
    const res = await GET()
    expect(res.status).toBe(401)
  })

  it('returns 403 when lacking permission.manage and role.manage', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: '46',
      name: 'Land Officer',
      roles: ['Land Officer LRE'],
      permissions: ['proposal.approve'],
    } as any)
    vi.mocked(authService.canAny).mockResolvedValue(false)

    const res = await GET()
    expect(res.status).toBe(403)
  })

  it('returns 200 with ttl_seconds and entry count for a cache admin', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(adminUser)
    vi.mocked(authService.canAny).mockResolvedValue(true)
    await PermissionCache.set('u1', payload('a'))

    const res = await GET()
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.ttl_seconds).toBe(securityConfig.permissionCache.ttlSeconds)
    expect(data.entries).toBe(1)
  })
})

describe('POST /api/authorization/cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    PermissionCache.setTtlMs()
    PermissionCache.invalidateAll()
  })

  it('returns 401 when unauthenticated', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null)
    const res = await POST(post({ scope: 'all' }))
    expect(res.status).toBe(401)
  })

  it('returns 403 when lacking permission.manage and role.manage', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: '46',
      name: 'Land Officer',
      roles: ['Land Officer LRE'],
      permissions: ['proposal.approve'],
    } as any)
    vi.mocked(authService.canAny).mockResolvedValue(false)

    const res = await POST(post({ scope: 'all' }))
    expect(res.status).toBe(403)
  })

  it('returns 400 on an invalid payload', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(adminUser)
    vi.mocked(authService.canAny).mockResolvedValue(true)

    const res = await POST(post({ scope: 'everyone' }))
    expect(res.status).toBe(400)
  })

  it('returns 400 when scope "user" omits user_id', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(adminUser)
    vi.mocked(authService.canAny).mockResolvedValue(true)

    const res = await POST(post({ scope: 'user' }))
    expect(res.status).toBe(400)
  })

  it('scope "user" invalidates only the target user without restart', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(adminUser)
    vi.mocked(authService.canAny).mockResolvedValue(true)
    await PermissionCache.set('46', payload('a'))
    await PermissionCache.set('47', payload('b'))

    const res = await POST(post({ scope: 'user', user_id: '46' }))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({ success: true, scope: 'user', user_id: '46' })

    expect(await PermissionCache.get('46')).toBeNull()
    expect(await PermissionCache.get('47')).toEqual(payload('b'))
  })

  it('scope "all" invalidates every cached user', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(adminUser)
    vi.mocked(authService.canAny).mockResolvedValue(true)
    await PermissionCache.set('46', payload('a'))
    await PermissionCache.set('47', payload('b'))

    const res = await POST(post({ scope: 'all' }))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({ success: true, scope: 'all' })

    expect(PermissionCache.size).toBe(0)
    expect(await PermissionCache.get('46')).toBeNull()
    expect(await PermissionCache.get('47')).toBeNull()
  })
})
