/**
 * ConfigCacheService — Two-tiered (L1 Process Memory + L2 Redis) Caching Layer
 * for low-churn, high-read database configuration tables:
 * - master.checklist_requirement_rule
 * - public.workflow_states
 * - public.sys_config
 *
 * (The legacy public.workflow_transitions path was removed — the table is dead:
 *  the task engine routes via process_step_group / process_step_definition.)
 *
 * Prevents redundant DB queries on every HTTP request and checklist render.
 * Client-safe: Imports DB only when running on server side ('server-only').
 */
import 'server-only'
import { db } from '@/lib/db'
import Redis from 'ioredis'
import { cacheConfig } from '@/core/config/cache.config'
import { disconnectRedisSafely, isRedisEnded, isRedisReady } from '@/lib/utils/redis'

interface CacheEntry<T> {
  data: T
  expiresAt: number
}

interface ConfigCacheGlobalState {
  l1Cache: Map<string, CacheEntry<unknown>>
  redisClient: Redis | null
  isExternalTestClient: boolean
  connectPromise: Promise<void> | null
  lastConnectAttemptAt: number
  circuitOpenUntil: number
  lastWarnAt: number
}

const globalForConfigCache = globalThis as unknown as {
  __coalrrConfigCacheState?: ConfigCacheGlobalState
}

function createInitialState(): ConfigCacheGlobalState {
  return {
    l1Cache: new Map<string, CacheEntry<unknown>>(),
    redisClient: null,
    isExternalTestClient: false,
    connectPromise: null,
    lastConnectAttemptAt: 0,
    circuitOpenUntil: 0,
    lastWarnAt: 0,
  }
}

export class ConfigCacheService {
  /**
   * Mode-prefix rules for the LAND_SCHEDULE machine family (mirrors the
   * acquisition-mode filters in GetChecklistStatusUseCase): which
   * process_step_group.group_code prefixes belong to each machine.
   */
  private static readonly LAND_SCHEDULE_MODE_PREFIXES: Record<string, string[]> = {
    LAND_SCHEDULE_CBA: ['CBA_', 'Section'],
    LAND_SCHEDULE_DP: ['DP_'],
    LAND_SCHEDULE_RFCTLARR: ['RFCTLARR_'],
  }

  private static getState(): ConfigCacheGlobalState {
    if (!globalForConfigCache.__coalrrConfigCacheState) {
      globalForConfigCache.__coalrrConfigCacheState = createInitialState()
    }
    return globalForConfigCache.__coalrrConfigCacheState
  }

  private static warnThrottled(message: string, err?: unknown): void {
    const state = this.getState()
    const now = Date.now()
    if (state.lastWarnAt !== 0 && now - state.lastWarnAt < cacheConfig.redisLogThrottleMs) {
      return
    }
    state.lastWarnAt = now
    const detail = err instanceof Error ? err.message : err ? String(err) : undefined
    console.warn(
      detail
        ? `[ConfigCacheService] ${message}: ${detail} (using L1 fallback)`
        : `[ConfigCacheService] ${message} (using L1 fallback)`
    )
  }

  private static tripCircuitBreaker(reason: string, err?: unknown): void {
    const state = this.getState()
    state.circuitOpenUntil = Date.now() + cacheConfig.redisFailureCooldownMs
    this.warnThrottled(reason, err)
  }

