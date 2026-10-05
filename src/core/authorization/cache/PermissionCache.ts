import { CachedPermissions } from '../types'
import { securityConfig } from '@/core/config/security.config'

const DEFAULT_TTL_MS = securityConfig.permissionCache.ttlSeconds * 1000

/**
 * Module-level state pinned to globalThis. Next.js dev (Turbopack) compiles
 * per-route bundles, so a plain module-level Map yields one instance PER
 * ROUTE — invalidations (app-level or admin endpoint) would never reach the
 * instances other routes read. globalThis restores one process-wide store.
 */
const globalForPermissionCache = globalThis as unknown as {
  __coalrrPermissionCache?: Map<string, { data: CachedPermissions; expires_at: number }>
}

/**
 * In-memory cache for user permissions and roles.
 * Designed to be swappable with Redis in the future.
 *
 * Freshness contract: the TTL bounds staleness from out-of-band writes
 * (seeds, manual SQL migrations) that bypass the app-level invalidators
 * (RoleService / PrismaRoleRepository / admin API). App-level writes MUST
 * keep calling invalidate()/invalidateAll() — the TTL is a safety net, not
 * a substitute. Admin escape hatch: POST /api/authorization/cache.
 */
class PermissionCacheService {
  private cache: Map<string, { data: CachedPermissions; expires_at: number }>
  private ttlMs = DEFAULT_TTL_MS

  constructor() {
    this.cache =
      globalForPermissionCache.__coalrrPermissionCache ??
      (globalForPermissionCache.__coalrrPermissionCache = new Map())
  }

  /**
   * Override the TTL (ms) at runtime — ops/test hook. Omit the argument to
   * restore the configured default (securityConfig.permissionCache.ttlSeconds).
   */
  setTtlMs(ttlMs?: number): void {
    this.ttlMs = ttlMs ?? DEFAULT_TTL_MS
  }

  /** Number of currently cached entries (admin status endpoint / tests). */
  get size(): number {
    return this.cache.size
  }

  async get(user_id: string): Promise<CachedPermissions | null> {
    const entry = this.cache.get(user_id)
    if (!entry) return null

    if (Date.now() > entry.expires_at) {
      this.cache.delete(user_id)
      return null
    }

    return entry.data
  }

  async set(user_id: string, data: CachedPermissions): Promise<void> {
    this.cache.set(user_id, {
      data,
      expires_at: Date.now() + this.ttlMs,
    })
  }

  async invalidate(user_id: string): Promise<void> {
    this.cache.delete(user_id)
  }

  async invalidateAll(): Promise<void> {
    this.cache.clear()
  }
}

export const PermissionCache = new PermissionCacheService()
