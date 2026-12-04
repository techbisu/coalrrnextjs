import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import type Redis from 'ioredis'
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService'
import { cacheConfig } from '@/core/config/cache.config'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    checklist_requirement_rule: {
      findMany: vi.fn(),
    },
  },
}))

interface MockRedisClient {
  status: string
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  get: ReturnType<typeof vi.fn>
  set: ReturnType<typeof vi.fn>
  scan: ReturnType<typeof vi.fn>
  keys: ReturnType<typeof vi.fn>
  del: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  emit: (event: string, ...args: unknown[]) => void
}

function createMockRedis(initialStatus: string): MockRedisClient {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
  return {
    status: initialStatus,
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    scan: vi.fn().mockResolvedValue(['0', []]),
    keys: vi.fn().mockResolvedValue([]),
    del: vi.fn().mockResolvedValue(0),
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      const list = listeners.get(event) ?? []
      list.push(handler)
      listeners.set(event, list)
    }),
    emit: (event: string, ...args: unknown[]) => {
      for (const handler of listeners.get(event) ?? []) {
        handler(...args)
      }
    },
  }
}

describe('ConfigCacheService', () => {
  beforeAll(async () => {
    // Pre-warm the workflow spine registry so cold module loading does not skew per-test timeouts
    await import('@/core/workflow/spine/registry')
  }, 30_000)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    vi.clearAllMocks()
    ConfigCacheService.resetForTesting()
  })

  afterEach(() => {
    ConfigCacheService.resetForTesting()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  describe('when redis.status !== "ready"', () => {
    it.each(['wait', 'connecting', 'reconnecting', 'close', 'end'])(
      'does not throw or call get/set/scan/del when status is %s, and caches in L1 without log spam',
      async (status) => {
        const mockRedis = createMockRedis(status)
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        ConfigCacheService.setRedisClientForTesting(mockRedis as unknown as Redis)

        const states1 = await ConfigCacheService.getWorkflowStates('COMPENSATION_PAYROLL')
        const states2 = await ConfigCacheService.getWorkflowStates('COMPENSATION_PAYROLL')
        const dpStates = await ConfigCacheService.getWorkflowStates('COMPENSATION_PAYROLL_DP')
        await ConfigCacheService.invalidatePattern('workflow_machine_states')

        expect(states1.length).toBe(8)
        expect(states2).toEqual(states1)
        expect(dpStates.length).toBe(5)

        // Never calls Redis commands when not ready
        expect(mockRedis.get).not.toHaveBeenCalled()
        expect(mockRedis.set).not.toHaveBeenCalled()
        expect(mockRedis.scan).not.toHaveBeenCalled()
        expect(mockRedis.keys).not.toHaveBeenCalled()
        expect(mockRedis.del).not.toHaveBeenCalled()

        // Lazy connect is only triggered for 'wait' status, and only once
        if (status === 'wait') {
          expect(mockRedis.connect).toHaveBeenCalledTimes(1)
        } else {
          expect(mockRedis.connect).not.toHaveBeenCalled()
        }

        // Single concise throttled warning across repeated calls and multiple keys
        expect(warnSpy).toHaveBeenCalledTimes(1)
        expect(String(warnSpy.mock.calls[0][0])).toContain('[ConfigCacheService]')
        expect(String(warnSpy.mock.calls[0][0])).toContain('using L1 fallback')
      }
    )

    it('handles async connect() rejection cleanly without unhandled rejection or double-logging', async () => {
      const mockRedis = createMockRedis('wait')
      mockRedis.connect.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:6379'))
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      ConfigCacheService.setRedisClientForTesting(mockRedis as unknown as Redis)

      const rules = [{ chk_id: 'rule-1', module_code: 'LAND_SCHEDULE' }]
      vi.mocked(db.checklist_requirement_rule.findMany).mockResolvedValue(rules as any)

      const result1 = await ConfigCacheService.getChecklistRules('LAND_SCHEDULE')
      // Flush microtasks for connect().catch()
      await Promise.resolve()
      await Promise.resolve()
      const result2 = await ConfigCacheService.getChecklistRules('LAND_SCHEDULE')

      expect(result1).toEqual(rules)
      expect(result2).toEqual(rules)
      expect(db.checklist_requirement_rule.findMany).toHaveBeenCalledTimes(1)
      expect(mockRedis.get).not.toHaveBeenCalled()
      expect(mockRedis.set).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('when redis.status === "ready"', () => {
    it('reads from L2 Redis on L1 miss, writes back on L2 miss, and invalidates via scan+del', async () => {
      const mockRedis = createMockRedis('ready')
      ConfigCacheService.setRedisClientForTesting(mockRedis as unknown as Redis)

      const dbRules = [{ chk_id: 'chk-1', module_code: 'LAND_SCHEDULE' }]
      vi.mocked(db.checklist_requirement_rule.findMany).mockResolvedValue(dbRules as any)

      // 1. L1 + L2 miss -> loads DB, populates L1 & L2
      const first = await ConfigCacheService.getChecklistRules('LAND_SCHEDULE')
      expect(first).toEqual(dbRules)
      expect(mockRedis.get).toHaveBeenCalledTimes(1)
      expect(mockRedis.set).toHaveBeenCalledWith(
        'config:checklist_rules:LAND_SCHEDULE',
        JSON.stringify(dbRules),
        'EX',
        Math.floor(cacheConfig.ttlMs / 1000)
      )

      // 2. L1 hit -> skips both Redis and DB
      const second = await ConfigCacheService.getChecklistRules('LAND_SCHEDULE')
      expect(second).toEqual(dbRules)
      expect(mockRedis.get).toHaveBeenCalledTimes(1)
      expect(db.checklist_requirement_rule.findMany).toHaveBeenCalledTimes(1)

      // 3. Clear L1 only -> L2 Redis hit repopulates L1 without DB query
      ConfigCacheService.clearAll()
      mockRedis.get.mockResolvedValueOnce(JSON.stringify(dbRules))
      const third = await ConfigCacheService.getChecklistRules('LAND_SCHEDULE')
      expect(third).toEqual(dbRules)
      expect(mockRedis.get).toHaveBeenCalledTimes(2)
      expect(db.checklist_requirement_rule.findMany).toHaveBeenCalledTimes(1)

      // 4. Pattern invalidation flushes L1 and deletes matching L2 keys
      mockRedis.scan.mockResolvedValueOnce(['0', ['config:checklist_rules:LAND_SCHEDULE']])
      await ConfigCacheService.invalidatePattern('checklist_rules')
      expect(ConfigCacheService.getL1Size()).toBe(0)
      expect(mockRedis.scan).toHaveBeenCalledWith(
        '0',
        'MATCH',
        'config:*checklist_rules*',
        'COUNT',
        100
      )
      expect(mockRedis.del).toHaveBeenCalledWith('config:checklist_rules:LAND_SCHEDULE')
    })

    it('opens circuit breaker on transient Redis error, skips set & repeated calls during cooldown, and recovers after cooldown', async () => {
      const mockRedis = createMockRedis('ready')
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      ConfigCacheService.setRedisClientForTesting(mockRedis as unknown as Redis)

      // Transient get error on first key
      mockRedis.get.mockRejectedValueOnce(new Error('Connection is closed'))

      const payrollStates = await ConfigCacheService.getWorkflowStates('COMPENSATION_PAYROLL')
      expect(payrollStates.length).toBe(8)

      // Crucially: redis.set MUST NOT be attempted in the same call after redis.get tripped the breaker
      expect(mockRedis.get).toHaveBeenCalledTimes(1)
      expect(mockRedis.set).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledTimes(1)

      // During cooldown: same key serves from L1; different uncached key skips Redis completely
      const cachedPayroll = await ConfigCacheService.getWorkflowStates('COMPENSATION_PAYROLL')
      const dpStates = await ConfigCacheService.getWorkflowStates('COMPENSATION_PAYROLL_DP')
      expect(cachedPayroll).toEqual(payrollStates)
      expect(dpStates.length).toBe(5)
      expect(mockRedis.get).toHaveBeenCalledTimes(1)
      expect(mockRedis.set).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledTimes(1)

      // Advance past failure cooldown -> Redis L2 resumes on uncached key
      vi.advanceTimersByTime(cacheConfig.redisFailureCooldownMs + 1)
      mockRedis.get.mockResolvedValueOnce(null)

      const terminalStates = await ConfigCacheService.getTerminalStates()
      expect(terminalStates.size).toBeGreaterThan(0)
      expect(mockRedis.get).toHaveBeenCalledTimes(2)
      expect(mockRedis.set).toHaveBeenCalledTimes(1)
    })
  })

  describe('L1 bounded cache eviction', () => {
    it('bounds L1 cache entries to cacheConfig.l1MaxEntries', async () => {
      vi.mocked(db.checklist_requirement_rule.findMany).mockResolvedValue([] as any)
      const total = cacheConfig.l1MaxEntries + 10
      for (let i = 0; i < total; i++) {
        await ConfigCacheService.getChecklistRules(`MOD_${i}`)
      }
      expect(ConfigCacheService.getL1Size()).toBe(cacheConfig.l1MaxEntries)
    })
  })

  describe('environment & Next.js build gating', () => {
    it('does not instantiate Redis during next build (NEXT_PHASE=phase-production-build)', async () => {
      vi.resetModules()
      const redisCtor = vi.fn()
      vi.doMock('ioredis', () => ({
        default: redisCtor,
      }))
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('REDIS_URL', 'redis://localhost:6379')
      vi.stubEnv('NEXT_PHASE', 'phase-production-build')

      const { ConfigCacheService: BuildScopedCache } = await import(
        '@/core/config/cache/ConfigCacheService'
      )
      BuildScopedCache.resetForTesting()
      const states = await BuildScopedCache.getWorkflowStates('COMPENSATION_PAYROLL')

      expect(states.length).toBe(8)
      expect(redisCtor).not.toHaveBeenCalled()
      BuildScopedCache.resetForTesting()
      vi.unstubAllEnvs()
      vi.doUnmock('ioredis')
    }, 30_000)

    it('instantiates ioredis with lazyConnect and guards unready status in production runtime', async () => {
      vi.resetModules()
      const mockClient = createMockRedis('wait')
      const redisCtor = vi.fn(function () {
        return mockClient
      })
      vi.doMock('ioredis', () => ({
        default: redisCtor,
      }))
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('REDIS_URL', 'redis://localhost:6379')
      vi.stubEnv('NEXT_PHASE', '')

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { ConfigCacheService: ProdCache } = await import(
        '@/core/config/cache/ConfigCacheService'
      )
      ProdCache.resetForTesting()

      const states = await ProdCache.getWorkflowStates('COMPENSATION_PAYROLL')
      expect(states.length).toBe(8)
      expect(redisCtor).toHaveBeenCalledWith(
        'redis://localhost:6379',
        expect.objectContaining({
          lazyConnect: true,
          enableOfflineQueue: false,
        })
      )
      expect(mockClient.connect).toHaveBeenCalledTimes(1)
      expect(mockClient.get).not.toHaveBeenCalled()
      expect(mockClient.set).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledTimes(1)

      ProdCache.resetForTesting()
      vi.unstubAllEnvs()
      vi.doUnmock('ioredis')
    }, 30_000)
  })
})
