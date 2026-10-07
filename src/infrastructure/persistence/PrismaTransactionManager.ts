/**
 * Prisma Transaction Manager Implementation.
 *
 * Implements ITransactionManager via Prisma Client interactive transactions.
 * Configured with enterprise timeout limits to prevent orphaned locks.
 */

import { db } from '@/lib/db'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export class PrismaTransactionManager implements ITransactionManager {
  async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
    return (db as any).$transaction(async (tx: TxClient) => fn(tx), {
      timeout: 15000,
      maxWait: 5000,
    })
  }
}