  /**
   * Safe getter/initializer for the L2 Redis client in production runtime.
   * Does not throw and never triggers commands while unready.
   */
  private static getRedis(): Redis | null {
    const state = this.getState()
    if (state.isExternalTestClient) {
      return state.redisClient
    }

    if (!cacheConfig.isRedisEnabled || !cacheConfig.redisUrl) {
      return null
    }

    if (state.redisClient && isRedisEnded(state.redisClient)) {
      disconnectRedisSafely(state.redisClient)
      state.redisClient = null
      state.connectPromise = null
    }

    if (!state.redisClient) {
      try {
        const client = new Redis(cacheConfig.redisUrl, {
          maxRetriesPerRequest: cacheConfig.redisMaxRetriesPerRequest,
          enableOfflineQueue: false,
          connectTimeout: cacheConfig.redisConnectTimeoutMs,
          lazyConnect: true,
        })
        if (typeof client.on === 'function') {
          client.on('ready', () => {
            const current = this.getState()
            current.circuitOpenUntil = 0
            current.connectPromise = null
            current.lastConnectAttemptAt = 0
          })
          client.on('error', (err) => {
            this.tripCircuitBreaker('Redis client error', err)
          })
          client.on('end', () => {
            this.getState().connectPromise = null
          })
        }
        state.redisClient = client
      } catch (err) {
        this.tripCircuitBreaker('Redis initialization failed', err)
        return null
      }
    }

    return state.redisClient
  }

  /**
   * Returns a Redis client ONLY when circuit breaker is closed and `client.status === 'ready'`.
   * If the lazy client is in `'wait'`, kicks off a single background `connect()` without blocking
   * or issuing commands on an unwriteable stream.
   */
  private static getReadyRedis(now: number): Redis | null {
    const state = this.getState()
    if (now < state.circuitOpenUntil) {
      return null
    }

    const client = this.getRedis()
    if (!client) {
      return null
    }

    if (isRedisReady(client)) {
      return client
    }

    if (isRedisEnded(client)) {
      this.tripCircuitBreaker('Redis connection ended (status=end)')
      return null
    }

    if (
      client.status === 'wait' &&
      !state.connectPromise &&
      (state.lastConnectAttemptAt === 0 ||
        now - state.lastConnectAttemptAt >= cacheConfig.redisConnectTimeoutMs) &&
      typeof client.connect === 'function'
    ) {
      state.lastConnectAttemptAt = now
      state.connectPromise = Promise.resolve(client.connect())
        .then(() => undefined)
        .catch((err) => {
          this.tripCircuitBreaker('Redis connect failed', err)
        })
        .finally(() => {
          this.getState().connectPromise = null
        })

      if (isRedisReady(client)) {
        return client
      }
    }

    this.warnThrottled(`Redis not ready (status=${client.status ?? 'unknown'})`)
    return null
  }

  private static getFromL1<T>(key: string, now: number): T | undefined {
    const { l1Cache } = this.getState()
    const entry = l1Cache.get(key)
    if (!entry) return undefined

    if (now >= entry.expiresAt) {
      l1Cache.delete(key)
      return undefined
    }

    // Refresh insertion order for LRU eviction when cache approaches l1MaxEntries
    l1Cache.delete(key)
    l1Cache.set(key, entry)
    return entry.data as T
  }

  private static setInL1<T>(key: string, data: T, now: number): void {
    const { l1Cache } = this.getState()
    l1Cache.delete(key)

    if (l1Cache.size >= cacheConfig.l1MaxEntries) {
      for (const [existingKey, existingEntry] of l1Cache.entries()) {
        if (now >= existingEntry.expiresAt) {
          l1Cache.delete(existingKey)
        }
      }
      while (l1Cache.size >= cacheConfig.l1MaxEntries) {
        const oldestKey = l1Cache.keys().next().value
        if (oldestKey === undefined) break
        l1Cache.delete(oldestKey)
      }
    }

    l1Cache.set(key, { data, expiresAt: now + cacheConfig.ttlMs })
  }

  /**
   * Retrieve cached checklist requirement rules by module code
   */
  static async getChecklistRules(moduleCode: string) {
    const cacheKey = `config:checklist_rules:${moduleCode}`
    return this.fetchWithCache(cacheKey, async () => {
      return db.checklist_requirement_rule.findMany({
        where: { module_code: moduleCode, is_active: true },
        orderBy: { display_order: 'asc' },
      })
    })
  }

