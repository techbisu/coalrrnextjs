/**
 * EdgeRateLimiter — In-memory sliding-window rate limiter designed for Next.js Edge Middleware.
 *
 * Runs without Node.js native dependencies or external Redis connections,
 * providing sub-millisecond rate-limiting at the network edge.
 *
 * Config: windowMs and maxRequests are sourced from securityConfig.rateLimiter tiers.
 */

import { securityConfig } from '@/core/config/security.config'

export type EdgeRateLimitTier = 'auth' | 'citizen' | 'enterprise' | 'unauthenticated' | 'upload'

export interface EdgeRateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number // epoch ms
  retryAfter?: number // seconds until reset
  limit: number
  tier: EdgeRateLimitTier
}

interface WindowBucket {
  count: number
  resetAt: number
}

export interface EdgeRateLimitContext {
  hasEnterpriseSession?: boolean
  hasCitizenSession?: boolean
}

const globalForEdgeRateLimiter = globalThis as unknown as {
  __coalrrEdgeRateLimitStore?: Map<string, WindowBucket>
}

function getGlobalEdgeRateLimitStore(): Map<string, WindowBucket> {
  if (!globalForEdgeRateLimiter.__coalrrEdgeRateLimitStore) {
    globalForEdgeRateLimiter.__coalrrEdgeRateLimitStore = new Map<string, WindowBucket>()
  }
  return globalForEdgeRateLimiter.__coalrrEdgeRateLimitStore
}

export class EdgeRateLimiter {
  private get store(): Map<string, WindowBucket> {
    return getGlobalEdgeRateLimitStore()
  }

  /**
   * Prune expired buckets first, then oldest inserted entries if the store
   * exceeds securityConfig.edgeRateLimiterMaxEntries.
   */
  private pruneIfNeeded(now: number): void {
    const maxEntries = securityConfig.edgeRateLimiterMaxEntries
    if (this.store.size < maxEntries) return

    for (const [k, bucket] of this.store.entries()) {
      if (bucket.resetAt <= now) {
        this.store.delete(k)
      }
    }

    if (this.store.size >= maxEntries) {
      const excess = this.store.size - maxEntries + 1
      let removed = 0
      for (const k of this.store.keys()) {
        this.store.delete(k)
        removed += 1
        if (removed >= excess) break
      }
    }
  }

  /**
   * Determine rate limit tier for a given pathname and optional session context.
   */
  getTierForPath(
    pathname: string,
    context?: EdgeRateLimitContext
  ): EdgeRateLimitTier | null {
    if (
      pathname.startsWith('/api/auth') ||
      pathname === '/api/users/login' ||
      pathname.includes('/login') ||
      pathname.startsWith('/api/citizen/auth/verify') ||
      pathname.startsWith('/api/citizen/auth/kyc-lookup') ||
      pathname.startsWith('/api/citizen/auth/login') ||
      pathname.startsWith('/api/citizen/nomination/kyc-lookup')
    ) {
      return 'auth'
    }

    if (pathname.startsWith('/api/upload')) {
      return 'upload'
    }

    if (pathname.startsWith('/api/citizen') || context?.hasCitizenSession) {
      return 'citizen'
    }

    if (context?.hasEnterpriseSession) {
      return 'enterprise'
    }

    // Protect all public API mutation or lookup routes
    if (pathname.startsWith('/api/')) {
      return 'unauthenticated'
    }

    return null
  }

  /**
   * Check rate limit for an identifier and tier.
   */
  check(identifier: string, tier: EdgeRateLimitTier): EdgeRateLimitResult {
    const tierConfig = securityConfig.rateLimiter[tier] || securityConfig.rateLimiter.unauthenticated
    const { windowMs, maxRequests } = tierConfig
    const now = Date.now()
    const key = `${tier}:${identifier}`

    const existing = this.store.get(key)

    if (!existing || existing.resetAt <= now) {
      if (!existing) {
        this.pruneIfNeeded(now)
      }
      const resetAt = now + windowMs
      this.store.set(key, { count: 1, resetAt })
      return {
        allowed: true,
        remaining: maxRequests - 1,
        resetAt,
        limit: maxRequests,
        tier,
      }
    }

    if (existing.count >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
      return {
        allowed: false,
        remaining: 0,
        resetAt: existing.resetAt,
        retryAfter,
        limit: maxRequests,
        tier,
      }
    }

    existing.count += 1
    this.store.set(key, existing)

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      resetAt: existing.resetAt,
      limit: maxRequests,
      tier,
    }
  }

  /**
   * Clear tracked keys (useful for unit tests and cache invalidation).
   */
  reset(identifier?: string): void {
    if (identifier) {
      for (const key of this.store.keys()) {
        if (key.endsWith(`:${identifier}`)) {
          this.store.delete(key)
        }
      }
    } else {
      this.store.clear()
    }
  }

  /**
   * Extract best-effort client IP from incoming request headers.
   */
  getClientIp(req: Request): string {
    const forwarded = req.headers.get('x-forwarded-for')
    if (forwarded) {
      return forwarded.split(',')[0].trim()
    }
    const realIp = req.headers.get('x-real-ip')
    if (realIp) {
      return realIp.trim()
    }
    return '127.0.0.1'
  }
}

export const edgeRateLimiter = new EdgeRateLimiter()
