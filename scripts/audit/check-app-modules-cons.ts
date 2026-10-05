import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const cons = await db.$queryRawUnsafe<any[]>(`
      SELECT conname, pg_get_constraintdef(oid) as def
      FROM pg_constraint
      WHERE conrelid = 'master.app_modules'::regclass;
    `)
    console.log('Constraints for master.app_modules:')
    console.table(cons)
  } finally {
    await db.$disconnect()
  }
}
check()