  /**
   * Retrieve all checklist rule ids (chk_id) across modules, cached.
   * Used by PrismaChecklistRepository to constrain submission reads to FK-valid
   * chk_ids (previously requirement_id), so corrupt/non-UUID rows can never break Prisma hydration
   * (see db/migrations/M36_checklist_submission_uuid_fix.sql and M52_fk_name_identity_alignment.sql).
   */
  static async getAllChecklistRuleIds(): Promise<string[]> {
    const cacheKey = `config:checklist_rule_ids`
    return this.fetchWithCache(cacheKey, async () => {
      const rows = await db.checklist_requirement_rule.findMany({
        where: { is_active: true },
        select: { chk_id: true },
      })
      return rows.map((r: { chk_id: string }) => r.chk_id)
    })
  }

  /**
   * Retrieve the set of terminal state codes from workflow_states (is_terminal = true).
   * Single shared source for terminal-phase detection (was previously duplicated in
   * PrismaAcqProposalRepository and hardcoded as ACQ_TERMINAL_PHASES).
   */
  /**
   * Retrieve the set of terminal state codes from FLOWS (isTerminal = true).
   * Single shared source for terminal-phase detection (DEC-40).
   */
  static async getTerminalStates(): Promise<Set<string>> {
    const cacheKey = `config:workflow_terminal_states`
    const codes = await this.fetchWithCache(cacheKey, async () => {
      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const terminalStates = new Set<string>()
      for (const flow of Object.values(FLOWS)) {
        for (const [code, state] of Object.entries(flow.states)) {
          if (state.isTerminal) {
            terminalStates.add(code)
          }
        }
      }
      return Array.from(terminalStates)
    })
    return new Set(codes)
  }

  /**
   * Retrieve cached workflow states by workflow code.
   * Returns ordered state metadata derived from FLOWS.
   */
  static async getWorkflowStates(workflowCode: string) {
    return this.getWorkflowMachineStates(workflowCode)
  }

  /**
   * Retrieve cached workflow states with capability flags from FLOWS.
   * Multi-tier cached (L1 in-memory + L2 Redis, 5-minute TTL per DEC-4/DEC-40).
   */
  static async getWorkflowMachineStates(workflowCode: string) {
    const cacheKey = `config:workflow_machine_states:${workflowCode}`
    return this.fetchWithCache(cacheKey, async () => {
      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const { normalizeModuleCode } = await import('@/core/config/module-codes.config')
      const flow = FLOWS[workflowCode] || FLOWS[normalizeModuleCode(workflowCode)]
      if (!flow) return []
      let order = 0
      return Object.entries(flow.states).map(([state_code, s]) => ({
        state_code,
        label: s.label || state_code,
        step_order: ++order,
        is_terminal: !!s.isTerminal,
        allows_edit: (s.metadata as any)?.allowsEdit ?? !!s.isInitial,
        is_initial: !!s.isInitial,
        phase_category: (s as any).phase_category ?? 'EXECUTION',
      }))
    })
  }

  /**
   * Retrieve cached transitions for a workflow machine from FLOWS.
   * Multi-tier cached (L1 in-memory + L2 Redis, 5-minute TTL per DEC-4/DEC-40).
   */
  static async getWorkflowMachineTransitions(workflowCode: string) {
    const cacheKey = `config:workflow_machine_transitions:${workflowCode}`
    return this.fetchWithCache(cacheKey, async () => {
      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const { normalizeModuleCode } = await import('@/core/config/module-codes.config')
      const flow = FLOWS[workflowCode] || FLOWS[normalizeModuleCode(workflowCode)]
      if (!flow) return []
      return flow.transitions.map((t) => ({
        transition_name: t.action,
        label: t.action,
        from_state: t.from,
        to_state: t.to,
        required_role: t.requiredRoles?.[0] ?? null,
        required_permission: t.requiredPermissions?.[0] ?? null,
      }))
    })
  }

