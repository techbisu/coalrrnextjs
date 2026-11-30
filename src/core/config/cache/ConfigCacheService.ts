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

interface CacheEntry<T> {
  data: T
  expiresAt: number
}

export class ConfigCacheService {
  private static l1Cache = new Map<string, CacheEntry<any>>()
  private static redisClient: Redis | null = null
  private static readonly TTL_MS = 300_000 // 5 Minutes TTL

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

  /**
   * Safe getter for Redis client in production environment
   */
  private static getRedis(): Redis | null {
    if (process.env.NODE_ENV === 'production' && !this.redisClient && process.env.REDIS_URL) {
      try {
        const client = new Redis(process.env.REDIS_URL, {
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          connectTimeout: 2000,
          lazyConnect: true,
        })
        client.on('error', (err) => {
          // Prevent unhandled error events from crashing or spamming stdout
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[ConfigCacheService] Redis client error:', err.message)
          }
        })
        this.redisClient = client
      } catch (err) {
        console.warn('[ConfigCacheService] Redis initialization failed, falling back to L1 cache:', err)
      }
    }
    return this.redisClient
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
    
    // Check L1 In-Memory Cache
    const l1 = this.l1Cache.get(key)
    if (l1 && now < l1.expiresAt) {
      return l1.data as T
    }

    // Check L2 Redis Cache (if production & connected)
    const redis = this.getRedis()
    if (redis) {
      try {
        const cached = await redis.get(key)
        if (cached) {
          const parsed = JSON.parse(cached) as T
          this.l1Cache.set(key, { data: parsed, expiresAt: now + this.TTL_MS })
          return parsed
        }
      } catch (err) {
        console.warn(`[ConfigCacheService] Redis get failed for key ${key}:`, err)
      }
    }

    // Database Fallback
    const freshData = await dbFallback()
    
    // Write back to L1
    this.l1Cache.set(key, { data: freshData, expiresAt: now + this.TTL_MS })

    // Write back to L2 Redis asynchronously
    if (redis) {
      try {
        await redis.set(key, JSON.stringify(freshData), 'EX', Math.floor(this.TTL_MS / 1000))
      } catch (err) {
        console.warn(`[ConfigCacheService] Redis set failed for key ${key}:`, err)
      }
    }

    return freshData
  }

  /**
   * Invalidate cached config key or pattern (call when admin mutates rules/transitions)
   */
  static async invalidatePattern(pattern: string): Promise<void> {
    // Flush matching entries from L1
    for (const key of Array.from(this.l1Cache.keys())) {
      if (key.includes(pattern)) {
        this.l1Cache.delete(key)
      }
    }

    // Flush from L2 Redis
    const redis = this.getRedis()
    if (redis) {
      try {
        const keys = await redis.keys(`config:*${pattern}*`)
        if (keys.length > 0) {
          await redis.del(...keys)
        }
      } catch (err) {
        console.warn(`[ConfigCacheService] Redis invalidation failed for pattern ${pattern}:`, err)
      }
    }
  }

  /** Clear all cached configuration entries */
  static clearAll(): void {
    this.l1Cache.clear()
  }
}
