/**
 * Rate Limiter — tier-aware, Redis-backed with in-memory fallback.
 *
 * Architecture:
 * - In production (Redis available): uses ioredis MULTI/EXEC for atomic
 *   sliding-window counters. Fail-open or fail-closed per tier config.
 * - In development / Redis unavailable: falls back to in-memory Map.
 *   The same RateLimiter class is used; the backend is injected at boot time.
 *
 * Tiers (from securityConfig.rateLimiter):
 *   unauthenticated  30  req/min  fail-closed (block on Redis failure)
 *   citizen          60  req/min  fail-open   (allow on Redis failure)
 *   enterprise      120  req/min  fail-open   (allow on Redis failure)
 *   auth              5  req/min  fail-closed (brute-force protection)
 *   upload           10  req/min  fail-open
 *
 * Never import ioredis directly outside this file — if Redis is not configured,
 * the module gracefully degrades without crashing the application.
 */

import { securityConfig } from '@/core/config/security.config'
import { cacheConfig } from '@/core/config/cache.config'
import { disconnectRedisSafely, isRedisEnded, isRedisReady } from '@/lib/utils/redis'

// ─── Types ──────────────────────────────────────────────────────────────────

export type RateLimitTier = 'unauthenticated' | 'citizen' | 'enterprise' | 'auth' | 'upload'

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number     // Unix ms
  retryAfter?: number // seconds
  tier: RateLimitTier
  backend: 'redis' | 'memory'
}

interface RateLimitEntry {
  count: number
  resetAt: number
}

// ─── In-memory backend (dev / Redis unavailable) ────────────────────────────

class MemoryStore {
  private store = new Map<string, RateLimitEntry>()
  private cleanupTimer: ReturnType<typeof setInterval>

  constructor() {
    this.cleanupTimer = setInterval(() => this.cleanup(), 60_000)
    // Prevent the timer from blocking process exit in test environments
    if (typeof this.cleanupTimer === 'object' && 'unref' in this.cleanupTimer) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (this.cleanupTimer as any).unref()
    }
  }

  check(key: string, windowMs: number, maxRequests: number): RateLimitEntry & { allowed: boolean; remaining: number } {
    const now = Date.now()
    const entry = this.store.get(key)

    if (!entry || entry.resetAt <= now) {
      const resetAt = now + windowMs
      this.store.set(key, { count: 1, resetAt })
      return { count: 1, resetAt, allowed: true, remaining: maxRequests - 1 }
    }

    if (entry.count >= maxRequests) {
      return { ...entry, allowed: false, remaining: 0 }
    }

    entry.count++
    this.store.set(key, entry)
    return { ...entry, allowed: true, remaining: maxRequests - entry.count }
  }

  reset(key: string): void {
    this.store.delete(key)
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [key, entry] of this.store.entries()) {
      if (entry.resetAt <= now) this.store.delete(key)
    }
  }

  destroy(): void {
    clearInterval(this.cleanupTimer)
    this.store.clear()
  }
}

// ─── Redis backend (production) ─────────────────────────────────────────────

let _redisClient: import('ioredis').Redis | null = null
let _redisCircuitOpenUntil = 0

async function getRedisClient(): Promise<import('ioredis').Redis | null> {
  if (!cacheConfig.redisUrl || cacheConfig.isRedisEnabled === false) return null

  if (_redisClient) {
    if (isRedisReady(_redisClient)) return _redisClient
    if (!isRedisEnded(_redisClient)) return null
    disconnectRedisSafely(_redisClient)
    _redisClient = null
  }

  if (Date.now() < _redisCircuitOpenUntil) {
    return null
  }

  let candidate: import('ioredis').Redis | null = null
  try {
    const { default: Redis } = await import('ioredis')
    candidate = new Redis(cacheConfig.redisUrl, {
      lazyConnect: true,
      enableOfflineQueue: false, // fail-fast; don't queue commands when disconnected
      connectTimeout: cacheConfig.redisConnectTimeoutMs,
      maxRetriesPerRequest: cacheConfig.redisMaxRetriesPerRequest,
    })
    candidate.on('error', () => {
      // Silently handle; callers check for null and fall back to memory store
    })
    await candidate.connect()
    if (!isRedisReady(candidate)) {
      throw new Error(`Redis client not ready (status=${candidate.status})`)
    }
    await candidate.ping()
    _redisClient = candidate
    _redisCircuitOpenUntil = 0
    return _redisClient
  } catch {
    disconnectRedisSafely(candidate)
    _redisClient = null
    _redisCircuitOpenUntil = Date.now() + cacheConfig.redisFailureCooldownMs
    return null
  }
}

/**
 * Redis atomic sliding-window check via MULTI/EXEC.
 * Returns null on any Redis error so caller can fall back to memory store.
 */
