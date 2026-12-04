import { describe, it, expect, vi } from 'vitest'
import { disconnectRedisSafely, isRedisEnded, isRedisReady } from '@/lib/utils/redis'

describe('redis utils', () => {
  describe('isRedisReady', () => {
    it('returns true only when status is ready', () => {
      expect(isRedisReady({ status: 'ready' })).toBe(true)
    })

    it.each(['wait', 'connecting', 'connect', 'reconnecting', 'close', 'end', undefined])(
      'returns false when status is %s',
      (status) => {
        expect(isRedisReady({ status })).toBe(false)
      }
    )

    it('returns false for null or undefined client', () => {
      expect(isRedisReady(null)).toBe(false)
      expect(isRedisReady(undefined)).toBe(false)
    })
  })

  describe('isRedisEnded', () => {
    it('returns true only when status is end', () => {
      expect(isRedisEnded({ status: 'end' })).toBe(true)
      expect(isRedisEnded({ status: 'ready' })).toBe(false)
      expect(isRedisEnded({ status: 'wait' })).toBe(false)
      expect(isRedisEnded(null)).toBe(false)
    })
  })

  describe('disconnectRedisSafely', () => {
    it('calls disconnect(false) when available and swallows errors', () => {
      const disconnect = vi.fn()
      disconnectRedisSafely({ disconnect })
      expect(disconnect).toHaveBeenCalledWith(false)

      const throwingDisconnect = vi.fn(() => {
        throw new Error('already closed')
      })
      expect(() => disconnectRedisSafely({ disconnect: throwingDisconnect })).not.toThrow()
      expect(() => disconnectRedisSafely(null)).not.toThrow()
    })
  })
})
