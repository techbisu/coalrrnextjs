import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const cons = await db.$queryRawUnsafe<any[]>(`
      SELECT conname, pg_get_constraintdef(oid) as def
      FROM pg_constraint
      WHERE conrelid = 'public.process_definition'::regclass;
    `)
    console.log('Constraints for public.process_definition:')
    console.table(cons)
  } finally {
    await db.$disconnect()
  }
}
check()
