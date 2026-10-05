import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const cols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'permission' ORDER BY ordinal_position;
    `)
    console.table(cols)

    const sample = await db.$queryRawUnsafe<any[]>(`
      SELECT * FROM public.permission WHERE name IN ('user.edit', 'user.create', 'claim.approve', 'claim.edit') LIMIT 4;
    `)
    console.table(sample)
  } finally {
    await db.$disconnect()
  }
}
inspect()
