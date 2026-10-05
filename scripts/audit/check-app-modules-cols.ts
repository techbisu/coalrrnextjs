import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const cols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'master' AND table_name = 'app_modules'
      ORDER BY ordinal_position;
    `)
    console.table(cols)
  } finally {
    await db.$disconnect()
  }
}
check()
