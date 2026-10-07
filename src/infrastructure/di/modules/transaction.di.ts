import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

const globalForTxDI = globalThis as unknown as {
  transactionManager: PrismaTransactionManager | undefined
}

export const transactionManager = globalForTxDI.transactionManager ?? new PrismaTransactionManager()

if (process.env.NODE_ENV !== 'production') {
  globalForTxDI.transactionManager = transactionManager
}
