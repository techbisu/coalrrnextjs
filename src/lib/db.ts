import { createRawPrismaClient, readRuntimeDataModel } from '@/lib/prisma-client'
import {
  setAuditRuntimeDataModel,
  withAuditExtension,
} from '@/core/audit/extensions/PrismaAuditExtension'
import { getTenantTransactionContext } from '@/core/context/RequestContext'

// Prisma stores audit timestamps as epoch `BigInt` — teach JSON how to serialize them.
if (!(BigInt.prototype as any).toJSON) {
  (BigInt.prototype as any).toJSON = function () {
    return this.toString();
  };
}

function createExtendedClient() {
  const baseClient = createRawPrismaClient()

  // `Prisma.dmmf` was removed in v7 — hand the runtime data model to the audit
  // extension so entry_by / updt_by / entry_ts / updt_ts injection keeps working.
  setAuditRuntimeDataModel(readRuntimeDataModel(baseClient))

  const extendedClient = baseClient.$extends(withAuditExtension)
  const originalTransaction = (extendedClient as any).$transaction.bind(extendedClient)

  // Direct repository calls historically used db.$transaction instead of the
  // transaction manager. Apply the same transaction-local tenant context here
  // so those paths cannot silently bypass RLS context propagation.
  return new Proxy(extendedClient, {
    get(target, property, receiver) {
      if (property !== '$transaction') return Reflect.get(target, property, receiver)
      return async (callbackOrOperations: unknown, options?: unknown) => {
        if (typeof callbackOrOperations !== 'function') {
          return originalTransaction(callbackOrOperations, options)
        }
        const context = getTenantTransactionContext()
        return originalTransaction(async (tx: any) => {
          if (context) {
            await tx.$executeRaw`SELECT set_config('app.tenant_id', ${context.tenant_id}, true)`
            await tx.$executeRaw`SELECT set_config('app.user_id', ${context.user_id}, true)`
            await tx.$executeRaw`SELECT set_config('app.access_mode', ${context.access_mode ?? 'user'}, true)`
          }
          return callbackOrOperations(tx)
        }, options)
      }
    },
  }) as typeof extendedClient
}

type ExtendedPrismaClient = ReturnType<typeof createExtendedClient>

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined
}

export const db = globalForPrisma.prisma ?? createExtendedClient();

// Unconditionally preserve on globalThis in all environments (development, test, production).
// In production server bundles, Next.js chunk boundaries and module re-evaluations share
// this global singleton to prevent connection churn and PostgreSQL pool exhaustion.
globalForPrisma.prisma = db;

/**
 * Safely disconnects and resets the global Prisma client instance.
 * Intended for test teardown or explicit database connection resets.
 */
export async function resetPrismaClient(): Promise<void> {
  if (globalForPrisma.prisma) {
    try {
      await (globalForPrisma.prisma as any).$disconnect?.();
    } catch {
      // ignore disconnect errors during teardown
    }
    globalForPrisma.prisma = undefined;
  }
}

export default db;