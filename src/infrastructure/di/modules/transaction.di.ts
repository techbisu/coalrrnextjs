import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

// Note: PrismaTransactionManager wraps the global `db` singleton (src/lib/db.ts);
// avoid pinning its instance in globalThis so Next.js dev HMR always picks up class updates.
export const transactionManager = new PrismaTransactionManager()
