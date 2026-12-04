/**
 * ConfigCache & Redis L2 Configuration.
 * Adheres to config-management.md: module-wise typed configuration backed by env.ts.
 */
import { env } from './env'

export const cacheConfig = {
  /** Default TTL (ms) for L1 in-memory and L2 Redis config caches (5 minutes). */
  ttlMs: env.CONFIG_CACHE_TTL_MS,

  /** Maximum entries retained in the process-local L1 cache map (LRU bounded). */
  l1MaxEntries: env.CONFIG_CACHE_L1_MAX_ENTRIES,

  /** Whether L2 Redis caching should be enabled in the current runtime. */
  isRedisEnabled:
    env.NODE_ENV === 'production' &&
    Boolean(env.REDIS_URL) &&
    env.NEXT_PHASE !== 'phase-production-build',

  /** Validated Redis connection URL when configured. */
  redisUrl: env.REDIS_URL,

  /** ioredis TCP connection timeout (ms). */
  redisConnectTimeoutMs: env.REDIS_CONNECT_TIMEOUT_MS,

  /** ioredis maxRetriesPerRequest for cache operations. */
  redisMaxRetriesPerRequest: env.REDIS_MAX_RETRIES_PER_REQUEST,

  /** Circuit-breaker cooldown (ms) after a Redis error or unready state. */
  redisFailureCooldownMs: env.REDIS_FAILURE_COOLDOWN_MS,

  /** Minimum interval (ms) between throttled Redis warning logs. */
  redisLogThrottleMs: env.REDIS_LOG_THROTTLE_MS,
} as const
