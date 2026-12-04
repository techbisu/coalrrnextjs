/**
 * Shared Redis readiness & connection lifecycle helpers.
 * Used by ConfigCacheService and RateLimiter to avoid issuing commands
 * on unready ioredis clients when enableOfflineQueue is false.
 */

export interface RedisStatusLike {
  status?: string
  connect?: () => Promise<unknown>
  disconnect?: (reconnect?: boolean) => void
}

/**
 * Returns true only when an ioredis client is in the 'ready' state and its
 * underlying stream can accept commands safely with enableOfflineQueue: false.
 */
export function isRedisReady(client: RedisStatusLike | null | undefined): boolean {
  return Boolean(client && client.status === 'ready')
}

/**
 * Returns true when the ioredis client has permanently ended and cannot
 * accept commands without re-instantiation.
 */
export function isRedisEnded(client: RedisStatusLike | null | undefined): boolean {
  return Boolean(client && client.status === 'end')
}

/**
 * Safely disconnects a Redis client without throwing if already closed.
 */
export function disconnectRedisSafely(client: RedisStatusLike | null | undefined): void {
  if (!client || typeof client.disconnect !== 'function') return
  try {
    client.disconnect(false)
  } catch {
    // Ignore disconnect errors during cleanup
  }
}
