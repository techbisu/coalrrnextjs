/**
 * Transaction Manager Interface & Types.
 *
 * Provides ambient database transaction management across domain & application layers
 * adhering to Clean Architecture and DEC-2.
 */

import type { Prisma } from '@/lib/generated/prisma/client'

export type TxClient = Prisma.TransactionClient

export type TenantTransactionContext = {
  tenant_id: string
  user_id: string
  access_mode?: 'user' | 'worker' | 'admin'
}

export interface ITransactionManager {
  /**
   * Executes an asynchronous callback within a managed database transaction.
   * If the callback resolves, the transaction commits.
   * If the callback rejects/throws, the transaction automatically rolls back.
   */
  runInTransaction<T>(fn: (tx: TxClient) => Promise<T>, context?: TenantTransactionContext): Promise<T>
}
