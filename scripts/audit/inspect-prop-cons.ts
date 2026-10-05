import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const cons = await db.$queryRawUnsafe<any[]>(`
      SELECT conname, pg_get_constraintdef(oid) as def
      FROM pg_constraint
      WHERE conrelid = 'acquisition.acq_proposal'::regclass;
    `)
    console.table(cons)
  } finally {
    await db.$disconnect()
  }
}
inspect()
