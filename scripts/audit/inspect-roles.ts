import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const roles = await db.$queryRawUnsafe<any[]>(`SELECT role_id, name FROM public.role ORDER BY name;`)
    console.table(roles)
    const rhpCols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'role_has_permission';
    `)
    console.table(rhpCols)
  } finally {
    await db.$disconnect()
  }
}
inspect()