  /**
   * Generic Multi-Tiered Fetch (L1 Memory -> L2 Redis -> DB Fallback)
   */
  private static async fetchWithCache<T>(key: string, dbFallback: () => Promise<T>): Promise<T> {
    const now = Date.now()

    // 1. Check L1 In-Memory Cache
    const l1 = this.getFromL1<T>(key, now)
    if (l1 !== undefined) {
      return l1
    }

    // 2. Check L2 Redis Cache (only when ready and circuit breaker is closed)
    const redis = this.getReadyRedis(now)
    if (redis) {
      try {
        const cached = await redis.get(key)
        if (cached !== null && cached !== undefined) {
          try {
            const parsed = JSON.parse(cached) as T
            this.setInL1(key, parsed, now)
            return parsed
          } catch (parseErr) {
            this.warnThrottled(`Redis payload parse failed for key ${key}`, parseErr)
          }
        }
      } catch (err) {
        this.tripCircuitBreaker(`Redis get failed for key ${key}`, err)
      }
    }

    // 3. Database / Registry Fallback
    const freshData = await dbFallback()

    // 4. Write back to L1
    const writeNow = Date.now()
    this.setInL1(key, freshData, writeNow)

    // 5. Write back to L2 Redis only if still ready and circuit remains closed
    const writableRedis = this.getReadyRedis(writeNow)
    if (writableRedis) {
      const serialized = JSON.stringify(freshData)
      if (serialized !== undefined) {
        try {
          await writableRedis.set(
            key,
            serialized,
            'EX',
            Math.max(1, Math.floor(cacheConfig.ttlMs / 1000))
          )
        } catch (err) {
          this.tripCircuitBreaker(`Redis set failed for key ${key}`, err)
        }
      }
    }

    return freshData
  }

  /**
   * Invalidate cached config key or pattern (call when admin mutates rules/transitions)
   */
  static async invalidatePattern(pattern: string): Promise<void> {
    const { l1Cache } = this.getState()

    // Flush matching entries from L1
    for (const key of Array.from(l1Cache.keys())) {
      if (key.includes(pattern)) {
        l1Cache.delete(key)
      }
    }

    // Flush from L2 Redis only when ready and circuit is closed
    const redis = this.getReadyRedis(Date.now())
    if (!redis) return

    const matchPattern = `config:*${pattern}*`
    try {
      if (typeof redis.scan === 'function') {
        let cursor = '0'
        let iterations = 0
        const maxScanIterations = 1000
        do {
          const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', matchPattern, 'COUNT', 100)
          cursor = nextCursor
          if (keys.length > 0) {
            await redis.del(...keys)
          }
          iterations++
        } while (cursor !== '0' && iterations < maxScanIterations)
      } else if (typeof redis.keys === 'function') {
        const keys = await redis.keys(matchPattern)
        if (keys.length > 0) {
          await redis.del(...keys)
        }
      }
    } catch (err) {
      this.tripCircuitBreaker(`Redis invalidation failed for pattern ${pattern}`, err)
    }
  }

  /** Clear all cached configuration entries */
  static clearAll(): void {
    this.getState().l1Cache.clear()
  }

  /** Current L1 entry count (diagnostics & tests) */
  static getL1Size(): number {
    return this.getState().l1Cache.size
  }

  /** Test hook: inject a mock Redis client without mutating global env */
  static setRedisClientForTesting(client: Redis | null): void {
    const state = this.getState()
    state.redisClient = client
    state.isExternalTestClient = client !== null
    state.connectPromise = null
    state.lastConnectAttemptAt = 0
    state.circuitOpenUntil = 0
    state.lastWarnAt = 0
  }

  /** Test hook: reset L1 cache, Redis client, circuit breaker, and throttle state */
  static resetForTesting(): void {
    const state = this.getState()
    if (!state.isExternalTestClient) {
      disconnectRedisSafely(state.redisClient)
    }
    globalForConfigCache.__coalrrConfigCacheState = createInitialState()
  }
}
