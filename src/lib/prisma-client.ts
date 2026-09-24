import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/lib/generated/prisma/client'
import { databaseConfig, resolveDatabaseUrl } from '@/core/config/database.config'
import type { RuntimeDataModel } from '@/core/audit/extensions/AuditFieldResolver'

/**
 * Prisma Client construction for Prisma ORM 7.
 *
 * v7 removed the Rust query engine: every client must be given a `pg`-backed
 * driver adapter, and the driver owns the connection pool. This module has no
 * module-scope side effects so seeders and scripts can build a client without
 * instantiating the application singleton in `src/lib/db.ts`.
 */

/** Internal Prisma Client member holding the generated runtime data model. */
type ClientWithRuntimeDataModel = { _runtimeDataModel?: RuntimeDataModel }

/** Builds a plain client (no audit extension) with the shared adapter + pool config. */
export function createRawPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: resolveDatabaseUrl(),
    ...databaseConfig.pool,
  })

  return new PrismaClient({
    adapter,
    log: databaseConfig.debugLogging ? ['query'] : ['error'],
  })
}

/**
 * Reads the generated runtime data model off a client instance.
 *
 * Prisma ORM 7 no longer exposes `Prisma.dmmf`; this runtime member carries the
 * same per-model field names and scalar types.
 */
export function readRuntimeDataModel(client: unknown): RuntimeDataModel | undefined {
  return (client as ClientWithRuntimeDataModel)._runtimeDataModel
}