async function redisCheck(
  redis: import('ioredis').Redis,
  key: string,
  windowMs: number,
  maxRequests: number,
): Promise<{ count: number; allowed: boolean; remaining: number; resetAt: number } | null> {
  if (!isRedisReady(redis)) return null
  const now = Date.now()
  const windowKey = `rl:${key}:${Math.floor(now / windowMs)}`
  const resetAt = (Math.floor(now / windowMs) + 1) * windowMs

  try {
    const pipeline = redis.multi()
    pipeline.incr(windowKey)
    pipeline.pexpire(windowKey, windowMs)
    const results = await pipeline.exec()

    if (!results) return null
    const count = results[0][1] as number
    const allowed = count <= maxRequests
    return { count, allowed, remaining: Math.max(0, maxRequests - count), resetAt }
  } catch {
    return null
  }
}

// ─── RateLimiter class ───────────────────────────────────────────────────────

interface RateLimiterConfig {
  windowMs: number
  maxRequests: number
  /** If true, deny on Redis failure. If false, allow (fail-open). Default: false */
  failClosed?: boolean
}

export class RateLimiter {
  private memoryStore = new MemoryStore()

  constructor(private config: RateLimiterConfig) {}

  async checkAsync(identifier: string, tier: RateLimitTier = 'unauthenticated'): Promise<RateLimitResult> {
    const { windowMs, maxRequests, failClosed = false } = this.config

    const redis = await getRedisClient().catch(() => null)

    if (redis) {
      const result = await redisCheck(redis, identifier, windowMs, maxRequests)
      if (result !== null) {
        return {
          allowed: result.allowed,
          remaining: result.remaining,
          resetAt: result.resetAt,
          retryAfter: result.allowed ? undefined : Math.ceil((result.resetAt - Date.now()) / 1000),
          tier,
          backend: 'redis',
        }
      }
      // Redis returned null (error)
      if (failClosed) {
        return { allowed: false, remaining: 0, resetAt: Date.now() + windowMs, retryAfter: Math.ceil(windowMs / 1000), tier, backend: 'redis' }
      }
      // fail-open — fall through to memory store
    }

    const result = this.memoryStore.check(identifier, windowMs, maxRequests)
    return {
      allowed: result.allowed,
      remaining: result.remaining,
      resetAt: result.resetAt,
      retryAfter: result.allowed ? undefined : Math.ceil((result.resetAt - Date.now()) / 1000),
      tier,
      backend: 'memory',
    }
  }

  /**
   * Synchronous check for backwards compatibility with existing call sites
   * (schedules/[id]/route.ts, projects/route.ts, etc.).
   * Uses memory store only. Existing routes should be migrated to checkAsync.
   */
  check(identifier: string): { allowed: boolean; remaining: number; resetAt: number; retryAfter?: number } {
    const { windowMs, maxRequests } = this.config
    return this.memoryStore.check(identifier, windowMs, maxRequests)
  }

  reset(identifier: string): void {
    this.memoryStore.reset(identifier)
  }

  destroy(): void {
    this.memoryStore.destroy()
  }
}

// ─── Pre-configured tier instances ──────────────────────────────────────────

const cfg = securityConfig.rateLimiter

/**
 * Unauthenticated requests — strictest tier, fail-closed.
 * Protects login, OTP, and public endpoints from enumeration.
 */
export const unauthRateLimiter = new RateLimiter({
  windowMs: cfg.unauthenticated.windowMs,
  maxRequests: cfg.unauthenticated.maxRequests,
  failClosed: true,
})

/**
 * Citizen (portal) users — moderate tier, fail-open.
 */
export const citizenRateLimiter = new RateLimiter({
  windowMs: cfg.citizen.windowMs,
  maxRequests: cfg.citizen.maxRequests,
  failClosed: false,
})

/**
 * Enterprise (employee) users — higher limit, fail-open.
 */
export const enterpriseRateLimiter = new RateLimiter({
  windowMs: cfg.enterprise.windowMs,
  maxRequests: cfg.enterprise.maxRequests,
  failClosed: false,
})

/**
 * Authentication endpoints (login, OTP verify) — very strict, fail-closed.
 * Brute-force protection — 5 req/min.
 */
export const authRateLimiter = new RateLimiter({
  windowMs: cfg.auth.windowMs,
  maxRequests: cfg.auth.maxRequests,
  failClosed: true,
})

/**
 * File upload endpoints — moderate, fail-open.
 */
export const uploadRateLimiter = new RateLimiter({
  windowMs: cfg.upload.windowMs,
  maxRequests: cfg.upload.maxRequests,
  failClosed: false,
})

// ─── Utility ────────────────────────────────────────────────────────────────

/**
 * Get client identifier from request.
 * Uses X-Forwarded-For if behind a proxy, falls back to IP.
 */
export function getClientIdentifier(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  // In Next.js edge / middleware, we can also check x-real-ip
  const realIp = req.headers.get('x-real-ip')
  if (realIp) return realIp
  return 'unknown'
}