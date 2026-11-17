/**
 * Prisma Transaction Manager Implementation.
 *
 * Implements ITransactionManager via Prisma Client interactive transactions.
 * Configured with enterprise timeout limits to prevent orphaned locks.
 */

import { db } from '@/lib/db'
import type { ITransactionManager, TenantTransactionContext, TxClient } from '@/core/database/ITransactionManager'

export class PrismaTransactionManager implements ITransactionManager {
  constructor(private client: any = db) {}

  async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>, context?: TenantTransactionContext): Promise<T> {
    return (this.client as any).$transaction(async (tx: TxClient) => {
      if (context && typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${context.tenant_id}, true)`
        await tx.$executeRaw`SELECT set_config('app.user_id', ${context.user_id}, true)`
        await tx.$executeRaw`SELECT set_config('app.access_mode', ${context.access_mode ?? 'user'}, true)`
      }
      return fn(tx)
    }, {
      timeout: 15000,
      maxWait: 5000,
    })
  }
}
