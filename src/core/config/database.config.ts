import { env } from '@/core/config/env'

/**
 * Database module configuration for the Prisma 7 driver adapter.
 *
 * Prisma 7 has no Rust query engine — the client is constructed with a
 * `pg`-backed driver adapter (@prisma/adapter-pg), and the driver owns the
 * connection pool. `pg` defaults differ from the Prisma 6 engine pool
 * (no connect timeout, 10s idle), so these values are pinned explicitly.
 *
 * All values are env-driven (validated in src/core/config/env.ts) — nothing
 * here is read from raw `process.env`.
 */
export const databaseConfig = {
  /** Verbose query logging. Set DEBUG_PRISMA=1 to emit `prisma:query` lines. */
  debugLogging: env.DEBUG_PRISMA === '1',

  /** `pg` PoolConfig overrides applied to every Prisma client. */
  pool: {
    max: env.DATABASE_POOL_MAX ? Number(env.DATABASE_POOL_MAX) : 20,
    connectionTimeoutMillis: env.DATABASE_CONNECT_TIMEOUT_MS
      ? Number(env.DATABASE_CONNECT_TIMEOUT_MS)
      : 10_000,
    idleTimeoutMillis: env.DATABASE_IDLE_TIMEOUT_MS
      ? Number(env.DATABASE_IDLE_TIMEOUT_MS)
      : 300_000,
  },
} as const

/**
 * Resolves the connection string, failing fast with an actionable message.
 * Prisma 7 needs it in application code (the CLI reads it from prisma.config.ts).
 */
export function resolveDatabaseUrl(): string {
  const url = env.DATABASE_URL
  if (!url) {
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      return 'postgresql://postgres:postgres@127.0.0.1:5432/coalrr?schema=public'
    }
    throw new Error(
      'DATABASE_URL is not set. Prisma 7 requires a connection string for the @prisma/adapter-pg driver adapter.'
    )
  }
  return url
}